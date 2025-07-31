/**
 * Base Agent Implementation Example
 * 
 * This is the reference implementation that ALL agents must follow.
 * Copy this pattern when creating new agents.
 */

import { BaseAgent, AgentInput, AgentResult, TranslationContext, ValidationResult, ErrorRecovery, ProcessingError } from '../../src/types';

export class ExampleAgent implements BaseAgent {
  readonly name = 'example_agent';
  readonly dependencies = ['previous_agent']; // Specify dependencies
  
  private isInitialized = false;
  private performanceMetrics = {
    totalProcessingTime: 0,
    successCount: 0,
    errorCount: 0
  };

  /**
   * Initialize agent with context
   * REQUIRED: All agents must implement proper initialization
   */
  async initialize(context: TranslationContext): Promise<void> {
    try {
      // Validate context has required dependencies
      this.validateContext(context);
      
      // Initialize agent-specific resources
      await this.setupResources(context);
      
      // Mark as initialized
      this.isInitialized = true;
      
      console.log(`✅ ${this.name} initialized successfully`);
    } catch (error) {
      console.error(`❌ Failed to initialize ${this.name}:`, error);
      throw new Error(`Agent initialization failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Main processing logic
   * REQUIRED: All agents must implement this pattern
   */
  async process(input: AgentInput, context: TranslationContext): Promise<AgentResult> {
    const startTime = Date.now();
    
    try {
      // 1. Validate initialization
      if (!this.isInitialized) {
        throw new Error(`Agent ${this.name} not initialized`);
      }

      // 2. Validate input
      const validation = this.validateInput(input);
      if (!validation.isValid) {
        throw new Error(`Invalid input: ${validation.errors.join(', ')}`);
      }

      // 3. Log processing start
      console.log(`🔄 ${this.name} processing started`, {
        inputSize: this.getInputSize(input),
        contextId: context.documentId
      });

      // 4. Core processing logic (implement in each agent)
      const result = await this.executeProcessing(input, context);

      // 5. Validate output
      const outputValidation = this.validateOutput(result);
      if (!outputValidation.isValid) {
        throw new Error(`Invalid output: ${outputValidation.errors.join(', ')}`);
      }

      // 6. Update performance metrics
      const processingTime = Date.now() - startTime;
      this.performanceMetrics.totalProcessingTime += processingTime;
      this.performanceMetrics.successCount++;

      // 7. Return standardized result
      return {
        success: true,
        data: result,
        metadata: {
          agentName: this.name,
          processingTime,
          inputSize: this.getInputSize(input),
          outputSize: this.getOutputSize(result),
          timestamp: new Date().toISOString(),
          contextId: context.documentId
        },
        performance: {
          processingTimeMs: processingTime,
          memoryUsageMB: this.getMemoryUsage(),
          cacheHitRate: this.getCacheHitRate(context),
          throughputPerSecond: this.calculateThroughput(input, processingTime)
        },
        nextSteps: this.getNextSteps(result, context),
        errors: []
      };

    } catch (error) {
      // Handle error and attempt recovery
      this.performanceMetrics.errorCount++;
      
      const errorObj = error instanceof Error ? error : new Error(String(error));
      const recovery = await this.handleError(errorObj, context);
      
      return {
        success: false,
        data: null,
        metadata: {
          agentName: this.name,
          processingTime: Date.now() - startTime,
          timestamp: new Date().toISOString(),
          contextId: context.documentId,
          errorOccurred: true
        },
        performance: {
          processingTimeMs: Date.now() - startTime,
          memoryUsageMB: this.getMemoryUsage(),
          cacheHitRate: 0,
          throughputPerSecond: 0
        },
        errors: [{
          type: errorObj.name || 'UnknownError',
          message: errorObj.message,
          timestamp: new Date().toISOString(),
          recoveryAction: recovery.action,
          severity: this.classifyErrorSeverity(errorObj)
        }]
      };
    }
  }

  /**
   * Cleanup resources
   * REQUIRED: All agents must implement proper cleanup
   */
  async cleanup(context: TranslationContext): Promise<void> {
    try {
      // Clean up agent-specific resources
      await this.releaseResources();
      
      // Log performance summary
      console.log(`📊 ${this.name} performance summary:`, {
        totalProcessingTime: this.performanceMetrics.totalProcessingTime,
        successCount: this.performanceMetrics.successCount,
        errorCount: this.performanceMetrics.errorCount,
        successRate: this.performanceMetrics.successCount / (this.performanceMetrics.successCount + this.performanceMetrics.errorCount)
      });
      
      this.isInitialized = false;
      console.log(`✅ ${this.name} cleaned up successfully`);
    } catch (error) {
      console.error(`❌ Failed to cleanup ${this.name}:`, error);
      throw error;
    }
  }

  /**
   * Validate input data
   * REQUIRED: All agents must implement input validation
   */
  validateInput(input: AgentInput): ValidationResult {
    const errors: string[] = [];

    // Basic validation
    if (!input) {
      errors.push('Input cannot be null or undefined');
    }

    if (!input.data) {
      errors.push('Input data is required');
    }

    // Agent-specific validation (implement in each agent)
    const agentSpecificErrors = this.validateAgentSpecificInput(input);
    errors.push(...agentSpecificErrors);

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  /**
   * Handle errors with recovery strategy
   * REQUIRED: All agents must implement error handling
   */
  async handleError(error: Error, context: TranslationContext): Promise<ErrorRecovery> {
    console.error(`🚨 ${this.name} error:`, error);

    // Log error for debugging
    await this.logError(error, context);

    // Determine recovery strategy based on error type
    const recovery = this.determineRecoveryStrategy(error, context);

    // Execute recovery if possible
    if (recovery.canRecover) {
      try {
        await this.executeRecovery(recovery, context);
        console.log(`🔧 ${this.name} recovered successfully`);
      } catch (recoveryError) {
        console.error(`❌ ${this.name} recovery failed:`, recoveryError);
        recovery.canRecover = false;
        recovery.action = 'escalate_to_orchestrator';
      }
    }

    return recovery;
  }

  // PROTECTED METHODS - Override in specific agents

  /**
   * Core processing logic - OVERRIDE IN EACH AGENT
   */
  protected async executeProcessing(input: AgentInput, context: TranslationContext): Promise<any> {
    throw new Error('executeProcessing must be implemented by concrete agent');
  }

  /**
   * Agent-specific input validation - OVERRIDE AS NEEDED
   */
  protected validateAgentSpecificInput(input: AgentInput): string[] {
    return []; // Override in specific agents
  }

  /**
   * Validate output data - OVERRIDE AS NEEDED
   */
  protected validateOutput(result: any): ValidationResult {
    return { isValid: true, errors: [] }; // Override in specific agents
  }

  /**
   * Determine next steps - OVERRIDE AS NEEDED
   */
  protected getNextSteps(result: any, context: TranslationContext): string[] {
    return ['continue_to_next_agent']; // Override in specific agents
  }

  // PRIVATE HELPER METHODS

  private validateContext(context: TranslationContext): void {
    if (!context.documentId) {
      throw new Error('Document ID is required in context');
    }

    // Check dependencies are satisfied
    for (const dependency of this.dependencies) {
      if (!context.completedPhases.includes(dependency)) {
        throw new Error(`Dependency not satisfied: ${dependency}`);
      }
    }
  }

  private async setupResources(context: TranslationContext): Promise<void> {
    // Initialize agent-specific resources
    // Override in specific agents if needed
  }

  private async releaseResources(): Promise<void> {
    // Release agent-specific resources
    // Override in specific agents if needed
  }

  private getInputSize(input: AgentInput): number {
    return JSON.stringify(input).length;
  }

  private getOutputSize(result: any): number {
    return JSON.stringify(result).length;
  }

  private getMemoryUsage(): number {
    // Return memory usage in MB (Node.js specific)
    if (process.memoryUsage) {
      return Math.round(process.memoryUsage().heapUsed / 1024 / 1024);
    }
    return 0;
  }

  private getCacheHitRate(context: TranslationContext): number {
    return context.processingMetrics?.cacheHitRate || 0;
  }

  private calculateThroughput(input: AgentInput, processingTimeMs: number): number {
    const inputSize = this.getInputSize(input);
    return Math.round((inputSize / processingTimeMs) * 1000); // items per second
  }

  private classifyErrorSeverity(error: Error): 'low' | 'medium' | 'high' | 'critical' {
    // Classify error severity based on error type
    if (error.message.includes('initialization') || error.message.includes('critical')) {
      return 'critical';
    }
    if (error.message.includes('validation') || error.message.includes('required')) {
      return 'high';
    }
    if (error.message.includes('timeout') || error.message.includes('retry')) {
      return 'medium';
    }
    return 'low';
  }

  private determineRecoveryStrategy(error: Error, context: TranslationContext): ErrorRecovery {
    // Determine recovery strategy based on error type and context
    const severity = this.classifyErrorSeverity(error);
    
    switch (severity) {
      case 'critical':
        return {
          canRecover: false,
          action: 'stop_processing',
          retryCount: 0,
          maxRetries: 0
        };
      case 'high':
        return {
          canRecover: true,
          action: 'retry_with_backoff',
          retryCount: 0,
          maxRetries: 2
        };
      case 'medium':
        return {
          canRecover: true,
          action: 'retry_immediate',
          retryCount: 0,
          maxRetries: 3
        };
      default:
        return {
          canRecover: true,
          action: 'degraded_mode',
          retryCount: 0,
          maxRetries: 1
        };
    }
  }

  private async executeRecovery(recovery: ErrorRecovery, context: TranslationContext): Promise<void> {
    switch (recovery.action) {
      case 'retry_with_backoff':
        await this.sleep(Math.pow(2, recovery.retryCount) * 1000); // Exponential backoff
        break;
      case 'retry_immediate':
        // No delay for immediate retry
        break;
      case 'degraded_mode':
        console.warn(`⚠️ ${this.name} continuing in degraded mode`);
        break;
      default:
        throw new Error(`Unknown recovery action: ${recovery.action}`);
    }
  }

  private async logError(error: Error, context: TranslationContext): Promise<void> {
    // Log error to appropriate logging system
    console.error(`📝 Error logged for ${this.name}:`, {
      agentName: this.name,
      contextId: context.documentId,
      errorType: error.name,
      errorMessage: error.message,
      timestamp: new Date().toISOString(),
      stack: error.stack
    });
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

/**
 * USAGE EXAMPLE:
 * 
 * class PDFProcessorAgent extends ExampleAgent {
 *   readonly name = 'pdf_processor';
 *   readonly dependencies = [];
 * 
 *   protected async executeProcessing(input: AgentInput, context: TranslationContext): Promise<any> {
 *     // PDF processing logic here
 *     const extractedText = await this.extractTextFromPDF(input.data.pdfPath);
 *     return { extractedText, segments: this.segmentText(extractedText) };
 *   }
 * 
 *   protected validateAgentSpecificInput(input: AgentInput): string[] {
 *     const errors: string[] = [];
 *     if (!input.data.pdfPath) {
 *       errors.push('PDF path is required');
 *     }
 *     return errors;
 *   }
 * }
 */