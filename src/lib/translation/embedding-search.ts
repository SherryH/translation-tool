/**
 * Embedding-based Similarity Search
 * 
 * Provides semantic similarity search using text embeddings
 * for more accurate fuzzy matching than simple string distance
 */

import { createHash } from 'crypto';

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
   * This would be used to store pre-computed embeddings
   */
  async saveEmbeddings(embeddings: Map<string, number[]>): Promise<void> {
    // Implementation would save to database
    // For now, just store in memory cache
    for (const [hash, embedding] of embeddings) {
      this.embeddingCache.set(hash, embedding);
    }
  }

  /**
   * Load embeddings from database
   */
  async loadEmbeddings(): Promise<void> {
    // Implementation would load from database
    // For now, this is a placeholder
    console.log('Loading embeddings from database...');
  }
}