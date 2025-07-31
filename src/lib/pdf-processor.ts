/**
 * PDF Processing Service
 * 
 * Handles PDF text extraction, segmentation, and structure preservation
 * Implements the PDF Processing Agent functionality from BaseAgentExample.ts patterns
 */

import pdfParse from 'pdf-parse';
import { createHash } from 'crypto';
import { readFile, writeFile } from 'fs/promises';
import { join } from 'path';
import { TextSegment, ProcessingError } from '@/types';

export interface PDFProcessingOptions {
  preserveFormatting?: boolean;
  detectTables?: boolean;
  handleImages?: boolean;
  maxPages?: number;
  segmentationStrategy?: 'sentence' | 'paragraph' | 'section';
}

export interface PDFMetadata {
  title?: string;
  author?: string;
  subject?: string;
  creator?: string;
  producer?: string;
  creationDate?: Date;
  modificationDate?: Date;
  pages: number;
  fileSize: number;
  encrypted: boolean;
}

export interface PDFProcessingResult {
  success: boolean;
  extractedText: string;
  segments: TextSegment[];
  metadata: PDFMetadata;
  structure: DocumentStructure;
  processingTime: number;
  errors: ProcessingError[];
}

export interface DocumentStructure {
  pages: PageStructure[];
  sections: SectionInfo[];
  tables: TableInfo[];
  images: ImageInfo[];
}

export interface PageStructure {
  pageNumber: number;
  text: string;
  wordCount: number;
  paragraphs: string[];
  hasImages: boolean;
  hasTables: boolean;
}

export interface SectionInfo {
  title: string;
  startPage: number;
  endPage: number;
  level: number; // Heading level (1-6)
  content: string;
}

export interface TableInfo {
  pageNumber: number;
  position: { x: number; y: number; width: number; height: number };
  rows: number;
  columns: number;
  extractedText: string;
}

export interface ImageInfo {
  pageNumber: number;
  position: { x: number; y: number; width: number; height: number };
  description?: string;
  altText?: string;
}

export class PDFProcessor {
  private readonly maxFileSize: number;
  private readonly maxPages: number;
  private readonly supportedMimeTypes: string[];

  constructor(options: {
    maxFileSize?: number;
    maxPages?: number;
  } = {}) {
    this.maxFileSize = options.maxFileSize ?? 50 * 1024 * 1024; // 50MB
    this.maxPages = options.maxPages ?? 50;
    this.supportedMimeTypes = ['application/pdf'];
  }

  /**
   * Process PDF file from buffer or file path
   */
  async processPDF(
    input: Buffer | string,
    options: PDFProcessingOptions = {}
  ): Promise<PDFProcessingResult> {
    const startTime = Date.now();
    const errors: ProcessingError[] = [];

    try {
      // Validate input
      const buffer = await this.getBufferFromInput(input);
      await this.validatePDFInput(buffer);

      console.log('📄 Starting PDF processing...');

      // Extract raw content using pdf-parse
      const rawResult = await this.extractRawContent(buffer, options);

      // Process and structure the content
      const processedResult = await this.processExtractedContent(rawResult, options);

      // Generate document structure
      const structure = await this.analyzeDocumentStructure(
        processedResult.text,
        rawResult.numpages,
        options
      );

      // Segment text for translation
      const segments = await this.segmentText(
        processedResult.text,
        structure,
        options.segmentationStrategy ?? 'paragraph'
      );

      const processingTime = Date.now() - startTime;

      console.log(`✅ PDF processing completed in ${processingTime}ms`);
      console.log(`   - Pages: ${rawResult.numpages}`);
      console.log(`   - Characters: ${processedResult.text.length}`);
      console.log(`   - Segments: ${segments.length}`);

      return {
        success: true,
        extractedText: processedResult.text,
        segments,
        metadata: this.buildMetadata(rawResult, buffer),
        structure,
        processingTime,
        errors,
      };

    } catch (error) {
      const processingTime = Date.now() - startTime;
      const processedError = this.processError(error);
      errors.push(processedError);

      console.error('❌ PDF processing failed:', processedError.message);

      return {
        success: false,
        extractedText: '',
        segments: [],
        metadata: this.getEmptyMetadata(),
        structure: this.getEmptyStructure(),
        processingTime,
        errors,
      };
    }
  }

  /**
   * Get buffer from input (file path or buffer)
   */
  private async getBufferFromInput(input: Buffer | string): Promise<Buffer> {
    if (Buffer.isBuffer(input)) {
      return input;
    }

    if (typeof input === 'string') {
      try {
        return await readFile(input);
      } catch (error) {
        throw new Error(`Failed to read PDF file: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }

    throw new Error('Invalid input: expected Buffer or file path string');
  }

  /**
   * Validate PDF input for size and format
   */
  private async validatePDFInput(buffer: Buffer): Promise<void> {
    // Check file size
    if (buffer.length > this.maxFileSize) {
      throw new Error(`PDF file too large: ${(buffer.length / 1024 / 1024).toFixed(2)}MB exceeds ${(this.maxFileSize / 1024 / 1024).toFixed(2)}MB limit`);
    }

    // Check PDF header
    const header = buffer.subarray(0, 4).toString();
    if (header !== '%PDF') {
      throw new Error('Invalid PDF file: missing PDF header');
    }

    // Check for minimum content
    if (buffer.length < 1024) {
      throw new Error('PDF file appears to be corrupted or empty');
    }
  }

  /**
   * Extract raw content using pdf-parse
   */
  private async extractRawContent(
    buffer: Buffer,
    options: PDFProcessingOptions
  ): Promise<any> {
    try {
      const parseOptions: any = {
        // Page range limiting
        max: options.maxPages ?? this.maxPages,
        
        // Version detection
        version: 'default',
      };

      const result = await pdfParse(buffer, parseOptions);

      // Validate page count
      if (result.numpages > this.maxPages) {
        throw new Error(`PDF has too many pages: ${result.numpages} exceeds limit of ${this.maxPages}`);
      }

      return result;
    } catch (error) {
      if (error instanceof Error && error.message.includes('Invalid PDF')) {
        throw new Error('PDF file is corrupted or encrypted');
      }
      throw error;
    }
  }

  /**
   * Process and clean extracted content
   */
  private async processExtractedContent(
    rawResult: any,
    options: PDFProcessingOptions
  ): Promise<{ text: string; cleanedText: string }> {
    let text = rawResult.text || '';

    // Basic text cleaning
    let cleanedText = text
      // Normalize whitespace
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      // Remove excessive whitespace
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s*\n\s*\n/g, '\n\n')
      // Remove page headers/footers patterns
      .replace(/^Page \d+.*$/gm, '')
      .replace(/^\d+\s*$/gm, '')
      // Clean up common PDF artifacts
      .replace(/\u0000/g, '') // Null characters
      .replace(/\ufffd/g, '') // Replacement characters
      .trim();

    // Preserve formatting if requested
    if (options.preserveFormatting) {
      // Keep basic structure but clean up
      cleanedText = this.preserveBasicFormatting(cleanedText);
    }

    return {
      text: cleanedText,
      cleanedText,
    };
  }

  /**
   * Preserve basic document formatting
   */
  private preserveBasicFormatting(text: string): string {
    return text
      // Preserve paragraph breaks
      .replace(/\n\s*\n/g, '\n\n')
      // Preserve list items
      .replace(/^\s*[•·\-\*]\s+/gm, '• ')
      .replace(/^\s*\d+\.\s+/gm, (match, ...args) => {
        const fullMatch = args[args.length - 1];
        const number = fullMatch.match(/\d+/)?.[0];
        return `${number}. `;
      })
      // Clean up spacing
      .replace(/[ \t]+/g, ' ')
      .trim();
  }

  /**
   * Analyze document structure
   */
  private async analyzeDocumentStructure(
    text: string,
    pageCount: number,
    options: PDFProcessingOptions
  ): Promise<DocumentStructure> {
    const pages = this.analyzePages(text, pageCount);
    const sections = this.detectSections(text);
    const tables = options.detectTables ? this.detectTables(text) : [];
    const images = options.handleImages ? this.detectImages(text) : [];

    return {
      pages,
      sections,
      tables,
      images,
    };
  }

  /**
   * Analyze page structure
   */
  private analyzePages(text: string, pageCount: number): PageStructure[] {
    const pages: PageStructure[] = [];
    
    // Simple page splitting based on content length
    const avgPageLength = Math.ceil(text.length / pageCount);
    const lines = text.split('\n');
    const linesPerPage = Math.ceil(lines.length / pageCount);

    for (let i = 0; i < pageCount; i++) {
      const startLine = i * linesPerPage;
      const endLine = Math.min((i + 1) * linesPerPage, lines.length);
      const pageText = lines.slice(startLine, endLine).join('\n');
      
      const paragraphs = pageText
        .split('\n\n')
        .filter(p => p.trim().length > 0)
        .map(p => p.trim());

      pages.push({
        pageNumber: i + 1,
        text: pageText,
        wordCount: pageText.split(/\s+/).length,
        paragraphs,
        hasImages: false, // TODO: Implement image detection
        hasTables: false, // TODO: Implement table detection
      });
    }

    return pages;
  }

  /**
   * Detect document sections based on headings
   */
  private detectSections(text: string): SectionInfo[] {
    const sections: SectionInfo[] = [];
    const lines = text.split('\n');
    
    let currentSection: Partial<SectionInfo> | null = null;
    let pageNumber = 1;
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]?.trim() || '';
      
      // Simple heading detection (lines that are short and capitalized)
      if (this.isLikelyHeading(line)) {
        // Finish previous section
        if (currentSection) {
          sections.push({
            ...currentSection as SectionInfo,
            endPage: pageNumber,
          });
        }
        
        // Start new section
        currentSection = {
          title: line,
          startPage: pageNumber,
          level: this.estimateHeadingLevel(line),
          content: '',
        };
      } else if (currentSection && line) {
        currentSection.content += line + '\n';
      }
    }
    
    // Finish last section
    if (currentSection) {
      sections.push({
        ...currentSection as SectionInfo,
        endPage: pageNumber,
      });
    }
    
    return sections;
  }

  /**
   * Check if line is likely a heading
   */
  private isLikelyHeading(line: string): boolean {
    if (!line || line.length < 3 || line.length > 100) return false;
    
    // Check for common heading patterns
    const headingPatterns = [
      /^\d+\.\s+[A-Z]/, // "1. Introduction"
      /^[A-Z][A-Z\s]+$/, // "CHAPTER ONE"
      /^[A-Z][a-z]+(\s[A-Z][a-z]+)*$/, // "Chapter One"
    ];
    
    return headingPatterns.some(pattern => pattern.test(line));
  }

  /**
   * Estimate heading level based on formatting
   */
  private estimateHeadingLevel(heading: string): number {
    if (/^\d+\.\s+/.test(heading)) return 1; // "1. Main Section"
    if (/^[A-Z][A-Z\s]+$/.test(heading)) return 1; // "MAIN SECTION"
    if (/^\d+\.\d+\s+/.test(heading)) return 2; // "1.1 Subsection"
    return 2; // Default to level 2
  }

  /**
   * Detect tables in text (basic implementation)
   */
  private detectTables(text: string): TableInfo[] {
    const tables: TableInfo[] = [];
    const lines = text.split('\n');
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] || '';
      
      // Simple table detection based on multiple tabs or consistent spacing
      if (this.isLikelyTableRow(line)) {
        const tableText = this.extractTableFromPosition(lines, i);
        if (tableText.rows > 1) {
          tables.push({
            pageNumber: Math.ceil((i / lines.length) * 10), // Rough page estimation
            position: { x: 0, y: i, width: 100, height: tableText.rows },
            rows: tableText.rows,
            columns: tableText.columns,
            extractedText: tableText.text,
          });
        }
      }
    }
    
    return tables;
  }

  /**
   * Check if line is likely part of a table
   */
  private isLikelyTableRow(line: string): boolean {
    if (!line.trim()) return false;
    
    // Look for multiple tabs or consistent column spacing
    const tabCount = (line.match(/\t/g) || []).length;
    const spaceGroups = line.match(/\s{2,}/g) || [];
    
    return tabCount >= 2 || spaceGroups.length >= 2;
  }

  /**
   * Extract table content from detected position
   */
  private extractTableFromPosition(lines: string[], startIndex: number): {
    rows: number;
    columns: number;
    text: string;
  } {
    const tableLines: string[] = [];
    let maxColumns = 0;
    
    // Collect consecutive table-like lines
    for (let i = startIndex; i < lines.length && i < startIndex + 20; i++) {
      const line = lines[i] || '';
      if (this.isLikelyTableRow(line)) {
        tableLines.push(line);
        const columns = Math.max(
          (line.match(/\t/g) || []).length + 1,
          (line.match(/\s{2,}/g) || []).length + 1
        );
        maxColumns = Math.max(maxColumns, columns);
      } else if (line.trim() === '') {
        continue; // Skip empty lines
      } else {
        break; // End of table
      }
    }
    
    return {
      rows: tableLines.length,
      columns: maxColumns,
      text: tableLines.join('\n'),
    };
  }

  /**
   * Detect images in text (placeholder implementation)
   */
  private detectImages(text: string): ImageInfo[] {
    // This is a basic implementation - actual image detection would require
    // more sophisticated PDF parsing with image extraction capabilities
    return [];
  }

  /**
   * Segment text for translation
   */
  private async segmentText(
    text: string,
    structure: DocumentStructure,
    strategy: 'sentence' | 'paragraph' | 'section'
  ): Promise<TextSegment[]> {
    const segments: TextSegment[] = [];
    
    switch (strategy) {
      case 'sentence':
        return this.segmentBySentence(text);
      case 'paragraph':
        return this.segmentByParagraph(text);
      case 'section':
        return this.segmentBySection(text, structure.sections);
      default:
        return this.segmentByParagraph(text);
    }
  }

  /**
   * Segment text by sentences
   */
  private segmentBySentence(text: string): TextSegment[] {
    const sentences = text
      .split(/[.!?]+/)
      .map(s => s.trim())
      .filter(s => s.length > 0);

    return sentences.map((sentence, index) => ({
      id: `sentence_${index + 1}`,
      text: sentence,
      position: {
        page: 1, // TODO: Calculate actual page
        paragraph: Math.ceil((index + 1) / 3), // Rough estimate
        sentence: index + 1,
      },
      metadata: {
        segmentationType: 'sentence',
        originalIndex: index,
      },
    }));
  }

  /**
   * Segment text by paragraphs
   */
  private segmentByParagraph(text: string): TextSegment[] {
    const paragraphs = text
      .split('\n\n')
      .map(p => p.trim())
      .filter(p => p.length > 0);

    return paragraphs.map((paragraph, index) => ({
      id: `paragraph_${index + 1}`,
      text: paragraph,
      position: {
        page: 1, // TODO: Calculate actual page
        paragraph: index + 1,
        sentence: 1,
      },
      metadata: {
        segmentationType: 'paragraph',
        originalIndex: index,
        wordCount: paragraph.split(/\s+/).length,
      },
    }));
  }

  /**
   * Segment text by sections
   */
  private segmentBySection(text: string, sections: SectionInfo[]): TextSegment[] {
    if (sections.length === 0) {
      // Fallback to paragraph segmentation
      return this.segmentByParagraph(text);
    }

    return sections.map((section, index) => ({
      id: `section_${index + 1}`,
      text: section.content.trim(),
      context: section.title,
      position: {
        page: section.startPage,
        paragraph: 1,
        sentence: 1,
      },
      metadata: {
        segmentationType: 'section',
        sectionTitle: section.title,
        sectionLevel: section.level,
        originalIndex: index,
      },
    }));
  }

  /**
   * Build metadata from extraction result
   */
  private buildMetadata(rawResult: any, buffer: Buffer): PDFMetadata {
    const info = rawResult.info || {};
    
    return {
      title: info.Title || undefined,
      author: info.Author || undefined,
      subject: info.Subject || undefined,
      creator: info.Creator || undefined,
      producer: info.Producer || undefined,
      creationDate: info.CreationDate ? new Date(info.CreationDate) : new Date(),
      modificationDate: info.ModDate ? new Date(info.ModDate) : new Date(),
      pages: rawResult.numpages || 0,
      fileSize: buffer.length,
      encrypted: false, // TODO: Detect encryption
    };
  }

  /**
   * Process error into structured format
   */
  private processError(error: unknown): ProcessingError {
    const message = error instanceof Error ? error.message : 'Unknown PDF processing error';
    
    let severity: 'low' | 'medium' | 'high' | 'critical' = 'medium';
    
    if (message.includes('corrupted') || message.includes('encrypted')) {
      severity = 'high';
    } else if (message.includes('too large') || message.includes('too many pages')) {
      severity = 'medium';
    } else if (message.includes('Invalid PDF')) {
      severity = 'critical';
    }

    return {
      type: 'PDFProcessingError',
      message,
      timestamp: new Date().toISOString(),
      severity,
      context: {
        processor: 'PDFProcessor',
        version: '1.0.0',
      },
    };
  }

  /**
   * Get empty metadata for error cases
   */
  private getEmptyMetadata(): PDFMetadata {
    return {
      pages: 0,
      fileSize: 0,
      encrypted: false,
    };
  }

  /**
   * Get empty structure for error cases
   */
  private getEmptyStructure(): DocumentStructure {
    return {
      pages: [],
      sections: [],
      tables: [],
      images: [],
    };
  }

  /**
   * Generate file hash for caching and deduplication
   */
  static generateFileHash(buffer: Buffer): string {
    return createHash('md5').update(buffer).digest('hex');
  }

  /**
   * Validate PDF processing result quality
   */
  static validateProcessingQuality(result: PDFProcessingResult): {
    isValid: boolean;
    qualityScore: number;
    issues: string[];
  } {
    const issues: string[] = [];
    let qualityScore = 1.0;

    // Check text extraction accuracy
    if (result.extractedText.length === 0) {
      issues.push('No text extracted from PDF');
      qualityScore -= 0.5;
    }

    // Check for reasonable text content
    const textLength = result.extractedText.length;
    const expectedMinLength = result.metadata.pages * 100; // ~100 chars per page minimum
    
    if (textLength < expectedMinLength) {
      issues.push('Extracted text appears too short for document size');
      qualityScore -= 0.2;
    }

    // Check segmentation quality
    if (result.segments.length === 0) {
      issues.push('No text segments generated');
      qualityScore -= 0.3;
    }

    const avgSegmentLength = result.segments.reduce((sum, seg) => sum + seg.text.length, 0) / result.segments.length;
    if (avgSegmentLength < 20) {
      issues.push('Average segment length is too short');
      qualityScore -= 0.1;
    }

    // Processing time check
    const expectedMaxTime = result.metadata.pages * 2000; // 2 seconds per page
    if (result.processingTime > expectedMaxTime) {
      issues.push('Processing time exceeded expected duration');
      qualityScore -= 0.1;
    }

    return {
      isValid: qualityScore >= 0.7,
      qualityScore: Math.max(0, qualityScore),
      issues,
    };
  }
}

export default PDFProcessor;