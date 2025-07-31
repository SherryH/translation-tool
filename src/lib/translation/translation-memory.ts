/**
 * Translation Memory Service
 * 
 * Implements a three-tier caching system:
 * 1. Exact match cache - 100% matches
 * 2. Fuzzy match cache - Similar translations (>85% similarity)
 * 3. Terminology cache - Common terms and phrases
 */

import { PrismaClient } from '@prisma/client';
import { createHash } from 'crypto';
import { 
  CachedTranslation, 
  FuzzyMatch, 
  MemoryResult,
  TranslationSegment,
  LanguageCode,
  CacheMetrics
} from '../../types';

export class TranslationMemoryService {
  private readonly FUZZY_THRESHOLD = 0.85; // 85% similarity threshold
  private readonly CACHE_TTL = 30 * 24 * 60 * 60 * 1000; // 30 days
  private cacheMetrics: CacheMetrics;
  private prisma: PrismaClient;

  constructor(prisma?: PrismaClient) {
    this.prisma = prisma || new PrismaClient();
    this.cacheMetrics = {
      exactHits: 0,
      fuzzyHits: 0,
      terminologyHits: 0,
      misses: 0,
      totalRequests: 0
    };
  }

  /**
   * Look up translation in memory
   * Checks all three tiers: exact -> fuzzy -> terminology
   */
  async lookup(
    segment: TranslationSegment,
    sourceLang: LanguageCode,
    targetLang: LanguageCode,
    documentType?: string
  ): Promise<MemoryResult> {
    this.cacheMetrics.totalRequests++;

    // Tier 1: Exact match
    const exactMatch = await this.findExactMatch(
      segment.text,
      sourceLang,
      targetLang,
      documentType
    );
    
    if (exactMatch) {
      this.cacheMetrics.exactHits++;
      return {
        translation: exactMatch,
        source: 'exact_cache',
        confidence: 1.0,
        similarityScore: 1.0
      };
    }

    // Tier 2: Fuzzy match
    const fuzzyMatch = await this.findFuzzyMatch(
      segment.text,
      sourceLang,
      targetLang,
      documentType
    );
    
    if (fuzzyMatch && fuzzyMatch.similarityScore >= this.FUZZY_THRESHOLD) {
      this.cacheMetrics.fuzzyHits++;
      return {
        translation: fuzzyMatch,
        source: 'fuzzy_cache',
        confidence: fuzzyMatch.similarityScore,
        similarityScore: fuzzyMatch.similarityScore
      };
    }

    // Tier 3: Terminology match
    const termMatch = await this.findTerminologyMatch(
      segment.text,
      sourceLang,
      targetLang,
      documentType
    );
    
    if (termMatch) {
      this.cacheMetrics.terminologyHits++;
      return {
        translation: termMatch,
        source: 'terminology',
        confidence: 0.7,
        similarityScore: 0.7
      };
    }

    // No match found
    this.cacheMetrics.misses++;
    return {
      translation: null,
      source: 'none',
      confidence: 0,
      similarityScore: 0
    };
  }

  /**
   * Store new translation in memory
   */
  async store(
    sourceText: string,
    targetText: string,
    sourceLang: LanguageCode,
    targetLang: LanguageCode,
    documentType: string,
    confidence: number,
    createdBy: 'human' | 'api' | 'corrected' = 'api'
  ): Promise<CachedTranslation> {
    const sourceHash = this.generateHash(sourceText, sourceLang, targetLang);
    
    // Check if already exists
    const existing = await this.prisma.translationCache.findFirst({
      where: { 
        sourceHash,
        sourceLanguage: sourceLang,
        targetLanguage: targetLang
      }
    });

    if (existing) {
      // Update usage count and last used
      const updated = await this.prisma.translationCache.update({
        where: { id: existing.id },
        data: {
          usageCount: { increment: 1 },
          lastUsed: new Date(),
          // Update quality score if this is a correction
          qualityScore: createdBy === 'corrected' ? 1.0 : existing.qualityScore
        }
      });
      
      // Type assertion to match our interface
      return updated as CachedTranslation;
    }

    // Create new entry
    const created = await this.prisma.translationCache.create({
      data: {
        sourceHash,
        sourceText,
        targetText,
        sourceLanguage: sourceLang,
        targetLanguage: targetLang,
        documentType,
        confidence,
        qualityScore: createdBy === 'human' ? 1.0 : confidence,
        createdBy,
        usageCount: 1,
        lastUsed: new Date()
      }
    });
    
    // Type assertion to match our interface
    return created as CachedTranslation;
  }

  /**
   * Find exact match in cache
   */
  private async findExactMatch(
    text: string,
    sourceLang: LanguageCode,
    targetLang: LanguageCode,
    documentType?: string
  ): Promise<CachedTranslation | null> {
    const sourceHash = this.generateHash(text, sourceLang, targetLang);
    
    const match = await this.prisma.translationCache.findFirst({
      where: {
        sourceHash: sourceHash,
        sourceLanguage: sourceLang,
        targetLanguage: targetLang,
        ...(documentType && { documentType })
      }
    });

    if (match) {
      // Update usage statistics
      await this.prisma.translationCache.update({
        where: { id: match.id },
        data: {
          usageCount: { increment: 1 },
          lastUsed: new Date()
        }
      });
      
      // Type assertion to match our interface
      return match as CachedTranslation;
    }

    return null;
  }

  /**
   * Find fuzzy match using similarity search
   * Uses Levenshtein distance for now, can be enhanced with embeddings
   */
  private async findFuzzyMatch(
    text: string,
    sourceLang: LanguageCode,
    targetLang: LanguageCode,
    documentType?: string
  ): Promise<FuzzyMatch | null> {
    // Get potential matches from same language pair
    const candidates = await this.prisma.translationCache.findMany({
      where: {
        sourceLanguage: sourceLang,
        targetLanguage: targetLang,
        ...(documentType && { documentType }),
        // Only consider high-quality translations
        qualityScore: { gte: 0.8 }
      },
      orderBy: {
        lastUsed: 'desc'
      },
      take: 100 // Limit to recent translations for performance
    });

    if (candidates.length === 0) return null;

    // Calculate similarity scores
    let bestMatch: FuzzyMatch | null = null;
    let highestScore = 0;

    for (const candidate of candidates) {
      const similarity = this.calculateSimilarity(text, candidate.sourceText);
      
      if (similarity > highestScore && similarity >= this.FUZZY_THRESHOLD) {
        highestScore = similarity;
        bestMatch = {
          ...candidate,
          similarityScore: similarity,
          matchType: 'fuzzy'
        } as FuzzyMatch;
      }
    }

    if (bestMatch) {
      // Update usage for fuzzy match
      await this.prisma.translationCache.update({
        where: { id: bestMatch.id },
        data: {
          usageCount: { increment: 1 },
          lastUsed: new Date()
        }
      });
    }

    return bestMatch;
  }

  /**
   * Find terminology matches for specialized terms
   */
  private async findTerminologyMatch(
    text: string,
    sourceLang: LanguageCode,
    targetLang: LanguageCode,
    documentType?: string
  ): Promise<CachedTranslation | null> {
    // Look for terminology entries (usually shorter, high-confidence translations)
    const whereClause: any = {
      sourceLanguage: sourceLang,
      targetLanguage: targetLang,
      ...(documentType && { documentType }),
      qualityScore: { gte: 0.9 }
    };

    const terms = await this.prisma.translationCache.findMany({
      where: whereClause,
      orderBy: {
        qualityScore: 'desc'
      },
      take: 50 // Get more candidates since we need to check containment
    });

    // Find best terminology match - check if search text contains any stored terms
    for (const term of terms) {
      if (text.toLowerCase().includes(term.sourceText.toLowerCase())) {
        return term as CachedTranslation;
      }
    }

    return null;
  }

  /**
   * Calculate similarity between two strings
   * Simple implementation using Levenshtein distance
   * Can be enhanced with embeddings for semantic similarity
   */
  private calculateSimilarity(str1: string, str2: string): number {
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
   * Generate hash for exact matching
   */
  private generateHash(
    text: string,
    sourceLang: string,
    targetLang: string
  ): string {
    const normalized = text.trim().toLowerCase();
    const input = `${sourceLang}:${targetLang}:${normalized}`;
    return createHash('sha256').update(input).digest('hex');
  }

  /**
   * Get cache performance metrics
   */
  getMetrics(): CacheMetrics & { hitRate: number } {
    const hitRate = this.cacheMetrics.totalRequests > 0
      ? (this.cacheMetrics.exactHits + this.cacheMetrics.fuzzyHits + this.cacheMetrics.terminologyHits) / this.cacheMetrics.totalRequests
      : 0;

    return {
      ...this.cacheMetrics,
      hitRate
    };
  }

  /**
   * Clean up old cache entries
   */
  async cleanup(): Promise<number> {
    const cutoffDate = new Date(Date.now() - this.CACHE_TTL);
    
    const result = await this.prisma.translationCache.deleteMany({
      where: {
        lastUsed: { lt: cutoffDate },
        usageCount: { lt: 5 }, // Keep frequently used translations
        createdBy: { not: 'human' } // Keep human translations
      }
    });

    return result.count;
  }

  /**
   * Optimize cache by removing low-quality entries
   */
  async optimize(): Promise<void> {
    // Remove low-quality, rarely used translations
    await this.prisma.translationCache.deleteMany({
      where: {
        qualityScore: { lt: 0.5 },
        usageCount: { lt: 2 },
        createdBy: 'api'
      }
    });

    // Update quality scores based on usage patterns
    const frequentlyUsed = await this.prisma.translationCache.findMany({
      where: {
        usageCount: { gte: 10 }
      }
    });

    for (const translation of frequentlyUsed) {
      // Boost quality score for frequently used translations
      const newScore = Math.min(1.0, translation.qualityScore + 0.1);
      await this.prisma.translationCache.update({
        where: { id: translation.id },
        data: { qualityScore: newScore }
      });
    }
  }
}