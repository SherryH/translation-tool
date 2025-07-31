/**
 * Test Data Scenarios for EmbeddingSearchService
 * Provides deterministic test data for all test cases
 */

export interface TestScenario {
  query: string;
  candidates: string[];
  expectedMatches: Array<{
    text: string;
    minSimilarity: number;
    maxSimilarity: number;
  }>;
  description: string;
}

export interface EdgeCaseScenario {
  input: string;
  expectedBehavior: string;
  shouldThrow?: boolean;
}

// Happy Path Test Scenarios
export const happyPathScenarios: TestScenario[] = [
  {
    description: 'Exact match scenario',
    query: 'The weather is nice today',
    candidates: [
      'The weather is nice today',
      'Today the weather is nice',
      'It is a beautiful day',
      'The stock market is up'
    ],
    expectedMatches: [
      { text: 'The weather is nice today', minSimilarity: 0.99, maxSimilarity: 1.0 },
      { text: 'Today the weather is nice', minSimilarity: 0.90, maxSimilarity: 1.0 }
    ]
  },
  {
    description: 'News headline similarity',
    query: 'Company announces quarterly earnings report',
    candidates: [
      'Company reports quarterly earnings',
      'Quarterly financial results announced',
      'Annual report published by company',
      'Weather forecast for tomorrow'
    ],
    expectedMatches: [
      { text: 'Company reports quarterly earnings', minSimilarity: 0.50, maxSimilarity: 0.90 },
      { text: 'Quarterly financial results announced', minSimilarity: 0.40, maxSimilarity: 0.85 }
    ]
  },
  {
    description: 'Traditional Chinese text similarity',
    query: '今天天氣很好',
    candidates: [
      '今天天氣很好',
      '天氣今天很好',
      '今日天氣不錯',
      '明天會下雨'
    ],
    expectedMatches: [
      { text: '今天天氣很好', minSimilarity: 0.99, maxSimilarity: 1.0 },
      { text: '天氣今天很好', minSimilarity: 0.60, maxSimilarity: 0.95 },
      { text: '今日天氣不錯', minSimilarity: 0.40, maxSimilarity: 0.85 }
    ]
  },
  {
    description: 'Activity record matching',
    query: 'Meeting scheduled for 3pm with marketing team',
    candidates: [
      'Marketing team meeting at 3pm',
      'Meeting with marketing scheduled at 3:00 PM',
      'Sales meeting at 2pm',
      'Lunch break at noon'
    ],
    expectedMatches: [
      { text: 'Marketing team meeting at 3pm', minSimilarity: 0.50, maxSimilarity: 0.95 },
      { text: 'Meeting with marketing scheduled at 3:00 PM', minSimilarity: 0.40, maxSimilarity: 0.90 }
    ]
  }
];

// Edge Case Scenarios
export const edgeCaseScenarios: EdgeCaseScenario[] = [
  {
    input: '',
    expectedBehavior: 'Returns zero vector or minimal embedding',
    shouldThrow: false
  },
  {
    input: '   ',
    expectedBehavior: 'Handles whitespace-only input gracefully',
    shouldThrow: false
  },
  {
    input: '!!!',
    expectedBehavior: 'Handles punctuation-only input',
    shouldThrow: false
  },
  {
    input: 'a',
    expectedBehavior: 'Processes single character',
    shouldThrow: false
  },
  {
    input: '好',
    expectedBehavior: 'Processes single Chinese character',
    shouldThrow: false
  },
  {
    input: 'café résumé naïve',
    expectedBehavior: 'Handles Unicode characters correctly',
    shouldThrow: false
  },
  {
    input: 'Hello 👋 World 🌍',
    expectedBehavior: 'Processes emojis without crashing',
    shouldThrow: false
  },
  {
    input: 'Hello 你好 مرحبا',
    expectedBehavior: 'Handles mixed scripts',
    shouldThrow: false
  }
];

// Performance Test Data
export const performanceTestData = {
  largeCandidateSet: Array.from({ length: 1000 }, (_, i) => 
    `News article number ${i}: Company reports earnings of $${i * 1000}`
  ),
  veryLongText: 'Lorem ipsum dolor sit amet, '.repeat(400), // ~10,000 characters
  batchTexts: Array.from({ length: 100 }, (_, i) => 
    `Batch text ${i}: Testing embedding generation`
  )
};

// Case Sensitivity Test Data
export const caseSensitivityData = [
  'HELLO WORLD',
  'hello world',
  'Hello World',
  'HeLLo WoRLd'
];

// Substring Test Data
export const substringTestData = {
  query: 'New York',
  candidates: [
    'New York City',
    'York',
    'New',
    'I love New York',
    'York New'
  ]
};

// Word Order Test Data
export const wordOrderTestData = {
  pairs: [
    ['Red car fast', 'Fast red car'],
    ['Meeting tomorrow important', 'Important meeting tomorrow'],
    ['資料分析報告', '報告資料分析']
  ]
};

// Database Test Scenarios
export const databaseTestScenarios = {
  // Test data for persistence
  embeddingsToSave: new Map([
    ['hash1', Array.from({ length: 384 }, (_, i) => Math.sin(i))],
    ['hash2', Array.from({ length: 384 }, (_, i) => Math.cos(i))],
    ['hash3', Array.from({ length: 384 }, (_, i) => i / 384)]
  ]),
  
  textsToSave: new Map([
    ['hash1', 'First test document for embedding storage'],
    ['hash2', 'Second test document with different content'],
    ['hash3', 'Third document for testing retrieval']
  ]),
  
  // Languages for testing
  testLanguages: {
    source: 'en',
    target: 'zh-TW'
  }
};

// Threshold Boundary Test Data
export const thresholdTestData = [
  { text1: 'Test document A', text2: 'Test document A', expectedSimilarity: 1.0 },
  { text1: 'Test document B', text2: 'Test document C', expectedSimilarity: 0.749 },
  { text1: 'Test document D', text2: 'Test document D!', expectedSimilarity: 0.751 }
];

// Zero Vector Test Cases
export const zeroVectorTestCases = [
  '', // Empty string
  ' ', // Single space
  '\n\t', // Only whitespace
  '...', // Only punctuation that gets removed
];

// N-gram Edge Cases
export const ngramEdgeCases = [
  { text: 'ab', n: 3, expectedNgrams: [] }, // Text shorter than n
  { text: 'abc', n: 3, expectedNgrams: ['abc'] }, // Text exactly n
  { text: 'abcd', n: 3, expectedNgrams: ['abc', 'bcd'] }, // Text longer than n
];

// Expected Embedding Properties
export const embeddingProperties = {
  dimension: 384,
  magnitudeTolerance: 0.001, // For unit vector verification
  zeroThreshold: 0.0001 // Values below this are considered zero
};