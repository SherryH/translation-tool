/**
 * Google Translate API Integration Service
 * 
 * Implements Google Translate API integration with comprehensive error handling,
 * rate limiting, and circuit breaker patterns based on GoogleTranslateExample.ts
 */

import { TranslationBatch, ApiResponse, TranslationResult, ApiError, RateLimit } from '../../types';
import { config } from '@/config';

export interface TranslationOptions {
  sourceLang: string;
  targetLang: string;
  priority?: 'normal' | 'high';
  timeout?: number;
  model?: 'base' | 'nmt' | 'llm';
}

/**
 * Rate Limiter using Token Bucket Algorithm
 */
class RateLimiter {
  private tokens: number;
  private lastRefill: number;
  private readonly capacity: number;
  private readonly refillRate: number;
  private readonly refillPeriodMs: number;

  constructor(config: {
    requestsPerSecond: number;
    charactersPerSecond: number;
    burstCapacity?: number;
  }) {
    this.capacity = config.burstCapacity || config.requestsPerSecond * 10;
    this.refillRate = config.requestsPerSecond;
    this.refillPeriodMs = 1000;
    this.tokens = this.capacity;
    this.lastRefill = Date.now();
  }

  async waitForCapacity(options: {
    requests: number;
    characters: number;
    priority?: 'normal' | 'high';
  }): Promise<void> {
    // Refill tokens based on time elapsed
    this.refillTokens();

    // Calculate required tokens (requests + character cost)
    const requiredTokens = options.requests + Math.ceil(options.characters / 1000);

    // Check if we have enough tokens
    if (this.tokens >= requiredTokens) {
      this.tokens -= requiredTokens;
      return;
    }

    // Calculate wait time
    const tokensNeeded = requiredTokens - this.tokens;
    const waitTime = (tokensNeeded / this.refillRate) * this.refillPeriodMs;

    console.log(`⏳ Rate limit reached, waiting ${waitTime}ms for capacity...`);
    await this.sleep(waitTime);

    // Try again after waiting
    return this.waitForCapacity(options);
  }

  private refillTokens(): void {
    const now = Date.now();
    const timeSinceLastRefill = now - this.lastRefill;
    const tokensToAdd = (timeSinceLastRefill / this.refillPeriodMs) * this.refillRate;

    this.tokens = Math.min(this.capacity, this.tokens + tokensToAdd);
    this.lastRefill = now;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

/**
 * Circuit Breaker for API failures
 */
class CircuitBreaker {
  private failures: number = 0;
  private lastFailTime: number = 0;
  private state: 'closed' | 'open' | 'half-open' = 'closed';

  constructor(private config: {
    failureThreshold: number;
    resetTimeoutMs: number;
    monitoringPeriodMs: number;
  }) {}

  isOpen(): boolean {
    if (this.state === 'open') {
      // Check if we should transition to half-open
      if (Date.now() - this.lastFailTime > this.config.resetTimeoutMs) {
        this.state = 'half-open';
        console.log('🔄 Circuit breaker transitioning to half-open state');
        return false;
      }
      return true;
    }
    return false;
  }

  recordSuccess(): void {
    this.failures = 0;
    if (this.state === 'half-open') {
      this.state = 'closed';
      console.log('✅ Circuit breaker closed - service recovered');
    }
  }

  recordFailure(): void {
    this.failures++;
    this.lastFailTime = Date.now();

    if (this.failures >= this.config.failureThreshold && this.state === 'closed') {
      this.state = 'open';
      console.log('🚨 Circuit breaker opened - service degraded');
    }
  }
}

/**
 * Google Translate API Service
 */
export class GoogleTranslateService {
  private rateLimiter: RateLimiter;
  private circuitBreaker: CircuitBreaker;
  private readonly apiKey: string;
  private readonly baseUrl = 'https://translation.googleapis.com/language/translate/v2';

  constructor() {
    this.apiKey = config.apis.googleTranslate.apiKey;
    
    // Initialize rate limiter
    this.rateLimiter = new RateLimiter({
      requestsPerSecond: config.apis.googleTranslate.rateLimit.requestsPerSecond,
      charactersPerSecond: config.apis.googleTranslate.rateLimit.charactersPerSecond,
      burstCapacity: config.apis.googleTranslate.rateLimit.requestsPerSecond * 5,
    });

    // Initialize circuit breaker
    this.circuitBreaker = new CircuitBreaker({
      failureThreshold: 5,
      resetTimeoutMs: 30000,
      monitoringPeriodMs: 60000,
    });

    // Validate API key
    if (this.apiKey === 'placeholder_key_replace_with_actual') {
      console.warn('⚠️ Google Translate API key not configured - using placeholder');
    }
  }

  /**
   * Translate a single text segment
   */
  async translate(
    text: string,
    sourceLang: string,
    targetLang: string,
    options: { maxRetries?: number; model?: 'base' | 'nmt' | 'llm' } = {}
  ): Promise<TranslationResult> {
    const batch: TranslationBatch = {
      segments: [{ id: '1', text }],
      priority: 'normal'
    };

    const translationOptions: TranslationOptions = {
      sourceLang,
      targetLang,
      priority: 'normal',
      ...(options.model && { model: options.model })
    };

    const response = await this.translateBatch(batch, translationOptions);
    
    if (response.success && response.translations.length > 0) {
      return response.translations[0]!;
    } else {
      throw new Error('Translation failed: ' + (response.errors?.[0]?.message || 'Unknown error'));
    }
  }

  /**
   * Translate a batch of text segments
   */
  async translateBatch(
    batch: TranslationBatch,
    options: TranslationOptions
  ): Promise<ApiResponse> {
    const startTime = Date.now();
    const maxRetries = 3;
    let attempt = 0;

    while (attempt < maxRetries) {
      attempt++;
      
      try {
        // Check circuit breaker
        if (this.circuitBreaker.isOpen()) {
          throw new Error('Circuit breaker is open - Google Translate service unavailable');
        }

        // Apply rate limiting
        await this.rateLimiter.waitForCapacity({
          requests: 1,
          characters: this.calculateCharacterCount(batch.segments),
          priority: options.priority || 'normal',
        });

        console.log(`🔄 Translating batch of ${batch.segments.length} segments (attempt ${attempt})`);

        // Make API request
        const response = await this.makeApiRequest(batch, options, {
          timeout: options.timeout || 30000,
          attempt,
        });

        // Validate response
        const validatedResponse = this.validateResponse(response);

        // Record success
        this.circuitBreaker.recordSuccess();

        // Log success metrics
        this.logSuccess({
          batchSize: batch.segments.length,
          processingTime: Date.now() - startTime,
          characterCount: this.calculateCharacterCount(batch.segments),
          attempt,
        });

        return validatedResponse;

      } catch (error) {
        const apiError = this.processError(error, attempt);
        
        // Record failure
        this.circuitBreaker.recordFailure();

        // Check if error is retryable
        if (!this.isRetryableError(apiError) || attempt >= maxRetries) {
          // Log final failure
          this.logFailure({
            error: apiError.message,
            batchSize: batch.segments.length,
            totalAttempts: attempt,
            processingTime: Date.now() - startTime,
          });
          
          throw apiError;
        }

        // Calculate backoff delay
        const delayMs = Math.min(1000 * Math.pow(2, attempt - 1), 10000);
        console.log(`🔄 Retrying Google Translate API (attempt ${attempt + 1}/${maxRetries}) after ${delayMs}ms delay`);
        
        await this.sleep(delayMs);
      }
    }

    throw new Error('All retry attempts exhausted');
  }

  /**
   * Make the actual API request to Google Translate
   */
  private async makeApiRequest(
    batch: TranslationBatch,
    options: TranslationOptions,
    requestOptions: { timeout: number; attempt: number }
  ): Promise<any> {
    
    // Map our model names to Google API model names
    const modelMapping = {
      'base': 'base',
      'nmt': 'nmt',
      'llm': 'nmt'  // Use NMT as fallback until LLM API is confirmed
    };

    const requestBody = {
      q: batch.segments.map(segment => segment.text),
      source: options.sourceLang,
      target: options.targetLang,
      format: 'text',
      model: modelMapping[options.model as keyof typeof modelMapping] || 'nmt',
    };

    const requestHeaders = {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': this.apiKey,
      'User-Agent': 'MultiAgentTranslationSystem/1.0',
      'X-Request-ID': this.generateRequestId(),
      'X-Attempt': requestOptions.attempt.toString(),
    };

    // Create timeout controller
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), requestOptions.timeout);

    try {
      const response = await fetch(`${this.baseUrl}`, {
        method: 'POST',
        headers: requestHeaders,
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorBody = await response.text();
        throw this.createApiError(response.status, response.statusText, errorBody);
      }

      const data = await response.json();
      return data;

    } catch (error) {
      clearTimeout(timeoutId);
      
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('TIMEOUT');
      }
      
      throw error;
    }
  }

  /**
   * Validate API response structure
   */
  private validateResponse(response: any): ApiResponse {
    if (!response || !response.data || !response.data.translations) {
      throw new Error('Invalid response structure from Google Translate API');
    }

    const translations = response.data.translations;
    
    if (!Array.isArray(translations)) {
      throw new Error('Translations must be an array');
    }

    // Validate each translation
    for (const translation of translations) {
      if (!translation.translatedText) {
        throw new Error('Missing translatedText in response');
      }
    }

    return {
      success: true,
      translations: translations.map((t: any, index: number) => ({
        originalText: '', // Would be filled from request context
        translatedText: t.translatedText,
        detectedSourceLanguage: t.detectedSourceLanguage,
        confidence: 0.85, // Google doesn't provide confidence, use default
        index,
        alternatives: [], // Google Translate basic API doesn't provide alternatives
      })),
      metadata: {
        provider: 'google',
        model: 'base',
        characterCount: this.calculateResponseCharacterCount(translations),
        processingTime: Date.now(), // Would be calculated from start time
        requestId: this.generateRequestId(),
      },
      errors: [],
    };
  }

  /**
   * Check if error is retryable
   */
  private isRetryableError(error: ApiError): boolean {
    const retryableTypes = [
      'RATE_LIMIT_EXCEEDED',
      'SERVICE_UNAVAILABLE', 
      'TIMEOUT',
      'INTERNAL_SERVER_ERROR',
      'BAD_GATEWAY',
      'GATEWAY_TIMEOUT'
    ];
    
    return retryableTypes.includes(error.type);
  }

  /**
   * Create structured API error
   */
  private createApiError(status: number, statusText: string, body: string): ApiError {
    let errorType = 'UNKNOWN_ERROR';
    let retryable = false;
    
    switch (status) {
      case 400:
        errorType = 'BAD_REQUEST';
        retryable = false;
        break;
      case 401:
        errorType = 'UNAUTHORIZED';
        retryable = false;
        break;
      case 403:
        errorType = 'FORBIDDEN';
        retryable = false;
        break;
      case 429:
        errorType = 'RATE_LIMIT_EXCEEDED';
        retryable = true;
        break;
      case 500:
        errorType = 'INTERNAL_SERVER_ERROR';
        retryable = true;
        break;
      case 502:
        errorType = 'BAD_GATEWAY';
        retryable = true;
        break;
      case 503:
        errorType = 'SERVICE_UNAVAILABLE';
        retryable = true;
        break;
      case 504:
        errorType = 'GATEWAY_TIMEOUT';
        retryable = true;
        break;
    }

    return {
      type: errorType,
      message: `Google Translate API Error: ${errorType} - ${statusText}`,
      code: status,
      retryable,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Process error into structured format
   */
  private processError(error: unknown, attempt: number): ApiError {
    if (error instanceof Error) {
      if (error.message === 'TIMEOUT') {
        return {
          type: 'TIMEOUT',
          message: 'Request timeout',
          retryable: true,
          timestamp: new Date().toISOString(),
        };
      }
      
      if (error.message.includes('Circuit breaker')) {
        return {
          type: 'SERVICE_UNAVAILABLE',
          message: error.message,
          retryable: false, // Don't retry when circuit breaker is open
          timestamp: new Date().toISOString(),
        };
      }
    }

    return {
      type: 'UNKNOWN_ERROR',
      message: error instanceof Error ? error.message : 'Unknown error occurred',
      retryable: attempt < 3,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Health check method
   */
  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number; error?: string }> {
    const startTime = Date.now();
    
    try {
      // Test with a simple translation
      const testBatch: TranslationBatch = {
        segments: [{ id: 'health-check', text: 'Hello' }],
      };
      
      await this.translateBatch(testBatch, {
        sourceLang: 'en',
        targetLang: 'es',
        timeout: 5000,
      });
      
      return {
        healthy: true,
        latencyMs: Date.now() - startTime,
      };
      
    } catch (error) {
      return {
        healthy: false,
        latencyMs: Date.now() - startTime,
        error: error instanceof Error ? error.message : 'Health check failed',
      };
    }
  }

  /**
   * Get service status and metrics
   */
  getStatus(): {
    circuitBreakerState: string;
    rateLimiterTokens: number;
    isHealthy: boolean;
  } {
    return {
      circuitBreakerState: this.circuitBreaker['state'],
      rateLimiterTokens: this.rateLimiter['tokens'],
      isHealthy: !this.circuitBreaker.isOpen(),
    };
  }

  /**
   * Helper methods
   */
  private calculateCharacterCount(segments: Array<{ text: string }>): number {
    return segments.reduce((total, segment) => total + segment.text.length, 0);
  }

  private calculateResponseCharacterCount(translations: Array<{ translatedText: string }>): number {
    return translations.reduce((total, translation) => total + translation.translatedText.length, 0);
  }

  private generateRequestId(): string {
    return `gt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Logging methods
   */
  private logSuccess(metrics: {
    batchSize: number;
    processingTime: number;
    characterCount: number;
    attempt: number;
  }): void {
    console.log('✅ Google Translate API Success:', {
      provider: 'google',
      batchSize: metrics.batchSize,
      processingTimeMs: metrics.processingTime,
      characterCount: metrics.characterCount,
      attempt: metrics.attempt,
      avgTimePerCharacter: metrics.processingTime / metrics.characterCount,
      timestamp: new Date().toISOString(),
    });
  }

  private logFailure(failure: {
    error: string;
    batchSize: number;
    totalAttempts: number;
    processingTime: number;
  }): void {
    console.error('❌ Google Translate API Failure:', {
      provider: 'google',
      error: failure.error,
      batchSize: failure.batchSize,
      totalAttempts: failure.totalAttempts,
      processingTimeMs: failure.processingTime,
      timestamp: new Date().toISOString(),
    });
  }
}

export default GoogleTranslateService;