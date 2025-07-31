/**
 * Application Configuration
 * 
 * Centralized configuration management with type safety and validation
 * Follows TypeScript strict mode requirements from CLAUDE.md
 */

import { AppConfig } from '@/types';

/**
 * Load and validate environment variables
 * Throws error if required variables are missing
 */
function loadEnvironmentConfig(): AppConfig {
  // Helper to get required environment variable
  const getRequiredEnv = (key: string): string => {
    const value = process.env[key];
    if (!value) {
      throw new Error(`Required environment variable ${key} is not set`);
    }
    return value;
  };

  // Helper to get optional environment variable with default
  const getOptionalEnv = (key: string, defaultValue: string): string => {
    return process.env[key] ?? defaultValue;
  };

  // Helper to get numeric environment variable
  const getNumericEnv = (key: string, defaultValue: number): number => {
    const value = process.env[key];
    if (!value) return defaultValue;
    const parsed = parseInt(value, 10);
    if (isNaN(parsed)) {
      throw new Error(`Environment variable ${key} must be a valid number`);
    }
    return parsed;
  };

  // Helper to get boolean environment variable
  const getBooleanEnv = (key: string, defaultValue: boolean): boolean => {
    const value = process.env[key];
    if (!value) return defaultValue;
    return value.toLowerCase() === 'true';
  };

  return {
    database: {
      url: getRequiredEnv('DATABASE_URL'),
      maxConnections: getNumericEnv('DB_MAX_CONNECTIONS', 10),
      connectionTimeout: getNumericEnv('DB_CONNECTION_TIMEOUT', 30000),
    },
    apis: {
      googleTranslate: {
        apiKey: getRequiredEnv('GOOGLE_TRANSLATE_API_KEY'),
        projectId: getOptionalEnv('GOOGLE_CLOUD_PROJECT_ID', ''),
        rateLimit: {
          requestsPerSecond: getNumericEnv('GOOGLE_REQUESTS_PER_SECOND', 100),
          charactersPerSecond: getNumericEnv('GOOGLE_CHARACTERS_PER_SECOND', 10000),
        },
      },
      deepl: {
        apiKey: getRequiredEnv('DEEPL_API_KEY'),
        rateLimit: {
          requestsPerSecond: getNumericEnv('DEEPL_REQUESTS_PER_SECOND', 10),
          charactersPerSecond: getNumericEnv('DEEPL_CHARACTERS_PER_SECOND', 2000),
        },
      },
    },
    performance: {
      maxMemoryUsageMB: getNumericEnv('MAX_MEMORY_USAGE_MB', 512),
      maxProcessingTimeMs: getNumericEnv('MAX_PROCESSING_TIME_MS', 300000),
      cacheSize: getNumericEnv('CACHE_SIZE_LIMIT', 1000000),
    },
    security: {
      encryptDocuments: getBooleanEnv('DOCUMENT_ENCRYPTION_ENABLED', false),
      auditLogging: getBooleanEnv('AUDIT_LOGGING_ENABLED', true),
      dataRetentionDays: getNumericEnv('DATA_RETENTION_DAYS', 30),
    },
  };
}

/**
 * Validate configuration for runtime correctness
 */
function validateConfiguration(config: AppConfig): void {
  const errors: string[] = [];

  // Validate database configuration
  if (!config.database.url.startsWith('file:') && !config.database.url.startsWith('postgresql:')) {
    errors.push('DATABASE_URL must be a valid SQLite (file:) or PostgreSQL (postgresql:) URL');
  }

  if (config.database.maxConnections < 1 || config.database.maxConnections > 100) {
    errors.push('Database max connections must be between 1 and 100');
  }

  // Validate API keys (basic format check)
  if (config.apis.googleTranslate.apiKey === 'placeholder_key_replace_with_actual') {
    errors.push('GOOGLE_TRANSLATE_API_KEY must be set to a valid API key');
  }

  if (config.apis.deepl.apiKey === 'placeholder_key_replace_with_actual') {
    errors.push('DEEPL_API_KEY must be set to a valid API key');
  }

  // Validate rate limits
  if (config.apis.googleTranslate.rateLimit.requestsPerSecond <= 0) {
    errors.push('Google Translate requests per second must be positive');
  }

  if (config.apis.deepl.rateLimit.requestsPerSecond <= 0) {
    errors.push('DeepL requests per second must be positive');
  }

  // Validate performance limits
  if (config.performance.maxMemoryUsageMB < 256 || config.performance.maxMemoryUsageMB > 2048) {
    errors.push('Max memory usage must be between 256MB and 2048MB');
  }

  if (config.performance.maxProcessingTimeMs < 60000 || config.performance.maxProcessingTimeMs > 900000) {
    errors.push('Max processing time must be between 1 minute and 15 minutes');
  }

  // Validate security settings
  if (config.security.dataRetentionDays < 1 || config.security.dataRetentionDays > 365) {
    errors.push('Data retention days must be between 1 and 365');
  }

  if (errors.length > 0) {
    throw new Error(`Configuration validation failed:\n${errors.join('\n')}`);
  }
}

/**
 * Get application configuration
 * Loads, validates, and returns the configuration
 */
export function getAppConfig(): AppConfig {
  try {
    const config = loadEnvironmentConfig();
    
    // Skip validation in development if using placeholder keys
    if (process.env.NODE_ENV !== 'development') {
      validateConfiguration(config);
    }
    
    return config;
  } catch (error) {
    console.error('Failed to load application configuration:', error);
    throw error;
  }
}

/**
 * Development-specific configuration overrides
 */
export function getDevConfig(): Partial<AppConfig> {
  if (process.env.NODE_ENV !== 'development') {
    return {};
  }

  return {
    security: {
      encryptDocuments: false, // Disable encryption in development
      auditLogging: true,      // Keep audit logging for debugging
      dataRetentionDays: 7,    // Shorter retention for development
    },
    performance: {
      maxMemoryUsageMB: 256,   // Lower memory limit for development
      maxProcessingTimeMs: 120000, // 2 minutes for development testing
      cacheSize: 100000,       // Smaller cache for development
    },
  };
}

/**
 * Test configuration for unit tests
 */
export function getTestConfig(): AppConfig {
  return {
    database: {
      url: 'file::memory:',
      maxConnections: 1,
      connectionTimeout: 5000,
    },
    apis: {
      googleTranslate: {
        apiKey: 'test_google_key',
        projectId: 'test_project',
        rateLimit: {
          requestsPerSecond: 1000, // High rate limit for tests
          charactersPerSecond: 100000,
        },
      },
      deepl: {
        apiKey: 'test_deepl_key',
        rateLimit: {
          requestsPerSecond: 1000,
          charactersPerSecond: 100000,
        },
      },
    },
    performance: {
      maxMemoryUsageMB: 128,
      maxProcessingTimeMs: 30000, // 30 seconds for tests
      cacheSize: 1000,
    },
    security: {
      encryptDocuments: false,
      auditLogging: false, // Disable audit logging in tests
      dataRetentionDays: 1,
    },
  };
}

/**
 * Application constants
 */
export const APP_CONSTANTS = {
  // Supported languages
  SUPPORTED_LANGUAGES: ['en', 'zh-TW', 'ar', 'tr'] as const,
  
  // Document types
  DOCUMENT_TYPES: ['news', 'activity_record', 'general'] as const,
  
  // Processing phases
  PROCESSING_PHASES: [
    'initialization',
    'extraction', 
    'segmentation',
    'translation',
    'qa',
    'assembly'
  ] as const,
  
  // Agent names
  AGENT_NAMES: [
    'pdf_processor',
    'translation_memory',
    'translation_coordinator',
    'quality_assurance',
    'document_assembler'
  ] as const,
  
  // File constraints
  MAX_FILE_SIZE_BYTES: 50 * 1024 * 1024, // 50MB
  MAX_PAGES_PER_DOCUMENT: 50,
  SUPPORTED_FILE_TYPES: ['.pdf'] as const,
  
  // Performance targets (from CLAUDE.md success criteria)
  PERFORMANCE_TARGETS: {
    PROCESSING_TIME_MS: 5 * 60 * 1000, // 5 minutes
    MEMORY_USAGE_MB: 512,
    COST_MONTHLY_USD: 10.0,
    CACHE_HIT_RATE: 0.6, // 60%
    SUCCESS_RATE: 0.99,   // 99%
  },
  
  // Quality thresholds
  QUALITY_THRESHOLDS: {
    MEMORY_THRESHOLD: 0.85,
    CONFIDENCE_THRESHOLD: 0.8,
    CONSISTENCY_THRESHOLD: 0.9,
    ACCURACY_THRESHOLD: 0.95,
  },
  
  // Error recovery settings
  ERROR_RECOVERY: {
    MAX_RETRIES: 3,
    BASE_DELAY_MS: 1000,
    MAX_DELAY_MS: 10000,
    BACKOFF_MULTIPLIER: 2,
  },
} as const;

/**
 * Runtime environment information
 */
export const RUNTIME_INFO = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  IS_DEVELOPMENT: process.env.NODE_ENV === 'development',
  IS_PRODUCTION: process.env.NODE_ENV === 'production',
  IS_TEST: process.env.NODE_ENV === 'test',
  DEBUG_AGENTS: process.env.DEBUG_AGENTS === 'true',
} as const;

// Export the main configuration
export const config = getAppConfig();
export default config;