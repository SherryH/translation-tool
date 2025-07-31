import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { TranslationService } from './translation-service';
import { TranslationSegment, LanguageCode } from '../../types';
import { TestDatabaseFactory, cleanupTestDatabase } from '../../test/test-database';

// Mock the external dependencies but use real database
vi.mock('./google-translate-service');
vi.mock('./embedding-search');
vi.mock('./cache-optimizer');

describe('TranslationService', () => {
  let service: TranslationService;
  let prisma: PrismaClient;

  beforeEach(async () => {
    // Create fresh isolated test database for each test
    prisma = await TestDatabaseFactory.createForTranslationService();
    
    // Create fresh instance for each test
    service = new TranslationService();
    vi.clearAllMocks();
  });

  afterEach(async () => {
    // Clean up and disconnect the isolated test database
    await cleanupTestDatabase(prisma);
    vi.restoreAllMocks();
  });

  describe('translateSegment', () => {
    it('should return cached translation when available', async () => {
      const segment: TranslationSegment = { text: 'Hello world' };
      const sourceLang: LanguageCode = 'en';
      const targetLang: LanguageCode = 'zh-TW';

      // Mock cache hit
      const mockMemoryService = vi.mocked(service['memoryService']);
      mockMemoryService.lookup.mockResolvedValueOnce({
        translation: {
          id: 1,
          sourceText: 'Hello world',
          targetText: '你好世界',
          sourceLanguage: 'en',
          targetLanguage: 'zh-TW',
          sourceHash: 'abc123',
          documentType: 'general',
          confidence: 0.95,
          createdBy: 'api',
          usageCount: 5,
          lastUsed: new Date(),
          qualityScore: 0.95,
        },
        source: 'exact_cache',
        confidence: 1.0,
        similarityScore: 1.0,
      });

      const result = await service.translateSegment(segment, sourceLang, targetLang);

      expect(result.translatedText).toBe('你好世界');
      expect(result.cached).toBe(true);
      expect(result.confidence).toBe(1.0);
      expect(result.source).toBe('exact_cache');
    });

    it('should use API when cache miss occurs', async () => {
      const segment: TranslationSegment = { text: 'Test phrase' };
      const sourceLang: LanguageCode = 'en';
      const targetLang: LanguageCode = 'zh-TW';

      // Mock cache miss
      const mockMemoryService = vi.mocked(service['memoryService']);
      mockMemoryService.lookup.mockResolvedValueOnce({
        translation: null,
        source: 'none',
        confidence: 0,
        similarityScore: 0,
      });

      // Mock API response
      const mockGoogleService = vi.mocked(service['googleService']);
      mockGoogleService.translate.mockResolvedValueOnce({
        translatedText: '測試短語',
        confidence: 0.9,
        source: 'api',
        cached: false,
        alternatives: [],
        metadata: {
          originalLength: 11,
          translatedLength: 4,
          processingTime: Date.now(),
          cacheHit: false,
        },
      });

      const result = await service.translateSegment(segment, sourceLang, targetLang);

      expect(result.translatedText).toBe('測試短語');
      expect(result.cached).toBe(false);
      expect(result.source).toBe('api');
      expect(mockGoogleService.translate).toHaveBeenCalledWith(
        'Test phrase',
        'en',
        'zh-TW',
        expect.objectContaining({ maxRetries: 3 })
      );
    });

    it('should respect cache-only mode', async () => {
      const segment: TranslationSegment = { text: 'Uncached text' };
      const sourceLang: LanguageCode = 'en';
      const targetLang: LanguageCode = 'zh-TW';

      // Mock cache miss
      const mockMemoryService = vi.mocked(service['memoryService']);
      mockMemoryService.lookup.mockResolvedValueOnce({
        translation: null,
        source: 'none',
        confidence: 0,
        similarityScore: 0,
      });

      const result = await service.translateSegment(
        segment,
        sourceLang,
        targetLang,
        { cacheOnly: true }
      );

      expect(result.translatedText).toBe('Uncached text'); // Returns original
      expect(result.confidence).toBe(0);
      expect(result.source).toBe('none');
      expect(result.metadata?.error).toContain('Cache-only mode');
    });

    it('should select appropriate model based on content', async () => {
      const longSegment: TranslationSegment = {
        text: 'This is a very long text that exceeds 200 characters. ' +
              'It contains multiple sentences and complex structures that would benefit ' +
              'from the LLM model for better context understanding and translation quality. ' +
              'The text continues to ensure we meet the length requirement.',
      };

      // Mock cache miss and API call
      const mockMemoryService = vi.mocked(service['memoryService']);
      mockMemoryService.lookup.mockResolvedValueOnce({
        translation: null,
        source: 'none',
        confidence: 0,
        similarityScore: 0,
      });

      const mockGoogleService = vi.mocked(service['googleService']);
      mockGoogleService.translate.mockResolvedValueOnce({
        translatedText: 'Translated long text',
        confidence: 0.95,
        source: 'api',
        cached: false,
        alternatives: [],
        metadata: {},
      });

      await service.translateSegment(longSegment, 'en', 'zh-TW');

      expect(mockGoogleService.translate).toHaveBeenCalledWith(
        expect.any(String),
        'en',
        'zh-TW',
        expect.objectContaining({ model: 'llm' })
      );
    });
  });

  describe('translateBatch', () => {
    it('should handle mixed cache hits and misses efficiently', async () => {
      const segments: TranslationSegment[] = [
        { text: 'Cached text' },
        { text: 'Uncached text 1' },
        { text: 'Uncached text 2' },
      ];

      const mockMemoryService = vi.mocked(service['memoryService']);
      
      // First segment - cache hit
      mockMemoryService.lookup.mockResolvedValueOnce({
        translation: {
          id: 1,
          sourceText: 'Cached text',
          targetText: '緩存文本',
          sourceLanguage: 'en',
          targetLanguage: 'zh-TW',
          sourceHash: 'hash1',
          documentType: 'general',
          confidence: 0.95,
          createdBy: 'api',
          usageCount: 10,
          lastUsed: new Date(),
          qualityScore: 0.95,
        },
        source: 'exact_cache',
        confidence: 1.0,
        similarityScore: 1.0,
      });

      // Second and third segments - cache miss
      mockMemoryService.lookup
        .mockResolvedValueOnce({
          translation: null,
          source: 'none',
          confidence: 0,
          similarityScore: 0,
        })
        .mockResolvedValueOnce({
          translation: null,
          source: 'none',
          confidence: 0,
          similarityScore: 0,
        });

      // Mock batch API call
      const mockGoogleService = vi.mocked(service['googleService']);
      mockGoogleService.translateBatch.mockResolvedValueOnce({
        success: true,
        translations: [
          {
            translatedText: '未緩存文本 1',
            confidence: 0.9,
            source: 'api',
            cached: false,
            alternatives: [],
          },
          {
            translatedText: '未緩存文本 2',
            confidence: 0.9,
            source: 'api',
            cached: false,
            alternatives: [],
          },
        ],
        metadata: {
          provider: 'google',
          characterCount: 28,
          processingTime: 150,
          requestId: 'test-123',
        },
        errors: [],
      });

      const results = await service.translateBatch(segments, 'en', 'zh-TW');

      expect(results).toHaveLength(3);
      expect(results[0]?.translatedText).toBe('緩存文本');
      expect(results[0]?.cached).toBe(true);
      expect(results[1]?.translatedText).toBe('未緩存文本 1');
      expect(results[1]?.cached).toBe(false);
      expect(results[2]?.translatedText).toBe('未緩存文本 2');
      expect(results[2]?.cached).toBe(false);
    });
  });

  describe('getMetrics', () => {
    it('should calculate cache hit rate correctly', () => {
      // Simulate some requests
      service['metrics'] = {
        totalRequests: 100,
        cacheHits: 75,
        apiCalls: 25,
        costSaved: 0.05,
        averageConfidence: 0.85,
      };

      const metrics = service.getMetrics();

      expect(metrics.cacheHitRate).toBe(0.75);
      expect(metrics.totalRequests).toBe(100);
      expect(metrics.cacheHits).toBe(75);
      expect(metrics.apiCalls).toBe(25);
    });
  });

  describe('getCostSavings', () => {
    it('should calculate cost savings accurately', () => {
      service['metrics'] = {
        totalRequests: 1000,
        cacheHits: 700,
        apiCalls: 300,
        costSaved: 0.014, // $0.014 saved
        averageConfidence: 0.9,
      };

      const savings = service.getCostSavings();

      expect(savings.wouldHaveCost).toBe(0.02); // 1000 * $0.00002
      expect(savings.actualCost).toBe(0.006); // 300 * $0.00002
      expect(savings.saved).toBe(0.014);
    });
  });
});