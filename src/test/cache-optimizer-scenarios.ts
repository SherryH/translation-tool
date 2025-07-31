/**
 * Deterministic Test Scenarios for Cache Optimizer
 * 
 * Provides predictable test data with known expected outcomes
 * for systematic testing of cache optimization logic
 */

export interface TestEntry {
  sourceText: string;
  targetText: string;
  sourceLanguage: string;
  targetLanguage: string;
  sourceHash: string;
  qualityScore: number;
  usageCount: number;
  createdBy: 'api' | 'human' | 'corrected';
  documentType: string;
  lastUsed: Date;
}

export interface ScenarioOutcome {
  willBeDeletedByLowQuality: boolean;
  willBeDeletedByAge: boolean;
  willBeOptimized: boolean;
  expectedFinalQualityScore?: number;
  reason: string;
}

export interface TestScenario {
  name: string;
  entry: TestEntry;
  outcome: ScenarioOutcome;
}

/**
 * Configuration that matches CacheOptimizerService defaults
 */
export const TEST_CONFIG = {
  qualityThreshold: 0.3,
  usageThreshold: 1,
  maxAge: 90, // days
  frequentUsageThreshold: 10, // for quality score boosting
  lowUsageThreshold: 2, // for quality score reduction
};

/**
 * Base dates for deterministic testing
 */
export const TEST_DATES = {
  now: new Date('2024-01-15T10:00:00Z'),
  recent: new Date('2024-01-10T10:00:00Z'), // 5 days ago
  borderline: new Date('2023-10-17T10:00:00Z'), // Exactly 90 days ago
  old: new Date('2023-10-01T10:00:00Z'), // 106 days ago (should be deleted)
  veryOld: new Date('2023-07-01T10:00:00Z'), // 198 days ago
};

/**
 * Systematic test scenarios covering all combinations
 */
export const CACHE_OPTIMIZER_SCENARIOS: TestScenario[] = [
  // Scenario 1: Should be deleted by low quality
  {
    name: 'Low Quality API Entry',
    entry: {
      sourceText: 'Low quality translation',
      targetText: '低品質翻譯',
      sourceLanguage: 'en',
      targetLanguage: 'zh-TW',
      sourceHash: 'hash_low_quality',
      qualityScore: 0.2, // Below 0.3 threshold
      usageCount: 0, // Below 1 threshold
      createdBy: 'api',
      documentType: 'general',
      lastUsed: TEST_DATES.recent,
    },
    outcome: {
      willBeDeletedByLowQuality: true,
      willBeDeletedByAge: false,
      willBeOptimized: false,
      reason: 'qualityScore < 0.3 AND usageCount < 1 AND createdBy != human',
    },
  },

  // Scenario 2: Should be deleted by age
  {
    name: 'Old Unused API Entry',
    entry: {
      sourceText: 'Old unused entry',
      targetText: '舊的未使用條目',
      sourceLanguage: 'en',
      targetLanguage: 'zh-TW',
      sourceHash: 'hash_old_unused',
      qualityScore: 0.6, // Good quality
      usageCount: 2, // Low usage (< 5)
      createdBy: 'api',
      documentType: 'general',
      lastUsed: TEST_DATES.old, // > 90 days ago
    },
    outcome: {
      willBeDeletedByLowQuality: false,
      willBeDeletedByAge: true,
      willBeOptimized: false,
      reason: 'lastUsed > 90 days AND usageCount < 5 AND createdBy != human',
    },
  },

  // Scenario 3: Should be kept and optimized (frequent usage)
  {
    name: 'Frequent High Quality Entry',
    entry: {
      sourceText: 'Frequently used translation',
      targetText: '經常使用的翻譯',
      sourceLanguage: 'en',
      targetLanguage: 'zh-TW',
      sourceHash: 'hash_frequent',
      qualityScore: 0.7,
      usageCount: 15, // High usage (>= 10)
      createdBy: 'api',
      documentType: 'general',
      lastUsed: TEST_DATES.recent,
    },
    outcome: {
      willBeDeletedByLowQuality: false,
      willBeDeletedByAge: false,
      willBeOptimized: true,
      expectedFinalQualityScore: 0.85, // 0.7 + min(0.2, 15 * 0.01)
      reason: 'High usage will boost quality score',
    },
  },

  // Scenario 4: Should be kept but score reduced (low usage)
  {
    name: 'Low Usage Mediocre Entry',
    entry: {
      sourceText: 'Rarely used translation',
      targetText: '很少使用的翻譯',
      sourceLanguage: 'en',
      targetLanguage: 'zh-TW',
      sourceHash: 'hash_rare',
      qualityScore: 0.8,
      usageCount: 1, // Low usage (< 2)
      createdBy: 'api',
      documentType: 'general',
      lastUsed: TEST_DATES.recent,
    },
    outcome: {
      willBeDeletedByLowQuality: false,
      willBeDeletedByAge: false,
      willBeOptimized: true,
      expectedFinalQualityScore: 0.7, // 0.8 - 0.1
      reason: 'Low usage will reduce quality score',
    },
  },

  // Scenario 5: Human translation (should never be deleted)
  {
    name: 'Low Quality Human Translation',
    entry: {
      sourceText: 'Human translation',
      targetText: '人工翻譯',
      sourceLanguage: 'en',
      targetLanguage: 'zh-TW',
      sourceHash: 'hash_human',
      qualityScore: 0.1, // Very low quality
      usageCount: 0, // No usage
      createdBy: 'human',
      documentType: 'general',
      lastUsed: TEST_DATES.veryOld, // Very old
    },
    outcome: {
      willBeDeletedByLowQuality: false,
      willBeDeletedByAge: false,
      willBeOptimized: false,
      reason: 'Human translations are always preserved',
    },
  },

  // Scenario 6: Boundary case - exactly at quality threshold
  {
    name: 'Boundary Quality Entry',
    entry: {
      sourceText: 'Boundary quality',
      targetText: '邊界品質',
      sourceLanguage: 'en',
      targetLanguage: 'zh-TW',
      sourceHash: 'hash_boundary_quality',
      qualityScore: 0.3, // Exactly at threshold
      usageCount: 1, // Exactly at threshold
      createdBy: 'api',
      documentType: 'general',
      lastUsed: TEST_DATES.recent,
    },
    outcome: {
      willBeDeletedByLowQuality: false, // >= 0.3 and >= 1
      willBeDeletedByAge: false,
      willBeOptimized: false,
      reason: 'Exactly at thresholds, should be kept',
    },
  },

  // Scenario 7: Boundary case - exactly at age threshold
  {
    name: 'Boundary Age Entry',
    entry: {
      sourceText: 'Boundary age entry',
      targetText: '邊界年齡條目',
      sourceLanguage: 'en',
      targetLanguage: 'zh-TW',
      sourceHash: 'hash_boundary_age',
      qualityScore: 0.6,
      usageCount: 4, // < 5, so deletable if old enough
      createdBy: 'api',
      documentType: 'general',
      lastUsed: TEST_DATES.borderline, // Exactly 90 days ago
    },
    outcome: {
      willBeDeletedByLowQuality: false,
      willBeDeletedByAge: false, // Should be >= 90 days to be deleted
      willBeOptimized: false,
      reason: 'Exactly at 90 day boundary, should be kept',
    },
  },

  // Scenario 8: Entry that meets both deletion criteria
  {
    name: 'Double Delete Criteria Entry',
    entry: {
      sourceText: 'Should be deleted twice',
      targetText: '應該被刪除兩次',
      sourceLanguage: 'en',
      targetLanguage: 'zh-TW',
      sourceHash: 'hash_double_delete',
      qualityScore: 0.1, // Low quality
      usageCount: 0, // Low usage
      createdBy: 'api',
      documentType: 'general',
      lastUsed: TEST_DATES.old, // Old
    },
    outcome: {
      willBeDeletedByLowQuality: true, // Will be deleted in first pass
      willBeDeletedByAge: false, // Won't reach second pass
      willBeOptimized: false,
      reason: 'Deleted by low quality check before age check',
    },
  },
];

/**
 * Deduplication test scenarios
 */
export const DEDUPLICATION_SCENARIOS = [
  {
    name: 'Exact Duplicates',
    entries: [
      {
        sourceText: 'Hello world',
        targetText: '你好世界1',
        sourceHash: 'dup1',
        qualityScore: 0.9,
        usageCount: 10,
      },
      {
        sourceText: 'Hello world', // Exact duplicate
        targetText: '你好世界2',
        sourceHash: 'dup2',
        qualityScore: 0.8,
        usageCount: 5,
      },
    ],
    expected: {
      remaining: 1,
      combinedUsageCount: 15,
      bestQualityScore: 0.9,
    },
  },
  {
    name: 'Similar Entries (95%+ similarity)',
    entries: [
      {
        sourceText: 'Hello world!',
        targetText: '你好世界！',
        sourceHash: 'sim1',
        qualityScore: 0.85,
        usageCount: 8,
      },
      {
        sourceText: 'Hello world.', // Very similar (95%+ similarity)
        targetText: '你好世界。',
        sourceHash: 'sim2',
        qualityScore: 0.75,
        usageCount: 3,
      },
    ],
    expected: {
      remaining: 1,
      combinedUsageCount: 11,
      bestQualityScore: 0.85,
    },
  },
];

/**
 * Calculate expected optimization results
 */
export function calculateExpectedResults(scenarios: TestScenario[]): {
  entriesRemoved: number;
  entriesOptimized: number;
  remainingEntries: number;
} {
  let entriesRemoved = 0;
  let entriesOptimized = 0;
  let remainingEntries = 0;

  for (const scenario of scenarios) {
    if (scenario.outcome.willBeDeletedByLowQuality || scenario.outcome.willBeDeletedByAge) {
      entriesRemoved++;
    } else {
      remainingEntries++;
      if (scenario.outcome.willBeOptimized) {
        entriesOptimized++;
      }
    }
  }

  return { entriesRemoved, entriesOptimized, remainingEntries };
}

/**
 * Generate test data from scenarios
 */
export function generateTestData(scenarios: TestScenario[]): TestEntry[] {
  return scenarios.map(scenario => scenario.entry);
}