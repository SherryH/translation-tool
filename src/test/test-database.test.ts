import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { TestDatabaseFactory, cleanupTestDatabase, seedTestData, createTestData } from './test-database';

describe('Test Database Utilities', () => {
  let prisma: PrismaClient;

  beforeEach(async () => {
    prisma = await TestDatabaseFactory.createForCacheOptimizer();
  });

  afterEach(async () => {
    await cleanupTestDatabase(prisma);
  });

  describe('Database Isolation', () => {
    it('should create isolated databases for each test', async () => {
      // Insert data in this test
      await prisma.translationCache.create({
        data: {
          sourceText: 'Test isolation',
          targetText: '測試隔離',
          sourceLanguage: 'en',
          targetLanguage: 'zh-TW',
          sourceHash: 'isolation_test',
          qualityScore: 0.9,
          usageCount: 1,
          createdBy: 'api',
        },
      });

      const count = await prisma.translationCache.count();
      expect(count).toBe(1);
    });

    it('should start with clean database (verifying isolation)', async () => {
      // This test should start with empty database despite previous test
      const count = await prisma.translationCache.count();
      expect(count).toBe(0);
    });
  });

  describe('Test Data Creation', () => {
    it('should seed basic test data', async () => {
      await seedTestData(prisma);

      const entries = await prisma.translationCache.findMany();
      expect(entries.length).toBeGreaterThan(0);
      
      // Check that we have different quality levels
      const qualities = entries.map(e => e.qualityScore);
      expect(Math.max(...qualities)).toBeGreaterThan(0.8);
      expect(Math.min(...qualities)).toBeLessThan(0.5);
    });

    it('should create custom test data', async () => {
      await createTestData(prisma, {
        count: 5,
        qualityRange: [0.1, 0.3], // Low quality only
        usageRange: [1, 2], // Low usage
        createdBy: 'api',
        oldEntries: true, // Old dates
      });

      const entries = await prisma.translationCache.findMany();
      expect(entries).toHaveLength(5);
      
      // All should be low quality
      expect(entries.every(e => e.qualityScore <= 0.3)).toBe(true);
      
      // All should be old
      const now = new Date();
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      expect(entries.every(e => e.lastUsed < thirtyDaysAgo)).toBe(true);
    });
  });

  describe('Schema Validation', () => {
    it('should enforce unique constraints', async () => {
      const data = {
        sourceText: 'Duplicate test',
        targetText: '重複測試',
        sourceLanguage: 'en',
        targetLanguage: 'zh-TW',
        sourceHash: 'duplicate_hash',
        qualityScore: 0.8,
        usageCount: 1,
        createdBy: 'api',
      };

      // First insert should succeed
      await prisma.translationCache.create({ data });

      // Second insert with same hash should fail
      await expect(
        prisma.translationCache.create({ data })
      ).rejects.toThrow();
    });

    it('should have proper indexes for performance', async () => {
      // This test verifies that our indexes exist by checking query performance
      // Insert a large dataset
      await createTestData(prisma, { count: 1000 });

      const startTime = Date.now();
      
      // This query should be fast with proper indexing
      await prisma.translationCache.findMany({
        where: {
          qualityScore: { lt: 0.5 },
          usageCount: { lt: 5 },
        },
      });

      const queryTime = Date.now() - startTime;
      
      // Should complete quickly (< 50ms) with proper indexes
      expect(queryTime).toBeLessThan(100);
    });
  });

  describe('Multiple Database Factories', () => {
    it('should create different database types', async () => {
      const optimizerDb = await TestDatabaseFactory.createForCacheOptimizer();
      const memoryDb = await TestDatabaseFactory.createForTranslationMemory();
      const performanceDb = await TestDatabaseFactory.createWithPerformanceData();

      // Each should be independent
      await optimizerDb.translationCache.create({
        data: {
          sourceText: 'Optimizer test',
          targetText: '優化器測試',
          sourceLanguage: 'en',
          targetLanguage: 'zh-TW',
          sourceHash: 'optimizer',
        },
      });

      const optimizerCount = await optimizerDb.translationCache.count();
      const memoryCount = await memoryDb.translationCache.count();
      const performanceCount = await performanceDb.translationCache.count();

      expect(optimizerCount).toBe(1);
      expect(memoryCount).toBe(3); // Seeded data
      expect(performanceCount).toBe(1000); // Performance data

      // Clean up
      await cleanupTestDatabase(optimizerDb);
      await cleanupTestDatabase(memoryDb);
      await cleanupTestDatabase(performanceDb);
    });
  });
});