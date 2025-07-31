/**
 * Cache Optimization Service
 * 
 * Manages cache performance, cleanup, and optimization strategies
 * for the translation memory system
 */

import { PrismaClient } from '@prisma/client';
import { TranslationMemoryService } from './translation-memory';
import { EmbeddingSearchService } from './embedding-search';

interface OptimizationConfig {
  maxCacheSize: number;
  cleanupIntervalHours: number;
  qualityThreshold: number;
  usageThreshold: number;
  maxAge: number; // in days
}

interface OptimizationResult {
  entriesRemoved: number;
  entriesOptimized: number;
  spaceSaved: number;
  performanceImprovement: number;
}

export class CacheOptimizerService {
  private memoryService: TranslationMemoryService;
  private embeddingService: EmbeddingSearchService;
  private config: OptimizationConfig;
  private lastOptimization: Date;
  private prisma: PrismaClient;

  constructor(
    memoryService: TranslationMemoryService,
    embeddingService: EmbeddingSearchService,
    config: Partial<OptimizationConfig> = {},
    prisma?: PrismaClient
  ) {
    this.memoryService = memoryService;
    this.embeddingService = embeddingService;
    this.prisma = prisma || new PrismaClient();
    this.config = {
      maxCacheSize: 1000000, // 1M entries
      cleanupIntervalHours: 24,
      qualityThreshold: 0.3,
      usageThreshold: 1,
      maxAge: 90, // 90 days
      ...config
    };
    this.lastOptimization = new Date(0);
  }

  /**
   * Run comprehensive cache optimization
   */
  async optimize(): Promise<OptimizationResult> {
    const startTime = Date.now();
    const initialMetrics = await this.getCacheMetrics();

    console.log('🔧 Starting cache optimization...');

    // 1. Remove low-quality entries
    const lowQualityRemoved = await this.removeLowQualityEntries();

    // 2. Remove old unused entries
    const oldEntriesRemoved = await this.removeOldEntries();

    // 3. Deduplicate similar entries
    const duplicatesRemoved = await this.deduplicateEntries();

    // 4. Optimize quality scores
    const entriesOptimized = await this.optimizeQualityScores();

    // 5. Clean up embeddings cache
    await this.embeddingService.clearCache();

    // 6. Update statistics
    await this.updateCacheStatistics();

    const finalMetrics = await this.getCacheMetrics();
    const processingTime = Date.now() - startTime;

    this.lastOptimization = new Date();

    const result: OptimizationResult = {
      entriesRemoved: lowQualityRemoved + oldEntriesRemoved + duplicatesRemoved,
      entriesOptimized,
      spaceSaved: initialMetrics.totalSize - finalMetrics.totalSize,
      performanceImprovement: this.calculatePerformanceImprovement(
        initialMetrics,
        finalMetrics
      )
    };

    console.log(`✅ Cache optimization completed in ${processingTime}ms:`, result);
    
    return result;
  }

  /**
   * Remove low-quality translation entries
   */
  private async removeLowQualityEntries(): Promise<number> {
    const result = await this.prisma.translationCache.deleteMany({
      where: {
        qualityScore: { lt: this.config.qualityThreshold },
        usageCount: { lt: this.config.usageThreshold },
        createdBy: { not: 'human' } // Keep human translations
      }
    });

    console.log(`🗑️ Removed ${result.count} low-quality entries`);
    return result.count;
  }

  /**
   * Remove old, unused entries
   */
  private async removeOldEntries(): Promise<number> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - this.config.maxAge);

    const result = await this.prisma.translationCache.deleteMany({
      where: {
        lastUsed: { lt: cutoffDate },
        usageCount: { lt: 5 },
        createdBy: { not: 'human' }
      }
    });

    console.log(`📅 Removed ${result.count} old entries`);
    return result.count;
  }

  /**
   * Remove duplicate or very similar entries
   */
  private async deduplicateEntries(): Promise<number> {
    // Find potential duplicates (same source/target language pairs)
    const languagePairs = await this.prisma.translationCache.groupBy({
      by: ['sourceLanguage', 'targetLanguage'],
      _count: {
        id: true
      },
      having: {
        id: {
          _count: {
            gt: 1
          }
        }
      }
    });

    let duplicatesRemoved = 0;

    for (const pair of languagePairs) {
      const entries = await this.prisma.translationCache.findMany({
        where: {
          sourceLanguage: pair.sourceLanguage,
          targetLanguage: pair.targetLanguage
        },
        orderBy: [
          { qualityScore: 'desc' },
          { usageCount: 'desc' },
          { lastUsed: 'desc' }
        ]
      });

      // Group by similar source text
      const groups = this.groupSimilarEntries(entries);
      
      for (const group of groups) {
        if (group.length > 1) {
          // Keep the best entry, remove the rest
          const [best, ...duplicates] = group;
          
          for (const duplicate of duplicates) {
            await this.prisma.translationCache.delete({
              where: { id: duplicate.id }
            });
            duplicatesRemoved++;
          }

          // Update the best entry with combined usage count
          const totalUsage = group.reduce((sum, entry) => sum + entry.usageCount, 0);
          await this.prisma.translationCache.update({
            where: { id: best.id },
            data: { usageCount: totalUsage }
          });
        }
      }
    }

    console.log(`🔄 Removed ${duplicatesRemoved} duplicate entries`);
    return duplicatesRemoved;
  }

  /**
   * Group similar entries for deduplication
   */
  private groupSimilarEntries(entries: any[]): any[][] {
    const groups: any[][] = [];
    const processed = new Set<string>();

    for (const entry of entries) {
      if (processed.has(entry.id)) continue;

      const group = [entry];
      processed.add(entry.id);

      // Find similar entries
      for (const other of entries) {
        if (processed.has(other.id)) continue;
        
        const similarity = this.calculateStringSimilarity(
          entry.sourceText,
          other.sourceText
        );
        
        if (similarity > 0.95) { // 95% similarity threshold for duplicates
          group.push(other);
          processed.add(other.id);
        }
      }

      groups.push(group);
    }

    return groups;
  }

  /**
   * Optimize quality scores based on usage patterns
   */
  private async optimizeQualityScores(): Promise<number> {
    // Boost quality scores for frequently used translations
    const frequentEntries = await this.prisma.translationCache.findMany({
      where: {
        usageCount: { gte: 10 }
      }
    });

    let optimized = 0;

    for (const entry of frequentEntries) {
      const boost = Math.min(0.2, entry.usageCount * 0.01);
      const newScore = Math.min(1.0, entry.qualityScore + boost);
      
      if (newScore > entry.qualityScore) {
        await this.prisma.translationCache.update({
          where: { id: entry.id },
          data: { qualityScore: newScore }
        });
        optimized++;
      }
    }

    // Decrease quality scores for entries with low usage
    const lowUsageEntries = await this.prisma.translationCache.findMany({
      where: {
        usageCount: { lt: 2 },
        qualityScore: { gt: 0.5 },
        createdBy: 'api'
      }
    });

    for (const entry of lowUsageEntries) {
      const newScore = Math.max(0.3, entry.qualityScore - 0.1);
      await this.prisma.translationCache.update({
        where: { id: entry.id },
        data: { qualityScore: newScore }
      });
      optimized++;
    }

    console.log(`📈 Optimized quality scores for ${optimized} entries`);
    return optimized;
  }

  /**
   * Update cache statistics in database
   */
  private async updateCacheStatistics(): Promise<void> {
    const stats = await this.prisma.translationCache.aggregate({
      _count: { id: true },
      _avg: { qualityScore: true, usageCount: true },
      _sum: { usageCount: true }
    });

    // Store statistics for monitoring
    await this.prisma.performanceMetric.create({
      data: {
        metricType: 'cache_size',
        metricValue: stats._count.id || 0,
        metricUnit: 'entries',
        contextId: 'cache_optimizer'
      }
    });

    await this.prisma.performanceMetric.create({
      data: {
        metricType: 'avg_quality_score',
        metricValue: stats._avg.qualityScore || 0,
        metricUnit: 'score',
        contextId: 'cache_optimizer'
      }
    });
  }

  /**
   * Get current cache metrics
   */
  private async getCacheMetrics(): Promise<{
    totalSize: number;
    avgQuality: number;
    avgUsage: number;
  }> {
    const stats = await this.prisma.translationCache.aggregate({
      _count: { id: true },
      _avg: { qualityScore: true, usageCount: true }
    });

    return {
      totalSize: stats._count.id || 0,
      avgQuality: stats._avg.qualityScore || 0,
      avgUsage: stats._avg.usageCount || 0
    };
  }

  /**
   * Calculate performance improvement
   */
  private calculatePerformanceImprovement(
    before: { totalSize: number; avgQuality: number },
    after: { totalSize: number; avgQuality: number }
  ): number {
    const sizeReduction = (before.totalSize - after.totalSize) / before.totalSize;
    const qualityImprovement = (after.avgQuality - before.avgQuality) / before.avgQuality;
    
    return (sizeReduction + qualityImprovement) * 100;
  }

  /**
   * Calculate string similarity using Levenshtein distance
   */
  private calculateStringSimilarity(str1: string, str2: string): number {
    const longer = str1.length > str2.length ? str1 : str2;
    const shorter = str1.length > str2.length ? str2 : str1;
    
    if (longer.length === 0) return 1.0;
    
    const editDistance = this.levenshteinDistance(longer, shorter);
    return (longer.length - editDistance) / longer.length;
  }

  /**
   * Levenshtein distance implementation
   */
  private levenshteinDistance(str1: string, str2: string): number {
    const matrix: number[][] = [];

    for (let i = 0; i <= str2.length; i++) {
      matrix[i] = [i];
    }

    for (let j = 0; j <= str1.length; j++) {
      matrix[0]![j] = j;
    }

    for (let i = 1; i <= str2.length; i++) {
      for (let j = 1; j <= str1.length; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i]![j] = matrix[i - 1]![j - 1]!;
        } else {
          matrix[i]![j] = Math.min(
            matrix[i - 1]![j - 1]! + 1, // substitution
            matrix[i]![j - 1]! + 1,     // insertion
            matrix[i - 1]![j]! + 1      // deletion
          );
        }
      }
    }

    return matrix[str2.length]![str1.length]!;
  }

  /**
   * Schedule automatic optimization
   */
  scheduleOptimization(): void {
    const intervalMs = this.config.cleanupIntervalHours * 60 * 60 * 1000;
    
    setInterval(async () => {
      try {
        await this.optimize();
      } catch (error) {
        console.error('Scheduled optimization failed:', error);
      }
    }, intervalMs);
  }

  /**
   * Check if optimization is needed
   */
  async isOptimizationNeeded(): Promise<boolean> {
    const hoursSinceLastOptimization = 
      (Date.now() - this.lastOptimization.getTime()) / (1000 * 60 * 60);
    
    if (hoursSinceLastOptimization >= this.config.cleanupIntervalHours) {
      return true;
    }

    // Check cache size
    const metrics = await this.getCacheMetrics();
    if (metrics.totalSize >= this.config.maxCacheSize) {
      return true;
    }

    // Check average quality
    if (metrics.avgQuality < 0.6) {
      return true;
    }

    return false;
  }
}