import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { CacheOptimizerService } from './cache-optimizer';
import { TranslationMemoryService } from './translation-memory';
import { EmbeddingSearchService } from './embedding-search';
import { TestDatabaseFactory, cleanupTestDatabase } from '../../test/test-database';
import { 
  CACHE_OPTIMIZER_SCENARIOS, 
  DEDUPLICATION_SCENARIOS,
  TEST_DATES,
  TEST_CONFIG,
  calculateExpectedResults,
  generateTestData
} from '../../test/cache-optimizer-scenarios';

// Mock only the embedding service since we're testing cache optimizer
vi.mock('./embedding-search');

describe('CacheOptimizerService - Deterministic Tests', () => {
  let service: CacheOptimizerService;
  let memoryService: TranslationMemoryService;
  let embeddingService: EmbeddingSearchService;
  let prisma: PrismaClient;

  beforeEach(async () => {
    vi.clearAllMocks();
    
    // Create fresh isolated test database for each test
    prisma = await TestDatabaseFactory.createForCacheOptimizer();

    memoryService = new TranslationMemoryService(prisma);
    embeddingService = new EmbeddingSearchService();
    
    service = new CacheOptimizerService(memoryService, embeddingService, {
      maxCacheSize: 1000,
      cleanupIntervalHours: 24,
      qualityThreshold: TEST_CONFIG.qualityThreshold,
      usageThreshold: TEST_CONFIG.usageThreshold,
      maxAge: TEST_CONFIG.maxAge,
    }, prisma);

    // Mock system time to ensure deterministic date comparisons
    vi.setSystemTime(TEST_DATES.now);
  });

  afterEach(async () => {
    // Clean up and disconnect the isolated test database
    await cleanupTestDatabase(prisma);
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('optimize() - Full Integration', () => {
    it('should optimize cache with exact predictable results', async () => {
      // Insert all test scenarios
      const testData = generateTestData(CACHE_OPTIMIZER_SCENARIOS);
      await prisma.translationCache.createMany({ data: testData });

      const initialCount = await prisma.translationCache.count();
      expect(initialCount).toBe(CACHE_OPTIMIZER_SCENARIOS.length);

      const expectedResults = calculateExpectedResults(CACHE_OPTIMIZER_SCENARIOS);
      
      const result = await service.optimize();

      // Exact assertions based on test scenarios
      expect(result.entriesRemoved).toBe(expectedResults.entriesRemoved);
      expect(result.entriesOptimized).toBe(expectedResults.entriesOptimized);
      expect(result.spaceSaved).toBe(expectedResults.entriesRemoved);
      
      // Verify embedding service was called
      expect(embeddingService.clearCache).toHaveBeenCalledOnce();

      // Verify final database state
      const finalCount = await prisma.translationCache.count();
      expect(finalCount).toBe(expectedResults.remainingEntries);

      // Verify specific entries were preserved/deleted correctly
      const remaining = await prisma.translationCache.findMany();
      
      // Human translations should always be preserved
      const humanEntry = remaining.find(e => e.createdBy === 'human');
      expect(humanEntry).toBeDefined();
      expect(humanEntry?.sourceText).toBe('Human translation');

      // Low quality entry should be deleted
      const lowQualityEntry = remaining.find(e => e.sourceHash === 'hash_low_quality');
      expect(lowQualityEntry).toBeUndefined();

      // Old entry should be deleted
      const oldEntry = remaining.find(e => e.sourceHash === 'hash_old_unused');
      expect(oldEntry).toBeUndefined();

      // Frequent entry should remain and be optimized
      const frequentEntry = remaining.find(e => e.sourceHash === 'hash_frequent');
      expect(frequentEntry).toBeDefined();
      expect(frequentEntry?.qualityScore).toBe(0.85); // Boosted from 0.7

      // Rare usage entry should have reduced quality score
      const rareEntry = remaining.find(e => e.sourceHash === 'hash_rare');
      expect(rareEntry).toBeDefined();
      expect(rareEntry?.qualityScore).toBeCloseTo(0.7, 5); // Reduced from 0.8
    });

    it('should handle empty cache deterministically', async () => {
      const result = await service.optimize();

      expect(result.entriesRemoved).toBe(0);
      expect(result.entriesOptimized).toBe(0);
      expect(result.spaceSaved).toBe(0);
      expect(result.performanceImprovement).toBeNaN(); // Division by zero in empty cache
    });
  });

  describe('removeLowQualityEntries() - Precise Deletion Logic', () => {
    it('should remove exactly 1 low quality entry', async () => {
      await prisma.translationCache.createMany({
        data: [
          {
            sourceText: 'Good quality',
            targetText: '好品質',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'good',
            qualityScore: 0.8, // Above threshold
            usageCount: 5, // Above threshold
            createdBy: 'api',
          },
          {
            sourceText: 'Bad quality',
            targetText: '壞品質',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'bad',
            qualityScore: 0.2, // Below 0.3 threshold
            usageCount: 0, // Below 1 threshold
            createdBy: 'api',
          },
          {
            sourceText: 'Boundary quality',
            targetText: '邊界品質',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'boundary',
            qualityScore: 0.3, // Exactly at threshold
            usageCount: 1, // Exactly at threshold
            createdBy: 'api',
          },
        ],
      });

      const result = await service['removeLowQualityEntries']();

      expect(result).toBe(1); // Exactly 1 entry deleted
      
      const remaining = await prisma.translationCache.findMany();
      expect(remaining).toHaveLength(2);
      
      // Verify specific entries
      const remainingHashes = remaining.map(e => e.sourceHash);
      expect(remainingHashes).toContain('good');
      expect(remainingHashes).toContain('boundary');
      expect(remainingHashes).not.toContain('bad');
    });

    it('should preserve human translations regardless of quality', async () => {
      await prisma.translationCache.createMany({
        data: [
          {
            sourceText: 'Human bad quality',
            targetText: '人工壞品質',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'human_bad',
            qualityScore: 0.1, // Very low quality
            usageCount: 0, // No usage
            createdBy: 'human',
          },
          {
            sourceText: 'API bad quality',
            targetText: 'API壞品質',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'api_bad',
            qualityScore: 0.1, // Very low quality
            usageCount: 0, // No usage
            createdBy: 'api',
          },
        ],
      });

      const result = await service['removeLowQualityEntries']();

      expect(result).toBe(1); // Only API entry deleted
      
      const remaining = await prisma.translationCache.findMany();
      expect(remaining).toHaveLength(1);
      expect(remaining[0]?.createdBy).toBe('human');
      expect(remaining[0]?.sourceHash).toBe('human_bad');
    });

    it('should handle edge case where no entries meet deletion criteria', async () => {
      await prisma.translationCache.createMany({
        data: [
          {
            sourceText: 'High quality',
            targetText: '高品質',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'high',
            qualityScore: 0.9,
            usageCount: 10,
            createdBy: 'api',
          },
          {
            sourceText: 'Medium quality',
            targetText: '中等品質',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'medium',
            qualityScore: 0.5,
            usageCount: 3,
            createdBy: 'api',
          },
        ],
      });

      const result = await service['removeLowQualityEntries']();

      expect(result).toBe(0); // No entries deleted
      
      const remaining = await prisma.translationCache.findMany();
      expect(remaining).toHaveLength(2);
    });
  });

  describe('removeOldEntries() - Precise Age-Based Deletion', () => {
    it('should remove exactly 1 old entry based on age and usage', async () => {
      await prisma.translationCache.createMany({
        data: [
          {
            sourceText: 'Recent entry',
            targetText: '最近條目',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'recent',
            qualityScore: 0.5,
            usageCount: 2,
            createdBy: 'api',
            lastUsed: TEST_DATES.recent, // 5 days ago
          },
          {
            sourceText: 'Old low usage',
            targetText: '舊的低使用',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'old_low',
            qualityScore: 0.5,
            usageCount: 1, // < 5, deletable
            createdBy: 'api',
            lastUsed: TEST_DATES.old, // 106 days ago
          },
          {
            sourceText: 'Old high usage',
            targetText: '舊的高使用',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'old_high',
            qualityScore: 0.5,
            usageCount: 10, // >= 5, not deletable
            createdBy: 'api',
            lastUsed: TEST_DATES.old, // 106 days ago
          },
          {
            sourceText: 'Boundary age',
            targetText: '邊界年齡',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'boundary_age',
            qualityScore: 0.5,
            usageCount: 1, // < 5, deletable if old enough
            createdBy: 'api',
            lastUsed: TEST_DATES.borderline, // Exactly 90 days ago
          },
        ],
      });

      const result = await service['removeOldEntries']();

      expect(result).toBe(1); // Only old_low should be deleted
      
      const remaining = await prisma.translationCache.findMany();
      expect(remaining).toHaveLength(3);
      
      const remainingHashes = remaining.map(e => e.sourceHash);
      expect(remainingHashes).toContain('recent');
      expect(remainingHashes).toContain('old_high'); // High usage preserved
      expect(remainingHashes).toContain('boundary_age'); // Exactly at boundary
      expect(remainingHashes).not.toContain('old_low'); // Deleted
    });

    it('should preserve human entries regardless of age', async () => {
      await prisma.translationCache.createMany({
        data: [
          {
            sourceText: 'Old human entry',
            targetText: '舊的人工條目',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'old_human',
            qualityScore: 0.3,
            usageCount: 0, // Low usage
            createdBy: 'human',
            lastUsed: TEST_DATES.veryOld, // Very old
          },
          {
            sourceText: 'Old API entry',
            targetText: '舊的API條目',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'old_api',
            qualityScore: 0.3,
            usageCount: 0, // Low usage
            createdBy: 'api',
            lastUsed: TEST_DATES.veryOld, // Very old
          },
        ],
      });

      const result = await service['removeOldEntries']();

      expect(result).toBe(1); // Only API entry deleted
      
      const remaining = await prisma.translationCache.findMany();
      expect(remaining).toHaveLength(1);
      expect(remaining[0]?.createdBy).toBe('human');
    });
  });

  describe('optimizeQualityScores() - Precise Score Adjustments', () => {
    it('should boost quality scores for frequent entries and reduce for rare entries', async () => {
      await prisma.translationCache.createMany({
        data: [
          {
            sourceText: 'Frequent entry',
            targetText: '頻繁條目',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'frequent',
            qualityScore: 0.7,
            usageCount: 20, // >= 10, will be boosted
            createdBy: 'api',
          },
          {
            sourceText: 'Medium usage',
            targetText: '中等使用',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'medium',
            qualityScore: 0.6,
            usageCount: 5, // No change
            createdBy: 'api',
          },
          {
            sourceText: 'Rare usage',
            targetText: '罕見使用',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'rare',
            qualityScore: 0.8,
            usageCount: 1, // < 2, will be reduced
            createdBy: 'api',
          },
          {
            sourceText: 'Capped boost',
            targetText: '封頂提升',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'capped',
            qualityScore: 0.95,
            usageCount: 50, // High usage, but will be capped at 1.0
            createdBy: 'api',
          },
        ],
      });

      const result = await service['optimizeQualityScores']();

      expect(result).toBe(3); // 3 entries optimized (frequent, rare, capped)
      
      const entries = await prisma.translationCache.findMany();
      const entryMap = new Map(entries.map(e => [e.sourceHash, e]));

      // Frequent: 0.7 + min(0.2, 20 * 0.01) = 0.7 + 0.2 = 0.9
      expect(entryMap.get('frequent')?.qualityScore).toBeCloseTo(0.9, 5);

      // Medium: No change
      expect(entryMap.get('medium')?.qualityScore).toBe(0.6);

      // Rare: 0.8 - 0.1 = 0.7
      expect(entryMap.get('rare')?.qualityScore).toBeCloseTo(0.7, 5);

      // Capped: 0.95 + min(0.2, 50 * 0.01) = 0.95 + 0.2 = 1.15, capped at 1.0
      expect(entryMap.get('capped')?.qualityScore).toBe(1.0);
    });

    it('should not reduce quality below minimum threshold', async () => {
      await prisma.translationCache.create({
        data: {
          sourceText: 'Low score entry',
          targetText: '低分條目',
          sourceLanguage: 'en',
          targetLanguage: 'zh-TW',
          sourceHash: 'low_score',
          qualityScore: 0.35, // Close to minimum
          usageCount: 1, // Low usage
          createdBy: 'api',
        },
      });

      const result = await service['optimizeQualityScores']();

      expect(result).toBe(0); // Entry with qualityScore 0.35 should not be optimized (< 0.5 threshold)
      
      const entry = await prisma.translationCache.findFirst({
        where: { sourceHash: 'low_score' },
      });
      
      // Should remain unchanged at 0.35 (doesn't meet qualityScore > 0.5 threshold for reduction)
      expect(entry?.qualityScore).toBe(0.35);
    });
  });

  describe('deduplicateEntries() - Exact Deduplication Logic', () => {
    it('should remove exact duplicates and combine usage counts', async () => {
      const scenario = DEDUPLICATION_SCENARIOS[0]!; // Exact duplicates
      
      await prisma.translationCache.createMany({
        data: scenario.entries.map(entry => ({
          sourceText: entry.sourceText,
          targetText: entry.targetText,
          sourceLanguage: 'en',
          targetLanguage: 'zh-TW',
          sourceHash: entry.sourceHash,
          qualityScore: entry.qualityScore,
          usageCount: entry.usageCount,
          createdBy: 'api' as const,
        })),
      });

      const result = await service['deduplicateEntries']();

      expect(result).toBe(1); // 1 duplicate removed
      
      const remaining = await prisma.translationCache.findMany();
      expect(remaining).toHaveLength(scenario.expected.remaining);
      
      // Best entry should remain with combined usage count
      const bestEntry = remaining[0]!;
      expect(bestEntry.usageCount).toBe(scenario.expected.combinedUsageCount);
      expect(bestEntry.qualityScore).toBe(scenario.expected.bestQualityScore);
    });

    it('should handle no duplicates gracefully', async () => {
      await prisma.translationCache.createMany({
        data: [
          {
            sourceText: 'Unique text 1',
            targetText: '獨特文本 1',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'unique1',
            qualityScore: 0.8,
            usageCount: 5,
            createdBy: 'api',
          },
          {
            sourceText: 'Unique text 2',
            targetText: '獨特文本 2',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'unique2',
            qualityScore: 0.7,
            usageCount: 3,
            createdBy: 'api',
          },
        ],
      });

      const result = await service['deduplicateEntries']();

      expect(result).toBe(0); // No duplicates removed
      
      const remaining = await prisma.translationCache.findMany();
      expect(remaining).toHaveLength(2);
    });
  });

  describe('isOptimizationNeeded() - Decision Logic', () => {
    it('should return true when cache size exceeds limit', async () => {
      // Create exactly 1001 entries (exceeds maxCacheSize of 1000)
      const entries = Array.from({ length: 1001 }, (_, i) => ({
        sourceText: `Text ${i}`,
        targetText: `文本 ${i}`,
        sourceLanguage: 'en',
        targetLanguage: 'zh-TW',
        sourceHash: `hash${i}`,
        qualityScore: 0.8,
        usageCount: 1,
        createdBy: 'api' as const,
      }));

      for (let i = 0; i < entries.length; i += 100) {
        await prisma.translationCache.createMany({
          data: entries.slice(i, i + 100),
        });
      }

      service['lastOptimization'] = new Date(); // Recent optimization

      const result = await service.isOptimizationNeeded();
      expect(result).toBe(true);
    });

    it('should return true when average quality is below threshold', async () => {
      await prisma.translationCache.createMany({
        data: [
          {
            sourceText: 'Low 1',
            targetText: '低 1',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'low1',
            qualityScore: 0.4, // Low quality
            usageCount: 1,
            createdBy: 'api',
          },
          {
            sourceText: 'Low 2',
            targetText: '低 2',
            sourceLanguage: 'en',
            targetLanguage: 'zh-TW',
            sourceHash: 'low2',
            qualityScore: 0.5, // Low quality
            usageCount: 1,
            createdBy: 'api',
          },
        ],
      });

      service['lastOptimization'] = new Date(); // Recent optimization

      const result = await service.isOptimizationNeeded();
      expect(result).toBe(true); // Average quality = 0.45 < 0.6
    });

    it('should return false when no optimization is needed', async () => {
      await prisma.translationCache.create({
        data: {
          sourceText: 'High quality',
          targetText: '高质量',
          sourceLanguage: 'en',
          targetLanguage: 'zh-TW',
          sourceHash: 'high',
          qualityScore: 0.9, // High quality
          usageCount: 10,
          createdBy: 'api',
        },
      });

      service['lastOptimization'] = new Date(); // Recent optimization

      const result = await service.isOptimizationNeeded();
      expect(result).toBe(false); // Small cache, high quality, recent optimization
    });

    it('should return true when enough time has passed since last optimization', async () => {
      const oldOptimizationTime = new Date(TEST_DATES.now.getTime() - 25 * 60 * 60 * 1000); // 25 hours ago
      service['lastOptimization'] = oldOptimizationTime;

      const result = await service.isOptimizationNeeded();
      expect(result).toBe(true); // > 24 hours since last optimization
    });
  });

  describe('calculateStringSimilarity() - Algorithm Verification', () => {
    it('should return exact similarity scores for known inputs', () => {
      const testCases = [
        { str1: 'hello', str2: 'hello', expected: 1.0 },
        { str1: '', str2: '', expected: 1.0 },
        { str1: 'abc', str2: 'xyz', expected: 0.0 },
        { str1: 'Hello world', str2: 'Hello World', expected: 10/11 }, // 1 char diff out of 11
        { str1: 'test', str2: 'testing', expected: 4/7 }, // 4 matching chars out of 7
      ];

      for (const testCase of testCases) {
        const result = service['calculateStringSimilarity'](testCase.str1, testCase.str2);
        expect(result).toBeCloseTo(testCase.expected, 3);
      }
    });

    it('should handle large strings efficiently', () => {
      const longText1 = 'a'.repeat(1000);
      const longText2 = 'a'.repeat(999) + 'b';

      const startTime = Date.now();
      const similarity = service['calculateStringSimilarity'](longText1, longText2);
      const duration = Date.now() - startTime;

      expect(similarity).toBeCloseTo(0.999, 3);
      expect(duration).toBeLessThan(100); // Should complete quickly
    });
  });
});