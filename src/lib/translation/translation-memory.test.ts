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
    prisma = await TestDatabaseFactory.createForTranslationMemory();

    // Create service instance
    service = new TranslationMemoryService();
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
      expect(result.confidence).toBeGreaterThan(0.85); // Above fuzzy threshold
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
      // Store a terminology entry
      await service.store(
        'API',
        '應用程式介面',
        'en',
        'zh-TW',
        'technical',
        0.95,
        'human'
      );

      // Look up text containing the term
      const segment: TranslationSegment = { text: 'API' };
      const result = await service.lookup(segment, 'en', 'zh-TW', 'technical');

      expect(result.source).toBe('terminology');
      expect(result.confidence).toBe(0.7); // Terminology confidence
      expect(result.translation?.targetText).toBe('應用程式介面');
    });
  });

  describe('Performance Metrics', () => {
    it('should track cache metrics accurately', async () => {
      const service = new TranslationMemoryService();
      
      // Exact hit
      await service.store('exact', '精確', 'en', 'zh-TW', 'general', 0.9, 'api');
      await service.lookup({ text: 'exact' }, 'en', 'zh-TW');

      // Miss
      await service.lookup({ text: 'not found' }, 'en', 'zh-TW');

      const metrics = service.getMetrics();
      
      expect(metrics.totalRequests).toBe(2);
      expect(metrics.exactHits).toBe(1);
      expect(metrics.misses).toBe(1);
      expect(metrics.hitRate).toBe(0.5);
    });
  });

  describe('Cache Optimization', () => {
    it('should clean up old entries based on TTL', async () => {
      // Create old entry
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 35); // 35 days ago

      await prisma.translationCache.create({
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

      // Create recent entry
      await service.store(
        'recent text',
        '最近的文本',
        'en',
        'zh-TW',
        'general',
        0.9,
        'api'
      );

      const cleanupCount = await service.cleanup();
      
      expect(cleanupCount).toBe(1); // Only old entry deleted

      const remaining = await prisma.translationCache.count();
      expect(remaining).toBe(1); // Recent entry remains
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

      expect(updated?.qualityScore).toBe(0.8); // Boosted by 0.1
    });
  });
});