/**
 * Embedding-based Similarity Search
 * 
 * Provides semantic similarity search using text embeddings
 * for more accurate fuzzy matching than simple string distance
 */

import { createHash } from 'crypto';
import { PrismaClient, FuzzyTranslation } from '@prisma/client';

interface EmbeddingVector {
  text: string;
  embedding: number[];
  hash: string;
}

interface SimilarityResult {
  text: string;
  similarity: number;
  hash: string;
}

export class EmbeddingSearchService {
  private embeddingCache: Map<string, number[]> = new Map();
  private readonly EMBEDDING_DIMENSION = 384; // Common embedding size
  private readonly SIMILARITY_THRESHOLD = 0.75;
  private prisma: PrismaClient;

  constructor(prisma?: PrismaClient) {
    this.prisma = prisma || new PrismaClient();
  }

  /**
   * Generate text embedding
   * In production, this would call an embedding API (OpenAI, Google, etc.)
   * For now, we'll use a simple TF-IDF-like approach
   */
  async generateEmbedding(text: string): Promise<number[]> {
    const hash = this.textHash(text);
    
    // Check cache first
    if (this.embeddingCache.has(hash)) {
      return this.embeddingCache.get(hash)!;
    }

    // Simple bag-of-words embedding (placeholder for real embedding service)
    const embedding = this.createSimpleEmbedding(text);
    
    // Cache the result
    this.embeddingCache.set(hash, embedding);
    
    return embedding;
  }

  /**
   * Find similar texts using cosine similarity
   */
  async findSimilar(
    queryText: string,
    candidates: string[],
    threshold = this.SIMILARITY_THRESHOLD
  ): Promise<SimilarityResult[]> {
    const queryEmbedding = await this.generateEmbedding(queryText);
    const results: SimilarityResult[] = [];

    for (const candidate of candidates) {
      const candidateEmbedding = await this.generateEmbedding(candidate);
      const similarity = this.cosineSimilarity(queryEmbedding, candidateEmbedding);
      
      if (similarity >= threshold) {
        results.push({
          text: candidate,
          similarity,
          hash: this.textHash(candidate)
        });
      }
    }

    // Sort by similarity score (highest first)
    return results.sort((a, b) => b.similarity - a.similarity);
  }

  /**
   * Calculate cosine similarity between two vectors
   */
  private cosineSimilarity(vec1: number[], vec2: number[]): number {
    if (vec1.length !== vec2.length) {
      throw new Error('Vectors must have the same dimension');
    }

    let dotProduct = 0;
    let norm1 = 0;
    let norm2 = 0;

    for (let i = 0; i < vec1.length; i++) {
      dotProduct += vec1[i]! * vec2[i]!;
      norm1 += vec1[i]! * vec1[i]!;
      norm2 += vec2[i]! * vec2[i]!;
    }

    const magnitude = Math.sqrt(norm1) * Math.sqrt(norm2);
    return magnitude === 0 ? 0 : dotProduct / magnitude;
  }

  /**
   * Create simple embedding using TF-IDF approach
   * This is a placeholder - in production, use proper embedding models
   */
  private createSimpleEmbedding(text: string): number[] {
    const words = this.preprocessText(text);
    const embedding = new Array(this.EMBEDDING_DIMENSION).fill(0);
    
    // Simple hash-based feature mapping
    for (const word of words) {
      const hash = this.wordHash(word);
      const index = Math.abs(hash) % this.EMBEDDING_DIMENSION;
      embedding[index] += 1 / words.length; // Normalized frequency
    }

    // Add character n-gram features for better similarity
    const ngrams = this.extractNgrams(text, 3);
    for (const ngram of ngrams) {
      const hash = this.wordHash(ngram);
      const index = Math.abs(hash) % this.EMBEDDING_DIMENSION;
      embedding[index] += 0.5 / ngrams.length;
    }

    return this.normalizeVector(embedding);
  }

  /**
   * Preprocess text for embedding generation
   */
  private preprocessText(text: string): string[] {
    return text
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter(word => word.length > 1);
  }

  /**
   * Extract character n-grams from text
   */
  private extractNgrams(text: string, n: number): string[] {
    const ngrams: string[] = [];
    const cleanText = text.toLowerCase().replace(/\s+/g, '');
    
    for (let i = 0; i <= cleanText.length - n; i++) {
      ngrams.push(cleanText.substring(i, i + n));
    }
    
    return ngrams;
  }

  /**
   * Normalize vector to unit length
   */
  private normalizeVector(vector: number[]): number[] {
    const magnitude = Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0));
    return magnitude === 0 ? vector : vector.map(val => val / magnitude);
  }

  /**
   * Generate hash for text
   */
  private textHash(text: string): string {
    return createHash('md5').update(text.toLowerCase().trim()).digest('hex');
  }

  /**
   * Generate numeric hash for words
   */
  private wordHash(word: string): number {
    let hash = 0;
    for (let i = 0; i < word.length; i++) {
      const char = word.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return hash;
  }

  /**
   * Batch process embeddings for efficiency
   */
  async batchGenerateEmbeddings(texts: string[]): Promise<Map<string, number[]>> {
    const results = new Map<string, number[]>();
    
    for (const text of texts) {
      const embedding = await this.generateEmbedding(text);
      results.set(this.textHash(text), embedding);
    }
    
    return results;
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): { size: number; hitRate: number } {
    return {
      size: this.embeddingCache.size,
      hitRate: 0 // TODO: Implement hit rate tracking
    };
  }

  /**
   * Clear embedding cache
   */
  clearCache(): void {
    this.embeddingCache.clear();
  }

  /**
   * Save embeddings to database for persistence
   * Stores embeddings in FuzzyTranslation table
   */
  async saveEmbeddings(
    embeddings: Map<string, number[]>,
    texts: Map<string, string>,
    sourceLanguage: string,
    targetLanguage: string
  ): Promise<void> {
    const operations = [];
    
    for (const [hash, embedding] of embeddings) {
      const sourceText = texts.get(hash);
      if (!sourceText) continue;
      
      // Serialize embedding to buffer
      const embeddingBuffer = Buffer.from(
        new Float32Array(embedding).buffer
      );
      
      operations.push(
        this.prisma.fuzzyTranslation.upsert({
          where: {
            id: -1 // Force create since we don't have a unique constraint on embedding
          },
          create: {
            sourceText,
            targetText: '', // Will be filled when translation is done
            sourceLanguage,
            targetLanguage,
            embedding: embeddingBuffer,
            similarityThreshold: this.SIMILARITY_THRESHOLD
          },
          update: {
            embedding: embeddingBuffer,
            lastUsed: new Date()
          }
        })
      );
      
      // Also update memory cache
      this.embeddingCache.set(hash, embedding);
    }
    
    // Execute all operations in a transaction
    await this.prisma.$transaction(operations);
  }

  /**
   * Load embeddings from database
   * Populates cache with stored embeddings
   */
  async loadEmbeddings(
    sourceLanguage?: string,
    targetLanguage?: string,
    limit: number = 1000
  ): Promise<void> {
    const where: any = {
      embedding: { not: null }
    };
    
    if (sourceLanguage) where.sourceLanguage = sourceLanguage;
    if (targetLanguage) where.targetLanguage = targetLanguage;
    
    const fuzzyTranslations = await this.prisma.fuzzyTranslation.findMany({
      where,
      orderBy: { lastUsed: 'desc' },
      take: limit
    });
    
    for (const ft of fuzzyTranslations) {
      if (ft.embedding) {
        // Deserialize embedding from buffer
        const embedding = Array.from(
          new Float32Array(ft.embedding.buffer, ft.embedding.byteOffset, this.EMBEDDING_DIMENSION)
        );
        
        const hash = this.textHash(ft.sourceText);
        this.embeddingCache.set(hash, embedding);
      }
    }
  }
  
  /**
   * Find similar texts from database
   * Searches both in-memory cache and database
   */
  async findSimilarFromDB(
    queryText: string,
    sourceLanguage: string,
    targetLanguage: string,
    threshold = this.SIMILARITY_THRESHOLD,
    limit: number = 10
  ): Promise<SimilarityResult[]> {
    const queryEmbedding = await this.generateEmbedding(queryText);
    
    // Get candidates from database
    const candidates = await this.prisma.fuzzyTranslation.findMany({
      where: {
        sourceLanguage,
        targetLanguage,
        embedding: { not: null }
      },
      take: limit * 3 // Get more candidates for filtering
    });
    
    const results: SimilarityResult[] = [];
    
    for (const candidate of candidates) {
      if (!candidate.embedding) continue;
      
      // Deserialize embedding
      const candidateEmbedding = Array.from(
        new Float32Array(
          candidate.embedding.buffer,
          candidate.embedding.byteOffset,
          this.EMBEDDING_DIMENSION
        )
      );
      
      const similarity = this.cosineSimilarity(queryEmbedding, candidateEmbedding);
      
      if (similarity >= threshold) {
        results.push({
          text: candidate.sourceText,
          similarity,
          hash: this.textHash(candidate.sourceText)
        });
      }
    }
    
    // Sort by similarity and limit results
    return results
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit);
  }
  
  /**
   * Clean up resources
   */
  async disconnect(): Promise<void> {
    await this.prisma.$disconnect();
  }
}