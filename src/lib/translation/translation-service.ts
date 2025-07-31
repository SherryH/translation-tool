/**
 * Integrated Translation Service
 * 
 * Combines translation memory, API calls, and optimization
 * for efficient and cost-effective translation
 */

import { TranslationMemoryService } from './translation-memory';
import { GoogleTranslateService } from './google-translate-service';
import { CacheOptimizerService } from './cache-optimizer';
import { EmbeddingSearchService } from './embedding-search';
import {
  TranslationSegment,
  TranslationResult,
  TranslationBatch,
  LanguageCode,
  CacheMetrics,
  DocumentType
} from '../../types';

interface TranslationOptions {
  documentType?: DocumentType;
  useCache?: boolean;
  cacheOnly?: boolean;
  qualityThreshold?: number;
  maxRetries?: number;
  model?: 'base' | 'nmt' | 'llm' | 'auto';
}

interface TranslationServiceMetrics {
  totalRequests: number;
  cacheHits: number;
  apiCalls: number;
  costSaved: number;
  averageConfidence: number;
}

export class TranslationService {
  private memoryService: TranslationMemoryService;
  private googleService: GoogleTranslateService;
  private embeddingService: EmbeddingSearchService;
  private optimizerService: CacheOptimizerService;
  private metrics: TranslationServiceMetrics;

  constructor() {
    this.memoryService = new TranslationMemoryService();
    this.googleService = new GoogleTranslateService();
    this.embeddingService = new EmbeddingSearchService();
    this.optimizerService = new CacheOptimizerService(
      this.memoryService,
      this.embeddingService
    );
    
    this.metrics = {
      totalRequests: 0,
      cacheHits: 0,
      apiCalls: 0,
      costSaved: 0,
      averageConfidence: 0
    };

    // Schedule automatic optimization
    this.optimizerService.scheduleOptimization();
  }

  /**
   * Translate a single segment with memory integration
   */
  async translateSegment(
    segment: TranslationSegment,
    sourceLang: LanguageCode,
    targetLang: LanguageCode,
    options: TranslationOptions = {}
  ): Promise<TranslationResult> {
    this.metrics.totalRequests++;

    const {
      documentType = 'general',
      useCache = true,
      cacheOnly = false,
      qualityThreshold = 0.7,
      maxRetries = 3
    } = options;

    try {
      // 1. Check translation memory first
      if (useCache) {
        const memoryResult = await this.memoryService.lookup(
          segment,
          sourceLang,
          targetLang,
          documentType
        );

        if (memoryResult.translation && memoryResult.confidence >= qualityThreshold) {
          this.metrics.cacheHits++;
          this.metrics.costSaved += this.estimateCost(segment.text);

          return {
            translatedText: memoryResult.translation.targetText,
            confidence: memoryResult.confidence,
            source: memoryResult.source,
            cached: true,
            alternatives: [],
            metadata: {
              originalLength: segment.text.length,
              translatedLength: memoryResult.translation.targetText.length,
              processingTime: Date.now(),
              cacheHit: true,
              qualityScore: memoryResult.translation.qualityScore
            }
          };
        }

        // If cache-only mode and no good match found
        if (cacheOnly) {
          return {
            translatedText: segment.text, // Return original text
            confidence: 0,
            source: 'none',
            cached: false,
            alternatives: [],
            metadata: {
              originalLength: segment.text.length,
              translatedLength: segment.text.length,
              processingTime: Date.now(),
              cacheHit: false,
              error: 'Cache-only mode: no suitable translation found'
            }
          };
        }
      }

      // 2. Use Google Translate API
      this.metrics.apiCalls++;
      const startTime = Date.now();

      // Select optimal model
      const selectedModel = this.selectModel(segment.text, options.model, documentType);

      const apiResult = await this.googleService.translate(
        segment.text,
        sourceLang,
        targetLang,
        { maxRetries, model: selectedModel }
      );

      const processingTime = Date.now() - startTime;

      // 3. Store result in memory for future use
      if (useCache && apiResult.confidence >= 0.5) {
        await this.memoryService.store(
          segment.text,
          apiResult.translatedText,
          sourceLang,
          targetLang,
          documentType,
          apiResult.confidence,
          'api'
        );
      }

      // 4. Update metrics
      this.updateConfidenceMetrics(apiResult.confidence);

      return {
        ...apiResult,
        cached: false,
        metadata: {
          ...apiResult.metadata,
          processingTime,
          cacheHit: false,
          apiUsed: true
        }
      };

    } catch (error) {
      console.error('Translation failed:', error);
      
      return {
        translatedText: segment.text,
        confidence: 0,
        source: 'error',
        cached: false,
        alternatives: [],
        metadata: {
          originalLength: segment.text.length,
          translatedLength: segment.text.length,
          processingTime: Date.now(),
          cacheHit: false,
          error: error instanceof Error ? error.message : 'Unknown error'
        }
      };
    }
  }

  /**
   * Translate multiple segments with batch optimization
   */
  async translateBatch(
    segments: TranslationSegment[],
    sourceLang: LanguageCode,
    targetLang: LanguageCode,
    options: TranslationOptions = {}
  ): Promise<TranslationResult[]> {
    const results: TranslationResult[] = [];
    const uncachedSegments: { segment: TranslationSegment; index: number }[] = [];

    // 1. First pass: check cache for all segments
    if (options.useCache !== false) {
      for (let i = 0; i < segments.length; i++) {
        const segment = segments[i]!;
        const memoryResult = await this.memoryService.lookup(
          segment,
          sourceLang,
          targetLang,
          options.documentType
        );

        if (memoryResult.translation && 
            memoryResult.confidence >= (options.qualityThreshold || 0.7)) {
          this.metrics.cacheHits++;
          results[i] = {
            translatedText: memoryResult.translation.targetText,
            confidence: memoryResult.confidence,
            source: memoryResult.source,
            cached: true,
            alternatives: [],
            metadata: {
              originalLength: segment.text.length,
              translatedLength: memoryResult.translation.targetText.length,
              processingTime: Date.now(),
              cacheHit: true,
              qualityScore: memoryResult.translation.qualityScore
            }
          };
        } else {
          uncachedSegments.push({ segment, index: i });
        }
      }
    } else {
      // No cache, all segments need translation
      uncachedSegments.push(...segments.map((segment, index) => ({ segment, index })));
    }

    // 2. Batch translate uncached segments
    if (uncachedSegments.length > 0 && !options.cacheOnly) {
      const textsToTranslate = uncachedSegments.map(item => item.segment.text);
      
      try {
        const batch: TranslationBatch = {
          segments: textsToTranslate.map((text, index) => ({ 
            id: index.toString(), 
            text 
          })),
          priority: 'normal'
        };

        // Select optimal model for batch (use first segment as representative)
        const representativeText = uncachedSegments[0]?.segment.text || '';
        const selectedModel = this.selectModel(representativeText, options.model, options.documentType);

        const batchResults = await this.googleService.translateBatch(
          batch,
          {
            sourceLang,
            targetLang,
            priority: 'normal',
            model: selectedModel
          }
        );

        this.metrics.apiCalls += uncachedSegments.length;

        // Store results and update return array
        for (let i = 0; i < uncachedSegments.length; i++) {
          const { segment, index } = uncachedSegments[i]!;
          const result = batchResults.translations[i]!;

          // Store in cache
          if (result.confidence >= 0.5) {
            await this.memoryService.store(
              segment.text,
              result.translatedText,
              sourceLang,
              targetLang,
              options.documentType || 'general',
              result.confidence,
              'api'
            );
          }

          results[index] = {
            ...result,
            cached: false,
            metadata: {
              ...result.metadata,
              cacheHit: false,
              apiUsed: true
            }
          };

          this.updateConfidenceMetrics(result.confidence);
        }
      } catch (error) {
        console.error('Batch translation failed:', error);
        
        // Fill remaining slots with error results
        for (const item of uncachedSegments) {
          const { segment, index } = item;
          results[index] = {
            translatedText: segment.text,
            confidence: 0,
            source: 'error',
            cached: false,
            alternatives: [],
            metadata: {
              originalLength: segment.text.length,
              translatedLength: segment.text.length,
              processingTime: Date.now(),
              cacheHit: false,
              error: error instanceof Error ? error.message : 'Batch translation failed'
            }
          };
        }
      }
    }

    return results;
  }

  /**
   * Get service performance metrics
   */
  getMetrics(): TranslationServiceMetrics & { cacheMetrics: CacheMetrics; cacheHitRate: number } {
    const cacheHitRate = this.metrics.totalRequests > 0 
      ? this.metrics.cacheHits / this.metrics.totalRequests 
      : 0;

    return {
      ...this.metrics,
      cacheHitRate,
      cacheMetrics: this.memoryService.getMetrics()
    };
  }

  /**
   * Optimize translation memory
   */
  async optimize(): Promise<void> {
    console.log('🔧 Running translation service optimization...');
    
    const result = await this.optimizerService.optimize();
    
    console.log('✅ Optimization completed:', result);
  }

  /**
   * Pre-warm cache with common translations
   */
  async prewarmCache(
    commonPhrases: Array<{
      source: string;
      target: string;
      sourceLang: LanguageCode;
      targetLang: LanguageCode;
      documentType?: string;
    }>
  ): Promise<void> {
    console.log(`🔥 Pre-warming cache with ${commonPhrases.length} phrases...`);

    for (const phrase of commonPhrases) {
      await this.memoryService.store(
        phrase.source,
        phrase.target,
        phrase.sourceLang,
        phrase.targetLang,
        phrase.documentType || 'general',
        1.0, // High confidence for pre-loaded phrases
        'human'
      );
    }

    console.log('✅ Cache pre-warming completed');
  }

  /**
   * Estimate translation cost
   */
  private estimateCost(text: string): number {
    // Google Translate pricing: $20 per 1M characters
    const charactersPerMillion = 1000000;
    const pricePerMillion = 20;
    return (text.length / charactersPerMillion) * pricePerMillion;
  }

  /**
   * Update confidence metrics
   */
  private updateConfidenceMetrics(confidence: number): void {
    const total = this.metrics.totalRequests;
    const current = this.metrics.averageConfidence;
    this.metrics.averageConfidence = ((current * (total - 1)) + confidence) / total;
  }

  /**
   * Get cache hit rate statistics
   */
  getCacheHitRate(): number {
    return this.metrics.totalRequests > 0 
      ? this.metrics.cacheHits / this.metrics.totalRequests 
      : 0;
  }

  /**
   * Get estimated cost savings
   */
  getCostSavings(): { saved: number; wouldHaveCost: number; actualCost: number } {
    const wouldHaveCost = this.metrics.totalRequests * 0.00002; // Estimate $0.00002 per request
    const actualCost = this.metrics.apiCalls * 0.00002;
    
    return {
      saved: this.metrics.costSaved,
      wouldHaveCost,
      actualCost
    };
  }

  /**
   * Select optimal translation model based on content and budget
   */
  private selectModel(
    text: string, 
    requestedModel?: 'base' | 'nmt' | 'llm' | 'auto',
    documentType?: DocumentType
  ): 'base' | 'nmt' | 'llm' {
    // Use explicitly requested model
    if (requestedModel && requestedModel !== 'auto') {
      return requestedModel;
    }

    // Intelligent model selection for 'auto' or undefined
    const textLength = text.length;
    const isComplexContent = documentType === 'news' || documentType === 'activity_record';
    const hasSpecialCharacters = /[一-龯]|[\u4e00-\u9fff]/.test(text); // Chinese characters
    
    // Use LLM for:
    // - Long texts (>200 chars) that need context
    // - News articles and activity records (complex content)
    // - Text with mixed languages or special formatting
    if (textLength > 200 || isComplexContent || hasSpecialCharacters) {
      return 'llm';
    }
    
    // Use NMT for medium complexity
    if (textLength > 50) {
      return 'nmt';
    }
    
    // Use base for simple, short texts
    return 'base';
  }

  /**
   * Reset metrics
   */
  resetMetrics(): void {
    this.metrics = {
      totalRequests: 0,
      cacheHits: 0,
      apiCalls: 0,
      costSaved: 0,
      averageConfidence: 0
    };
  }
}