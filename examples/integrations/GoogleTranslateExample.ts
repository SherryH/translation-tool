/**
 * Google Translate API Integration Example
 * 
 * This example shows the proper pattern for integrating external APIs
 * with comprehensive error handling, rate limiting, and monitoring.
 */

import { ApiResponse, TranslationBatch } from '../../src/types';

// Example-specific types for demonstration
interface RateLimiterConfig {
  requestsPerSecond: number;
  charactersPerSecond: number;
  burstCapacity: number;
}

interface CircuitBreakerConfig {
  failureThreshold: number;
  resetTimeoutMs: number;
  monitoringPeriodMs: number;
}

interface RetryPolicy {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  backoffMultiplier: number;
  retryableErrors: string[];
}

// Simple rate limiter implementation for example
class RateLimiter {
  private tokens: number;
  private lastRefill: number;
  private config: RateLimiterConfig;

  constructor(config: RateLimiterConfig) {
    this.config = config;
    this.tokens = config.burstCapacity;
    this.lastRefill = Date.now();
  }

  async acquire(count: number = 1): Promise<void> {
    // Simplified token bucket implementation
    const now = Date.now();
    const elapsed = (now - this.lastRefill) / 1000;
    this.tokens = Math.min(this.config.burstCapacity, this.tokens + elapsed * this.config.requestsPerSecond);
    this.lastRefill = now;

    if (this.tokens >= count) {
      this.tokens -= count;
    } else {
      const waitTime = (count - this.tokens) / this.config.requestsPerSecond * 1000;
      await new Promise(resolve => setTimeout(resolve, waitTime));
      this.tokens = 0;
    }
  }

  async waitForCapacity(minTokens: number): Promise<void> {
    while (this.tokens < minTokens) {
      await new Promise(resolve => setTimeout(resolve, 100));
      const now = Date.now();
      const elapsed = (now - this.lastRefill) / 1000;
      this.tokens = Math.min(this.config.burstCapacity, this.tokens + elapsed * this.config.requestsPerSecond);
      this.lastRefill = now;
    }
  }
}

// Simple circuit breaker implementation for example
class CircuitBreaker {
  private failures: number = 0;
  private lastFailure: number = 0;
  private state: 'closed' | 'open' | 'half-open' = 'closed';
  private config: CircuitBreakerConfig;

  constructor(config: CircuitBreakerConfig) {
    this.config = config;
  }

  isOpen(): boolean {
    if (this.state === 'open') {
      const elapsed = Date.now() - this.lastFailure;
      if (elapsed > this.config.resetTimeoutMs) {
        this.state = 'half-open';
        return false;
      }
      return true;
    }
    return false;
  }

  recordSuccess(): void {
    this.failures = 0;
    this.state = 'closed';
  }

  recordFailure(): void {
    this.failures++;
    this.lastFailure = Date.now();
    if (this.failures >= this.config.failureThreshold) {
      this.state = 'open';
    }
  }
}

export class GoogleTranslateIntegration {
  private rateLimiter: RateLimiter;
  private circuitBreaker: CircuitBreaker;
  private retryPolicy: RetryPolicy;
  private apiKey: string;
  private baseUrl = 'https://translation.googleapis.com/language/translate/v2';

  constructor(apiKey: string) {
    this.apiKey = apiKey;
    
    // Configure rate limiting
    this.rateLimiter = new RateLimiter({
      requestsPerSecond: 100,
      charactersPerSecond: 10000,
      burstCapacity: 200
    });

    // Configure circuit breaker
    this.circuitBreaker = new CircuitBreaker({
      failureThreshold: 5,
      resetTimeoutMs: 30000,
      monitoringPeriodMs: 60000
    });

    // Configure retry policy
    this.retryPolicy = {
      maxAttempts: 3,
      baseDelayMs: 1000,
      maxDelayMs: 10000,
      backoffMultiplier: 2,
      retryableErrors: ['RATE_LIMIT_EXCEEDED', 'SERVICE_UNAVAILABLE', 'TIMEOUT']
    };
  }

  /**
   * Translate a batch of text segments
   * PATTERN: All API integrations should follow this structure
   */
  async translateBatch(
    batch: TranslationBatch,
    options: {
      sourceLang: string;
      targetLang: string;
      priority?: 'normal' | 'high';
      timeout?: number;
    }
  ): Promise<ApiResponse> {
    const startTime = Date.now();
    let attempt = 0;

    while (attempt < this.retryPolicy.maxAttempts) {
      try {
        // 1. Check circuit breaker
        if (this.circuitBreaker.isOpen()) {
          throw new Error('Circuit breaker is open - service unavailable');
        }

        // 2. Apply rate limiting
        const characterCount = this.calculateCharacterCount(batch.segments);
        await this.rateLimiter.waitForCapacity(Math.ceil(characterCount / 1000)); // Wait for capacity based on character count

        // 3. Make API request with timeout
        const response = await this.makeApiRequest(batch, options, {
          timeout: options.timeout || 30000,
          attempt: attempt + 1
        });

        // 4. Validate response
        const validatedResponse = this.validateResponse(response);

        // 5. Record success
        this.circuitBreaker.recordSuccess();
        
        // 6. Log success metrics
        this.logSuccess({
          batchSize: batch.segments.length,
          processingTime: Date.now() - startTime,
          characterCount: this.calculateCharacterCount(batch.segments),
          attempt: attempt + 1
        });

        return validatedResponse;

      } catch (error) {
        attempt++;
        
        // Record failure
        this.circuitBreaker.recordFailure();
        
        // Check if error is retryable
        const errorObj = error instanceof Error ? error : new Error(String(error));
        if (!this.isRetryableError(errorObj) || attempt >= this.retryPolicy.maxAttempts) {
          // Log final failure
          this.logFailure({
            error: errorObj.message,
            batchSize: batch.segments.length,
            totalAttempts: attempt,
            processingTime: Date.now() - startTime
          });
          
          throw errorObj;
        }

        // Calculate backoff delay
        const delayMs = Math.min(
          this.retryPolicy.baseDelayMs * Math.pow(this.retryPolicy.backoffMultiplier, attempt - 1),
          this.retryPolicy.maxDelayMs
        );

        // Log retry attempt
        console.log(`🔄 Retrying Google Translate API (attempt ${attempt + 1}/${this.retryPolicy.maxAttempts}) after ${delayMs}ms delay`);
        
        await this.sleep(delayMs);
      }
    }

    throw new Error('All retry attempts exhausted');
  }

  /**
   * Make the actual API request
   * PRIVATE: Implementation details hidden from public interface
   */
  private async makeApiRequest(
    batch: TranslationBatch,
    options: { sourceLang: string; targetLang: string },
    requestOptions: { timeout: number; attempt: number }
  ): Promise<any> {
    
    const requestBody = {
      q: batch.segments.map(segment => segment.text),
      source: options.sourceLang,
      target: options.targetLang,
      format: 'text',
      model: 'base' // Use 'nmt' for higher quality if budget allows
    };

    const requestHeaders = {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': this.apiKey,
      'User-Agent': 'MultiAgentTranslationSystem/1.0',
      'X-Request-ID': this.generateRequestId(),
      'X-Attempt': requestOptions.attempt.toString()
    };

    // Create timeout controller
    const controller = new AbortController();  
    const timeoutId = setTimeout(() => controller.abort(), requestOptions.timeout);

    try {
      const response = await fetch(`${this.baseUrl}`, {
        method: 'POST',
        headers: requestHeaders,
        body: JSON.stringify(requestBody),
        signal: controller.signal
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
   * PATTERN: Always validate external API responses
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
        index
      })),
      metadata: {
        provider: 'google',
        model: 'base',
        characterCount: this.calculateResponseCharacterCount(translations),
        processingTime: Date.now(), // Would be calculated from start time
        requestId: this.generateRequestId()
      }
    };
  }

  /**
   * Check if error is retryable
   * PATTERN: Define clear retry logic for different error types
   */
  private isRetryableError(error: Error): boolean {
    const errorMessage = error.message.toLowerCase();
    
    // Rate limiting errors
    if (errorMessage.includes('quota') || errorMessage.includes('rate limit')) {
      return true;
    }

    // Service unavailable errors
    if (errorMessage.includes('service unavailable') || errorMessage.includes('timeout')) {
      return true;
    }

    // Network errors
    if (errorMessage.includes('network') || errorMessage.includes('connection')) {
      return true;
    }

    // HTTP 5xx errors
    if (errorMessage.includes('internal server error') || errorMessage.includes('bad gateway')) {
      return true;
    }

    return false;
  }

  /**
   * Create structured API error
   * PATTERN: Always create structured errors with context
   */
  private createApiError(status: number, statusText: string, body: string): Error {
    let errorType = 'UNKNOWN_ERROR';
    
    switch (status) {
      case 400:
        errorType = 'BAD_REQUEST';
        break;
      case 401:
        errorType = 'UNAUTHORIZED';
        break;
      case 403:
        errorType = 'FORBIDDEN';
        break;
      case 429:
        errorType = 'RATE_LIMIT_EXCEEDED';
        break;
      case 500:
        errorType = 'INTERNAL_SERVER_ERROR';
        break;
      case 502:
        errorType = 'BAD_GATEWAY';
        break;
      case 503:
        errorType = 'SERVICE_UNAVAILABLE';
        break;
      case 504:
        errorType = 'GATEWAY_TIMEOUT';
        break;
    }

    const error = new Error(`Google Translate API Error: ${errorType} - ${statusText}`);
    error.name = errorType;
    
    // Add structured error data
    (error as any).apiStatus = status;
    (error as any).apiStatusText = statusText;
    (error as any).apiResponseBody = body;
    (error as any).timestamp = new Date().toISOString();
    
    return error;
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
   * PATTERN: Always log success and failure metrics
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
      timestamp: new Date().toISOString()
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
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Health check method
   * PATTERN: Always provide health check capabilities
   */
  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number; error?: string }> {
    const startTime = Date.now();
    
    try {
      // Test with a simple translation
      const testBatch = {
        segments: [{ text: 'Hello', id: 'health-check' }]
      };
      
      await this.translateBatch(testBatch, {
        sourceLang: 'en',
        targetLang: 'es',
        timeout: 5000
      });
      
      return {
        healthy: true,
        latencyMs: Date.now() - startTime
      };
      
    } catch (error) {
      return {
        healthy: false,
        latencyMs: Date.now() - startTime,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }
}

/**
 * USAGE EXAMPLE:
 * 
 * const translator = new GoogleTranslateIntegration(process.env.GOOGLE_TRANSLATE_API_KEY!);
 * 
 * try {
 *   const result = await translator.translateBatch(
 *     { segments: [{ text: 'Hello world', id: '1' }] },
 *     { sourceLang: 'en', targetLang: 'zh-TW' }
 *   );
 *   
 *   console.log('Translation result:', result);
 * } catch (error) {
 *   console.error('Translation failed:', error);
 *   // Implement fallback strategy
 * }
 */