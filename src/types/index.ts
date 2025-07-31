/**
 * Core Type Definitions for Multi-Agent Translation System
 * 
 * All types must follow TypeScript strict mode requirements from CLAUDE.md
 * No 'any' types allowed - use proper typing throughout
 */

// =============================================================================
// CORE SYSTEM TYPES
// =============================================================================

export type LanguageCode = 'en' | 'zh-TW' | 'ar' | 'tr';
export type DocumentType = 'news' | 'activity_record' | 'general';
export type ProcessingPhase = 'initialization' | 'extraction' | 'segmentation' | 'translation' | 'qa' | 'assembly';
export type AgentState = 'idle' | 'initializing' | 'processing' | 'completed' | 'error';

// =============================================================================
// AGENT INTERFACES
// =============================================================================

export interface BaseAgent {
  readonly name: string;
  readonly dependencies: string[];
  initialize(context: TranslationContext): Promise<void>;
  process(input: AgentInput, context: TranslationContext): Promise<AgentResult>;
  cleanup(context: TranslationContext): Promise<void>;
  validateInput(input: AgentInput): ValidationResult;
  handleError(error: Error, context: TranslationContext): Promise<ErrorRecovery>;
}

export interface AgentInput {
  data: Record<string, unknown>;
  metadata: {
    timestamp: string;
    requestId?: string;
    priority?: 'low' | 'normal' | 'high';
  };
}

export interface AgentResult {
  success: boolean;
  data: unknown;
  metadata: AgentMetadata;
  performance: PerformanceMetrics;
  nextSteps?: string[];
  errors?: ProcessingError[];
}

export interface AgentMetadata {
  agentName: string;
  processingTime: number;
  inputSize?: number;
  outputSize?: number;
  timestamp: string;
  contextId: string;
  errorOccurred?: boolean;
}

export interface PerformanceMetrics {
  processingTimeMs: number;
  memoryUsageMB: number;
  cacheHitRate: number;
  throughputPerSecond: number;
}

// =============================================================================
// TRANSLATION CONTEXT
// =============================================================================

export interface TranslationContext {
  // Document metadata
  documentId: string;
  sourceLanguage: LanguageCode;
  targetLanguage: LanguageCode;
  documentType: DocumentType;
  
  // Processing state
  currentPhase: ProcessingPhase;
  completedPhases: string[];
  processingMetrics: {
    totalSegments: number;
    processedSegments: number;
    cacheHitRate: number;
    averageConfidence: number;
  };
  
  // Domain knowledge
  terminologyPreferences: Map<string, string>;
  styleGuide: Record<string, unknown>;
  qualityThresholds: QualityMetrics;
  
  // Inter-agent communication
  agentStates: Map<string, AgentState>;
  sharedDecisions: Decision[];
  errorRecoveryState?: RecoveryContext;
}

export interface QualityMetrics {
  memoryThreshold: number;
  confidenceThreshold: number;
  consistencyThreshold?: number;
  accuracyThreshold?: number;
}

export interface Decision {
  id: string;
  agentName: string;
  decision: string;
  reasoning: string;
  confidence: number;
  timestamp: string;
  affectedComponents: string[];
}

export interface RecoveryContext {
  originalError: ProcessingError;
  recoveryAttempts: number;
  maxRecoveryAttempts: number;
  lastRecoveryAction: string;
  recoveryStartTime: string;
}

// =============================================================================
// TRANSLATION MEMORY TYPES
// =============================================================================

export interface CachedTranslation {
  id: number;
  sourceText: string;
  targetText: string;
  sourceLanguage: LanguageCode;
  targetLanguage: LanguageCode;
  sourceHash: string;
  documentType: string;
  confidence: number;
  createdBy: 'human' | 'api' | 'corrected';
  usageCount: number;
  lastUsed: Date;
  qualityScore: number;
  embedding?: number[];
}

export interface FuzzyMatch extends CachedTranslation {
  similarityScore: number;
  matchType: 'exact' | 'fuzzy' | 'terminology';
}

export interface MemoryResult {
  translation: CachedTranslation | null;
  source: 'exact_cache' | 'fuzzy_cache' | 'terminology' | 'none';
  confidence: number;
  similarityScore: number;
}

export interface CacheMetrics {
  exactHits: number;
  fuzzyHits: number;
  terminologyHits: number;
  misses: number;
  totalRequests: number;
}

export interface TerminologyMatch {
  sourceTerm: string;
  targetTerm: string;
  domain: string;
  confidence: number;
  position: {
    start: number;
    end: number;
  };
}

// =============================================================================
// API INTEGRATION TYPES
// =============================================================================

export interface TranslationProvider {
  name: 'google' | 'deepl' | 'azure';
  priority: number;
  costPerChar: number;
  qualityScore: number;
  rateLimit: RateLimit;
  supportedLanguages: LanguagePair[];
}

export interface RateLimit {
  requestsPerSecond: number;
  charactersPerSecond: number;
  burstCapacity?: number;
}

export interface LanguagePair {
  source: LanguageCode;
  target: LanguageCode;
  supported: boolean;
  qualityScore?: number;
}

export interface TranslationBatch {
  segments: TextSegment[];
  batchId?: string;
  priority?: 'low' | 'normal' | 'high';
  maxRetries?: number;
}

export interface TextSegment {
  id: string;
  text: string;
  context?: string;
  position?: {
    page: number;
    paragraph: number;
    sentence: number;
  };
  metadata?: Record<string, unknown>;
}

export interface TranslationSegment {
  text: string;
  id?: string;
  metadata?: Record<string, unknown>;
}

export interface ApiResponse {
  success: boolean;
  translations: TranslationResult[];
  metadata: {
    provider: string;
    model?: string;
    characterCount: number;
    processingTime: number;
    requestId: string;
  };
  errors?: ApiError[];
}

export interface TranslationResult {
  originalText?: string;
  translatedText: string;
  detectedSourceLanguage?: string;
  confidence: number;
  index?: number;
  alternatives?: string[];
  source?: 'exact_cache' | 'fuzzy_cache' | 'terminology' | 'api' | 'none' | 'error';
  cached?: boolean;
  metadata?: Record<string, unknown>;
}

export interface ApiError {
  type: string;
  message: string;
  code?: string | number;
  retryable: boolean;
  timestamp: string;
}

// =============================================================================
// ERROR HANDLING TYPES
// =============================================================================

export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings?: string[];
}

export interface ProcessingError {
  type: string;
  message: string;
  timestamp: string;
  recoveryAction?: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  context?: Record<string, unknown>;
}

export interface ErrorRecovery {
  canRecover: boolean;
  action: 'retry_immediate' | 'retry_with_backoff' | 'fallback_provider' | 'degraded_mode' | 'stop_processing' | 'escalate_to_orchestrator';
  retryCount: number;
  maxRetries: number;
  estimatedRecoveryTime?: number;
}

// =============================================================================
// WORKFLOW TYPES
// =============================================================================

export interface WorkflowResult {
  success: boolean;
  documentId: string;
  processingTime: number;
  phases: string[];
  finalResult?: unknown;
  error?: string;
  metrics?: WorkflowMetrics;
  context: TranslationContext;
}

export interface WorkflowMetrics {
  totalPhases: number;
  completedPhases: number;
  successRate: number;
  cacheHitRate: number;
  averageConfidence: number;
  costEfficiency: number;
}

// =============================================================================
// DATABASE TYPES
// =============================================================================

export interface DocumentRecord {
  id: number;
  filename: string;
  fileHash: string;
  sourceLanguage: LanguageCode;
  targetLanguage: LanguageCode;
  documentType: DocumentType;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  totalSegments: number;
  processedSegments: number;
  cacheHitRate: number;
  processingTimeMs?: number;
  createdAt: Date;
  updatedAt: Date;
  metadata?: Record<string, unknown>;
}

export interface TranslationCacheRecord {
  id: number;
  sourceText: string;
  targetText: string;
  sourceLanguage: LanguageCode;
  targetLanguage: LanguageCode;
  sourceHash: string;
  documentType: DocumentType;
  confidence: number;
  createdBy: 'api' | 'human' | 'corrected';
  usageCount: number;
  qualityScore: number;
  createdAt: Date;
  lastUsed: Date;
}

// =============================================================================
// PERFORMANCE MONITORING TYPES
// =============================================================================

export interface SystemMetrics {
  memoryUsage: number; // 0-1
  cpuUsage: number; // 0-1
  diskUsage: number; // 0-1
  networkLatency: number; // ms
  timestamp: Date;
}

export interface CostMetrics {
  apiCallsToday: number;
  costToday: number;
  projectedMonthlyCost: number;
  budget: {
    monthly: number;
    remaining: number;
    used: number;
  };
}

// =============================================================================
// UTILITY TYPES
// =============================================================================

export type DeepReadonly<T> = {
  readonly [P in keyof T]: T[P] extends object ? DeepReadonly<T[P]> : T[P];
};

export type NonNullable<T> = T extends null | undefined ? never : T;

export type RequiredFields<T, K extends keyof T> = T & Required<Pick<T, K>>;

export type OptionalFields<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

// =============================================================================
// CONFIGURATION TYPES
// =============================================================================

export interface AppConfig {
  database: {
    url: string;
    maxConnections: number;
    connectionTimeout: number;
  };
  apis: {
    googleTranslate: {
      apiKey: string;
      projectId?: string;
      rateLimit: RateLimit;
    };
    deepl: {
      apiKey: string;
      rateLimit: RateLimit;
    };
  };
  performance: {
    maxMemoryUsageMB: number;
    maxProcessingTimeMs: number;
    cacheSize: number;
  };
  security: {
    encryptDocuments: boolean;
    auditLogging: boolean;
    dataRetentionDays: number;
  };
}

// =============================================================================
// EXPORTS
// =============================================================================

// export * from './agents';
// export * from './database';
// export * from './api';

// Re-export common types for convenience
// export type {
//   BaseAgent,
//   AgentInput,
//   AgentResult,
//   TranslationContext,
//   CachedTranslation,
//   TranslationBatch,
//   WorkflowResult
// } as CoreTypes;