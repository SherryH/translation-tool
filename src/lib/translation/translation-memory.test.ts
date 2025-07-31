import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { TranslationMemoryService } from './translation-memory';
import { TranslationSegment, LanguageCode } from '../../types';
import { TestDatabaseFactory, cleanupTestDatabase } from '../../test/test-database';

describe('TranslationMemoryService with Isolated SQLite', () => {
  let service: TranslationMemoryService;
  let prisma: PrismaClient;

  beforeEach(async () => {
    // Create fresh isolated test database for each test
    prisma = await TestDatabaseFactory.createForTranslationService();

    // Create service instance with test database
    service = new TranslationMemoryService(prisma);
  });

  afterEach(async () => {
    // Clean up and disconnect the isolated test database
    await cleanupTestDatabase(prisma);
  });

  describe('Exact Match Cache', () => {
    it('should find exact match from cache', async () => {
      // Store a translation
      await service.store(
        'Hello world',
        '你好世界',
        'en',
        'zh-TW',
        'general',
        0.95,
        'human'
      );

      // Look up the same text
      const segment: TranslationSegment = { text: 'Hello world' };
      const result = await service.lookup(segment, 'en', 'zh-TW');

      expect(result.source).toBe('exact_cache');
      expect(result.confidence).toBe(1.0);
      expect(result.translation?.targetText).toBe('你好世界');
      expect(result.translation?.qualityScore).toBe(1.0); // Human translations get score 1.0
    });

    it('should increment usage count on cache hit', async () => {
      const sourceText = 'Test phrase';
      
      // Store initial translation
      const stored = await service.store(
        sourceText,
        '測試短語',
        'en',
        'zh-TW',
        'general',
        0.9,
        'api'
      );
      
      expect(stored.usageCount).toBe(1);

      // Look up the translation
      await service.lookup({ text: sourceText }, 'en', 'zh-TW');

      // Check if usage count was incremented
      const updated = await prisma.translationCache.findUnique({
        where: { id: stored.id },
      });

      expect(updated?.usageCount).toBe(2);
    });
  });

  describe('Fuzzy Match Cache', () => {
    it('should find similar translations above threshold', async () => {
      // Store some translations
      await service.store(
        'The quick brown fox jumps over the lazy dog',
        '敏捷的棕色狐狸跳過懶狗',
        'en',
        'zh-TW',
        'general',
        0.95,
        'human'
      );

      // Look up a similar text (small difference)
      const similarText = 'The quick brown fox jumps over a lazy dog';
      const result = await service.lookup({ text: similarText }, 'en', 'zh-TW');

      expect(result.source).toBe('fuzzy_cache');
      expect(result.confidence).toBeGreaterThanOrEqual(0.85); // Should be >= fuzzy threshold
      expect(result.translation?.targetText).toBe('敏捷的棕色狐狸跳過懶狗');
    });

    it('should not match if similarity is below threshold', async () => {
      await service.store(
        'Hello world',
        '你好世界',
        'en',
        'zh-TW',
        'general',
        0.95,
        'api'
      );

      // Very different text
      const differentText = 'Goodbye universe';
      const result = await service.lookup({ text: differentText }, 'en', 'zh-TW');

      expect(result.source).toBe('none');
      expect(result.translation).toBeNull();
    });
  });

  describe('Terminology Cache', () => {
    it('should find terminology matches for short terms', async () => {
      // Store a terminology entry directly to ensure it has the right quality score
      await prisma.translationCache.create({
        data: {
          sourceText: 'API',
          targetText: '應用程式介面',
          sourceLanguage: 'en',
          targetLanguage: 'zh-TW',
          sourceHash: 'apihash',
          documentType: 'technical',
          qualityScore: 0.95, // High quality for terminology
          usageCount: 5,
          createdBy: 'human',
          lastUsed: new Date(),
        },
      });

      // Look up text containing the term but not exactly matching
      const segment: TranslationSegment = { text: 'API documentation' };
      const result = await service.lookup(segment, 'en', 'zh-TW', 'technical');

      // Should find the API term within "API documentation"
      expect(result.source).toBe('terminology');
      expect(result.confidence).toBe(0.7); // Terminology confidence
      expect(result.translation?.targetText).toBe('應用程式介面');
    });
  });

  describe('Performance Metrics', () => {
    it('should track cache metrics accurately', async () => {
      const testService = new TranslationMemoryService(prisma);
      
      // Exact hit
      await testService.store('exact', '精確', 'en', 'zh-TW', 'general', 0.9, 'api');
      await testService.lookup({ text: 'exact' }, 'en', 'zh-TW');

      // Miss
      await testService.lookup({ text: 'not found' }, 'en', 'zh-TW');

      const metrics = testService.getMetrics();
      
      expect(metrics.totalRequests).toBe(2);
      expect(metrics.exactHits).toBe(1);
      expect(metrics.misses).toBe(1);
      expect(metrics.hitRate).toBe(0.5);
    });
  });

  describe('Cache Optimization', () => {
    it('should clean up old entries based on TTL', async () => {
      // Create old entry directly
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 35); // 35 days ago

      const oldEntry = await prisma.translationCache.create({
        data: {
          sourceText: 'old text',
          targetText: '舊文本',
          sourceLanguage: 'en',
          targetLanguage: 'zh-TW',
          sourceHash: 'oldhash',
          lastUsed: oldDate,
          usageCount: 1,
          createdBy: 'api',
        },
      });

      // Create recent entry directly (avoiding store method which might create additional entries)
      const recentEntry = await prisma.translationCache.create({
        data: {
          sourceText: 'recent text',
          targetText: '最近的文本',
          sourceLanguage: 'en',
          targetLanguage: 'zh-TW',
          sourceHash: 'recenthash',
          lastUsed: new Date(),
          usageCount: 2,
          createdBy: 'api',
          qualityScore: 0.9,
        },
      });

      // Verify our test setup is correct
      const initialEntries = await prisma.translationCache.findMany();
      expect(initialEntries).toHaveLength(2);
      
      const cleanupCount = await service.cleanup();
      
      expect(cleanupCount).toBe(1); // Only old entry deleted

      const remainingEntries = await prisma.translationCache.findMany();
      expect(remainingEntries).toHaveLength(1);
      
      // Verify the correct entry was kept
      expect(remainingEntries[0].id).toBe(recentEntry.id);
    });

    it('should boost quality score for frequently used translations', async () => {
      // Create frequently used translation
      const stored = await prisma.translationCache.create({
        data: {
          sourceText: 'common phrase',
          targetText: '常用短語',
          sourceLanguage: 'en',
          targetLanguage: 'zh-TW',
          sourceHash: 'commonhash',
          usageCount: 15,
          qualityScore: 0.7,
          createdBy: 'api',
        },
      });

      await service.optimize();

      const updated = await prisma.translationCache.findUnique({
        where: { id: stored.id },
      });

      expect(updated?.qualityScore).toBeCloseTo(0.8, 5); // Boosted by 0.1, with floating point precision
    });
  });
});