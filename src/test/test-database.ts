/**
 * Test Database Utilities
 * 
 * Provides isolated database instances for testing to prevent test interference
 * and ensure clean state for each test
 */

import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'crypto';

/**
 * Create a fresh isolated test database for each test
 * Uses unique in-memory database to prevent test interference
 */
export function createTestDatabase(): PrismaClient {
  // Create unique database name to ensure complete isolation
  const dbId = randomBytes(8).toString('hex');
  
  const prisma = new PrismaClient({
    datasources: {
      db: {
        // Each test gets its own isolated in-memory database
        url: `file:test_${dbId}.db?mode=memory&cache=private`,
      },
    },
    // Disable logging in tests for cleaner output
    log: [],
  });

  return prisma;
}

/**
 * Setup database schema for testing
 * Creates all required tables with proper structure
 */
export async function setupTestSchema(prisma: PrismaClient): Promise<void> {
  // Translation cache table
  await prisma.$executeRawUnsafe(`
    CREATE TABLE translation_cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sourceText TEXT NOT NULL,
      targetText TEXT NOT NULL,
      sourceLanguage TEXT NOT NULL,
      targetLanguage TEXT NOT NULL,
      sourceHash TEXT NOT NULL,
      documentType TEXT DEFAULT 'general',
      confidence REAL DEFAULT 0.8,
      createdBy TEXT DEFAULT 'api',
      usageCount INTEGER DEFAULT 1,
      qualityScore REAL DEFAULT 0.8,
      createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
      lastUsed DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Create indexes for performance
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX idx_translation_cache_hash 
    ON translation_cache(sourceHash, sourceLanguage, targetLanguage)
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX idx_translation_cache_quality 
    ON translation_cache(qualityScore)
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX idx_translation_cache_usage 
    ON translation_cache(usageCount)
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX idx_translation_cache_last_used 
    ON translation_cache(lastUsed)
  `);

  // Performance metrics table
  await prisma.$executeRawUnsafe(`
    CREATE TABLE performance_metrics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      metricType TEXT NOT NULL,
      metricValue REAL NOT NULL,
      metricUnit TEXT NOT NULL,
      contextId TEXT,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Documents table (if needed for future tests)
  await prisma.$executeRawUnsafe(`
    CREATE TABLE documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      fileHash TEXT UNIQUE NOT NULL,
      sourceLanguage TEXT NOT NULL,
      targetLanguage TEXT NOT NULL,
      documentType TEXT DEFAULT 'general',
      status TEXT DEFAULT 'pending',
      totalSegments INTEGER DEFAULT 0,
      processedSegments INTEGER DEFAULT 0,
      cacheHitRate REAL DEFAULT 0.0,
      processingTimeMs INTEGER,
      createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
      updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
      metadata TEXT
    )
  `);

  // Agent logs table (if needed for future tests)
  await prisma.$executeRawUnsafe(`
    CREATE TABLE agent_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      documentId INTEGER NOT NULL,
      agentName TEXT NOT NULL,
      phase TEXT NOT NULL,
      status TEXT NOT NULL,
      processingTimeMs INTEGER,
      inputData TEXT,
      outputData TEXT,
      errorMessage TEXT,
      createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (documentId) REFERENCES documents(id) ON DELETE CASCADE
    )
  `);

  // Quality metrics table (if needed for future tests)
  await prisma.$executeRawUnsafe(`
    CREATE TABLE quality_metrics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      documentId INTEGER NOT NULL,
      metricType TEXT NOT NULL,
      metricValue REAL NOT NULL,
      agentName TEXT,
      createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (documentId) REFERENCES documents(id) ON DELETE CASCADE
    )
  `);

  // Fuzzy translations table for embedding search
  await prisma.$executeRawUnsafe(`
    CREATE TABLE fuzzy_translations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sourceText TEXT NOT NULL,
      targetText TEXT NOT NULL,
      sourceLanguage TEXT NOT NULL,
      targetLanguage TEXT NOT NULL,
      documentType TEXT DEFAULT 'general',
      embedding BLOB,
      confidence REAL DEFAULT 0.8,
      similarityThreshold REAL DEFAULT 0.85,
      usageCount INTEGER DEFAULT 1,
      qualityScore REAL DEFAULT 0.8,
      createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
      lastUsed DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Create indexes for fuzzy translations
  await prisma.$executeRawUnsafe(`
    CREATE INDEX idx_fuzzy_translations_languages 
    ON fuzzy_translations(sourceLanguage, targetLanguage)
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX idx_fuzzy_translations_similarity 
    ON fuzzy_translations(similarityThreshold, sourceLanguage, targetLanguage)
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX idx_fuzzy_translations_documentType 
    ON fuzzy_translations(documentType)
  `);

  await prisma.$executeRawUnsafe(`
    CREATE INDEX idx_fuzzy_translations_lastUsed 
    ON fuzzy_translations(lastUsed)
  `);
}

/**
 * Clean up test database
 * Ensures proper cleanup after tests
 */
export async function cleanupTestDatabase(prisma: PrismaClient): Promise<void> {
  try {
    // Clear all data from tables
    await prisma.translationCache.deleteMany();
    await prisma.performanceMetric.deleteMany();
    await prisma.fuzzyTranslation.deleteMany();
    
    // Try to clean up other tables if they exist
    try {
      await prisma.$executeRawUnsafe('DELETE FROM agent_logs');
      await prisma.$executeRawUnsafe('DELETE FROM quality_metrics');
      await prisma.$executeRawUnsafe('DELETE FROM documents');
    } catch {
      // Tables might not exist in all tests, that's ok
    }
  } catch (error) {
    console.warn('Error cleaning up test database:', error);
  } finally {
    await prisma.$disconnect();
  }
}

/**
 * Seed test data for common test scenarios
 */
export async function seedTestData(prisma: PrismaClient): Promise<void> {
  await prisma.translationCache.createMany({
    data: [
      {
        sourceText: 'Hello world',
        targetText: '你好世界',
        sourceLanguage: 'en',
        targetLanguage: 'zh-TW',
        sourceHash: 'hash_hello',
        qualityScore: 0.95,
        usageCount: 10,
        createdBy: 'human',
        documentType: 'general',
      },
      {
        sourceText: 'Good morning',
        targetText: '早上好',
        sourceLanguage: 'en',
        targetLanguage: 'zh-TW',
        sourceHash: 'hash_morning',
        qualityScore: 0.8,
        usageCount: 5,
        createdBy: 'api',
        documentType: 'general',
      },
      {
        sourceText: 'Low quality translation',
        targetText: '低质量翻译',
        sourceLanguage: 'en',
        targetLanguage: 'zh-TW',
        sourceHash: 'hash_low_quality',
        qualityScore: 0.2,
        usageCount: 1,
        createdBy: 'api',
        documentType: 'general',
      },
    ],
  });
}

/**
 * Helper to create test data with specific characteristics
 */
export interface TestDataOptions {
  count?: number;
  qualityRange?: [number, number];
  usageRange?: [number, number];
  createdBy?: 'api' | 'human' | 'corrected';
  documentType?: string;
  oldEntries?: boolean; // Create entries with old lastUsed dates
}

export async function createTestData(
  prisma: PrismaClient, 
  options: TestDataOptions = {}
): Promise<void> {
  const {
    count = 10,
    qualityRange = [0.1, 1.0],
    usageRange = [1, 20],
    createdBy = 'api',
    documentType = 'general',
    oldEntries = false,
  } = options;

  const data = Array.from({ length: count }, (_, i) => {
    const quality = qualityRange[0] + (qualityRange[1] - qualityRange[0]) * Math.random();
    const usage = usageRange[0] + Math.floor((usageRange[1] - usageRange[0]) * Math.random());
    
    let lastUsed = new Date();
    if (oldEntries) {
      // Create entries that are 60-120 days old
      const daysOld = 60 + Math.floor(60 * Math.random());
      lastUsed = new Date(Date.now() - daysOld * 24 * 60 * 60 * 1000);
    }

    return {
      sourceText: `Test text ${i}`,
      targetText: `测试文本 ${i}`,
      sourceLanguage: 'en',
      targetLanguage: 'zh-TW',
      sourceHash: `hash_${i}_${Date.now()}`,
      qualityScore: quality,
      usageCount: usage,
      createdBy,
      documentType,
      lastUsed,
    };
  });

  await prisma.translationCache.createMany({ data });
}

/**
 * Test database factory for different test scenarios
 */
export class TestDatabaseFactory {
  /**
   * Create database for cache optimizer tests
   */
  static async createForCacheOptimizer(): Promise<PrismaClient> {
    const prisma = createTestDatabase();
    await setupTestSchema(prisma);
    return prisma;
  }

  /**
   * Create database for translation memory tests
   */
  static async createForTranslationMemory(): Promise<PrismaClient> {
    const prisma = createTestDatabase();
    await setupTestSchema(prisma);
    await seedTestData(prisma);
    return prisma;
  }

  /**
   * Create database for translation service tests
   */
  static async createForTranslationService(): Promise<PrismaClient> {
    const prisma = createTestDatabase();
    await setupTestSchema(prisma);
    return prisma;
  }

  /**
   * Create database with performance test data
   */
  static async createWithPerformanceData(): Promise<PrismaClient> {
    const prisma = createTestDatabase();
    await setupTestSchema(prisma);
    
    // Create large dataset for performance testing
    await createTestData(prisma, { count: 1000, qualityRange: [0.1, 1.0] });
    
    return prisma;
  }
}