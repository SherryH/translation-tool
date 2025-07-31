/**
 * Database Connection and Utilities
 * 
 * Centralized database management with connection pooling,
 * error handling, and performance monitoring
 */

import { PrismaClient } from '@prisma/client';
import { config } from '@/config';

/**
 * Global Prisma client instance with connection pooling
 * Uses singleton pattern to prevent multiple connections in development
 */
declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

/**
 * Create Prisma client with optimized configuration
 */
function createPrismaClient(): PrismaClient {
  return new PrismaClient({
    datasources: {
      db: {
        url: config.database.url,
      },
    },
    log: [
      {
        emit: 'event',
        level: 'query',
      },
      {
        emit: 'event',  
        level: 'error',
      },
      {
        emit: 'event',
        level: 'info',
      },
      {
        emit: 'event',
        level: 'warn',
      },
    ],
    errorFormat: 'pretty',
  });
}

/**
 * Global Prisma client instance
 */
export const prisma = globalThis.__prisma ?? createPrismaClient();

// In development, store client globally to prevent hot reload issues
if (process.env.NODE_ENV === 'development') {
  globalThis.__prisma = prisma;
}

/**
 * Database connection health check
 */
export async function checkDatabaseHealth(): Promise<{
  healthy: boolean;
  latencyMs: number;
  error?: string;
}> {
  const startTime = Date.now();
  
  try {
    // Simple query to check connection
    await prisma.$queryRaw`SELECT 1`;
    
    return {
      healthy: true,
      latencyMs: Date.now() - startTime,
    };
  } catch (error) {
    return {
      healthy: false,
      latencyMs: Date.now() - startTime,
      error: error instanceof Error ? error.message : 'Unknown database error',
    };
  }
}

/**
 * Initialize database with required tables and indexes
 * Runs migrations and seeds initial data if needed
 */
export async function initializeDatabase(): Promise<void> {
  try {
    console.log('🔄 Initializing database...');
    
    // Check if database is accessible
    const health = await checkDatabaseHealth();
    if (!health.healthy) {
      throw new Error(`Database health check failed: ${health.error}`);
    }
    
    // Initialize system configuration if not exists
    await initializeSystemConfig();
    
    console.log('✅ Database initialized successfully');
  } catch (error) {
    console.error('❌ Database initialization failed:', error);
    throw error;
  }
}

/**
 * Initialize system configuration with default values
 */
async function initializeSystemConfig(): Promise<void> {
  const defaultConfigs = [
    {
      configKey: 'cache_hit_rate_target',
      configValue: '0.6',
      description: 'Target cache hit rate for translation memory',
    },
    {
      configKey: 'max_processing_time_ms',
      configValue: config.performance.maxProcessingTimeMs.toString(),
      description: 'Maximum processing time per document in milliseconds',
    },
    {
      configKey: 'monthly_budget_usd',
      configValue: '10.0',
      description: 'Monthly budget limit in USD',
    },
    {
      configKey: 'cost_alert_threshold',
      configValue: '0.8',
      description: 'Alert threshold as percentage of monthly budget',
    },
    {
      configKey: 'data_retention_days',
      configValue: config.security.dataRetentionDays.toString(),
      description: 'Number of days to retain processed documents',
    },
  ];

  for (const configItem of defaultConfigs) {
    try {
      await prisma.systemConfig.upsert({
        where: { configKey: configItem.configKey },
        update: {}, // Don't update existing values
        create: configItem,
      });
    } catch (error) {
      console.warn(`Failed to initialize config ${configItem.configKey}:`, error);
    }
  }
}

/**
 * Database transaction wrapper with retry logic
 */
export async function withTransaction<T>(
  operation: (tx: Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>) => Promise<T>,
  options: {
    maxRetries?: number;
    timeoutMs?: number;
  } = {}
): Promise<T> {
  const { maxRetries = 3, timeoutMs = 30000 } = options;
  let lastError: Error = new Error('No attempts made');

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          return await operation(tx);
        },
        {
          maxWait: 5000, // 5 seconds
          timeout: timeoutMs,
        }
      );
    } catch (error) {
      lastError = error instanceof Error ? error : new Error('Unknown transaction error');
      
      if (attempt === maxRetries) {
        break;
      }
      
      // Wait before retry with exponential backoff
      const delayMs = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }

  throw new Error(`Transaction failed after ${maxRetries} attempts: ${lastError.message}`);
}

/**
 * Performance monitoring utilities
 */
export class DatabaseMetrics {
  private static queryTimes: number[] = [];
  private static readonly MAX_QUERY_HISTORY = 100;

  static recordQueryTime(timeMs: number): void {
    this.queryTimes.push(timeMs);
    if (this.queryTimes.length > this.MAX_QUERY_HISTORY) {
      this.queryTimes.shift();
    }
  }

  static getAverageQueryTime(): number {
    if (this.queryTimes.length === 0) return 0;
    return this.queryTimes.reduce((sum, time) => sum + time, 0) / this.queryTimes.length;
  }

  static getQueryTimePercentile(percentile: number): number {
    if (this.queryTimes.length === 0) return 0;
    const sorted = [...this.queryTimes].sort((a, b) => a - b);
    const index = Math.ceil((percentile / 100) * sorted.length) - 1;
    return sorted[Math.max(0, index)] ?? 0;
  }

  static async recordPerformanceMetric(
    metricType: string,
    value: number,
    unit: string,
    contextId?: string
  ): Promise<void> {
    try {
      await prisma.performanceMetric.create({
        data: {
          metricType,
          metricValue: value,
          metricUnit: unit,
          contextId: contextId ?? null,
        },
      });
    } catch (error) {
      console.warn('Failed to record performance metric:', error);
    }
  }
}

/**
 * Database cleanup utilities
 */
export class DatabaseCleanup {
  /**
   * Clean up old audit logs based on retention policy
   */
  static async cleanupAuditLogs(retentionDays: number = 90): Promise<number> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - retentionDays);

    const result = await prisma.auditLog.deleteMany({
      where: {
        timestamp: {
          lt: cutoffDate,
        },
      },
    });

    return result.count;
  }

  /**
   * Clean up old performance metrics
   */
  static async cleanupPerformanceMetrics(retentionDays: number = 30): Promise<number> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - retentionDays);

    const result = await prisma.performanceMetric.deleteMany({
      where: {
        timestamp: {
          lt: cutoffDate,
        },
      },
    });

    return result.count;
  }

  /**
   * Clean up expired sessions
   */
  static async cleanupExpiredSessions(): Promise<number> {
    const result = await prisma.session.deleteMany({
      where: {
        expiresAt: {
          lt: new Date(),
        },
      },
    });

    return result.count;
  }

  /**
   * Optimize database by running VACUUM and ANALYZE
   */
  static async optimizeDatabase(): Promise<void> {
    try {
      // SQLite-specific optimization
      await prisma.$executeRaw`VACUUM`;
      await prisma.$executeRaw`ANALYZE`;
      console.log('✅ Database optimization completed');
    } catch (error) {
      console.warn('Database optimization failed:', error);
    }
  }
}

/**
 * Gracefully disconnect from database
 */
export async function disconnectDatabase(): Promise<void> {
  try {
    await prisma.$disconnect();
    console.log('✅ Database disconnected successfully');
  } catch (error) {
    console.error('❌ Database disconnection failed:', error);
    throw error;
  }
}

// Set up query performance monitoring
// Note: Prisma v5+ doesn't support $on method, would need to use middleware for monitoring
// prisma.$on('query', (e) => {
//   DatabaseMetrics.recordQueryTime(e.duration);
//   
//   // Log slow queries in development
//   if (process.env.NODE_ENV === 'development' && e.duration > 1000) {
//     console.warn(`🐌 Slow query detected (${e.duration}ms):`, e.query);
//   }
// });

// // Set up error logging
// prisma.$on('error', (e) => {
//   console.error('🚨 Database error:', e);
// });

// // Set up info and warn logging
// prisma.$on('info', (e) => {
//   if (process.env.NODE_ENV === 'development') {
//     console.info('ℹ️ Database info:', e.message);
//   }
// });

// prisma.$on('warn', (e) => {
//   console.warn('⚠️ Database warning:', e.message);
// });

export default prisma;