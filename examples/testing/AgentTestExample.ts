/**
 * Agent Testing Example
 * 
 * This example shows comprehensive testing patterns for agents
 * including unit tests, integration tests, and error scenario tests.
 */

import { describe, test, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { ExampleAgent } from '../agents/BaseAgentExample';
import { TranslationContext, AgentInput } from '../../src/types';

describe('ExampleAgent', () => {
  let agent: ExampleAgent;
  let mockContext: TranslationContext;

  beforeEach(async () => {
    // Setup fresh agent instance for each test
    agent = new ExampleAgent();
    
    // Create mock context
    mockContext = {
      documentId: 'test-doc-123',
      sourceLanguage: 'en',
      targetLanguage: 'zh-TW',
      documentType: 'news',
      currentPhase: 'extraction',
      completedPhases: [],
      processingMetrics: {
        totalSegments: 0,
        processedSegments: 0,
        cacheHitRate: 0,
        averageConfidence: 0
      },
      terminologyPreferences: new Map(),
      styleGuide: {},
      qualityThresholds: {
        memoryThreshold: 0.85,
        confidenceThreshold: 0.8
      },
      agentStates: new Map(),
      sharedDecisions: []
    };
  });

  afterEach(async () => {
    // Cleanup after each test
    if (agent) {
      try {
        await agent.cleanup(mockContext);
      } catch (error) {
        // Ignore cleanup errors in tests
      }
    }
  });

  describe('Initialization', () => {
    test('should initialize successfully with valid context', async () => {
      // Act
      await agent.initialize(mockContext);
      
      // Assert
      expect(agent['isInitialized']).toBe(true);
    });

    test('should fail initialization with invalid context', async () => {
      // Arrange
      const invalidContext = { ...mockContext, documentId: '' };
      
      // Act & Assert
      await expect(agent.initialize(invalidContext)).rejects.toThrow('Document ID is required in context');
    });

    test('should fail initialization when dependencies not satisfied', async () => {
      // Arrange
      const agentWithDeps = new class extends ExampleAgent {
        override readonly dependencies = ['previous_agent'];
      };
      
      // Act & Assert
      await expect(agentWithDeps.initialize(mockContext)).rejects.toThrow('Dependency not satisfied: previous_agent');
    });
  });

  describe('Input Validation', () => {
    test('should validate correct input', () => {
      // Arrange
      const validInput: AgentInput = {
        data: { text: 'Hello world' },
        metadata: { timestamp: new Date().toISOString() }
      };
      
      // Act
      const result = agent.validateInput(validInput);
      
      // Assert
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    test('should reject null input', () => {
      // Act
      const result = agent.validateInput(null as any);
      
      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Input cannot be null or undefined');
    });

    test('should reject input without data', () => {
      // Arrange
      const invalidInput = { metadata: {} } as AgentInput;
      
      // Act
      const result = agent.validateInput(invalidInput);
      
      // Assert
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Input data is required');
    });
  });

  describe('Processing', () => {
    beforeEach(async () => {
      await agent.initialize(mockContext);
    });

    test('should process valid input successfully', async () => {
      // Arrange
      const input: AgentInput = {
        data: { text: 'Test content' },
        metadata: { timestamp: new Date().toISOString() }
      };

      // Mock the abstract method
      const mockProcessing = jest.spyOn(agent as any, 'executeProcessing');
      mockProcessing.mockResolvedValue({ processed: true, result: 'success' });

      // Act
      const result = await agent.process(input, mockContext);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual({ processed: true, result: 'success' });
      expect(result.metadata.agentName).toBe('example_agent');
      expect(result.metadata.processingTime).toBeGreaterThan(0);
      expect(result.performance.processingTimeMs).toBeGreaterThan(0);
      expect(result.errors).toHaveLength(0);
    });

    test('should handle processing errors gracefully', async () => {
      // Arrange
      const input: AgentInput = {
        data: { text: 'Test content' },
        metadata: { timestamp: new Date().toISOString() }
      };

      // Mock the abstract method to throw error
      const mockProcessing = jest.spyOn(agent as any, 'executeProcessing');
      mockProcessing.mockRejectedValue(new Error('Processing failed'));

      // Act
      const result = await agent.process(input, mockContext);

      // Assert
      expect(result.success).toBe(false);
      expect(result.data).toBeNull();
      expect(result.errors).toHaveLength(1);
      if (result.errors && result.errors[0]) {
        expect(result.errors[0].message).toBe('Processing failed');
        expect(result.errors[0].type).toBe('Error');
      }
    });

    test('should fail when not initialized', async () => {
      // Arrange
      const uninitializedAgent = new ExampleAgent();
      const input: AgentInput = {
        data: { text: 'Test content' },
        metadata: { timestamp: new Date().toISOString() }
      };

      // Act
      const result = await uninitializedAgent.process(input, mockContext);

      // Assert
      expect(result.success).toBe(false);
      expect(result.errors?.[0]?.message).toContain('not initialized');
    });
  });

  describe('Error Handling', () => {
    beforeEach(async () => {
      await agent.initialize(mockContext);
    });

    test('should handle critical errors correctly', async () => {
      // Arrange
      const criticalError = new Error('critical system failure');
      
      // Act
      const recovery = await agent.handleError(criticalError, mockContext);
      
      // Assert
      expect(recovery.canRecover).toBe(false);
      expect(recovery.action).toBe('stop_processing');
    });

    test('should handle retryable errors correctly', async () => {
      // Arrange
      const retryableError = new Error('validation failed - required field missing');
      
      // Act
      const recovery = await agent.handleError(retryableError, mockContext);
      
      // Assert
      expect(recovery.canRecover).toBe(true);
      expect(recovery.action).toBe('retry_with_backoff');
      expect(recovery.maxRetries).toBe(2);
    });

    test('should handle timeout errors correctly', async () => {
      // Arrange
      const timeoutError = new Error('timeout occurred during processing');
      
      // Act
      const recovery = await agent.handleError(timeoutError, mockContext);
      
      // Assert
      expect(recovery.canRecover).toBe(true);
      expect(recovery.action).toBe('retry_immediate');
      expect(recovery.maxRetries).toBe(3);
    });
  });

  describe('Performance Metrics', () => {
    beforeEach(async () => {
      await agent.initialize(mockContext);
    });

    test('should track performance metrics correctly', async () => {
      // Arrange
      const input: AgentInput = {
        data: { text: 'Performance test content' },
        metadata: { timestamp: new Date().toISOString() }
      };

      const mockProcessing = jest.spyOn(agent as any, 'executeProcessing');
      mockProcessing.mockResolvedValue({ result: 'performance test' });

      // Act
      const result = await agent.process(input, mockContext);

      // Assert
      expect(result.performance.processingTimeMs).toBeGreaterThan(0);
      expect(result.performance.memoryUsageMB).toBeGreaterThanOrEqual(0);
      expect(result.performance.throughputPerSecond).toBeGreaterThan(0);
      expect(result.metadata.inputSize).toBeGreaterThan(0);
      expect(result.metadata.outputSize).toBeGreaterThan(0);
    });

    test('should calculate throughput correctly', async () => {
      // Arrange
      const largeInput: AgentInput = {
        data: { text: 'A'.repeat(1000) }, // 1000 characters
        metadata: { timestamp: new Date().toISOString() }
      };

      const mockProcessing = jest.spyOn(agent as any, 'executeProcessing');
      mockProcessing.mockImplementation(async () => {
        // Simulate processing time
        await new Promise(resolve => setTimeout(resolve, 100));
        return { result: 'throughput test' };
      });

      // Act
      const result = await agent.process(largeInput, mockContext);

      // Assert
      expect(result.performance.throughputPerSecond).toBeGreaterThan(0);
      expect(result.performance.processingTimeMs).toBeGreaterThanOrEqual(100);
    });
  });

  describe('Cleanup', () => {
    test('should cleanup successfully after initialization', async () => {
      // Arrange
      await agent.initialize(mockContext);
      
      // Act
      await agent.cleanup(mockContext);
      
      // Assert
      expect(agent['isInitialized']).toBe(false);
    });

    test('should handle cleanup errors gracefully', async () => {
      // Arrange
      await agent.initialize(mockContext);
      
      // Mock cleanup to throw error
      const mockReleaseResources = jest.spyOn(agent as any, 'releaseResources');
      mockReleaseResources.mockRejectedValue(new Error('Cleanup failed'));
      
      // Act & Assert
      await expect(agent.cleanup(mockContext)).rejects.toThrow('Cleanup failed');
    });
  });

  describe('Integration Scenarios', () => {
    test('should handle complete agent lifecycle', async () => {
      // Arrange
      const input: AgentInput = {
        data: { text: 'Integration test content' },
        metadata: { timestamp: new Date().toISOString() }
      };

      const mockProcessing = jest.spyOn(agent as any, 'executeProcessing');
      mockProcessing.mockResolvedValue({ integrated: true });

      // Act - Complete lifecycle
      await agent.initialize(mockContext);
      const result = await agent.process(input, mockContext);
      await agent.cleanup(mockContext);

      // Assert
      expect(result.success).toBe(true);
      expect((result.data as any)?.integrated).toBe(true);
      expect(agent['isInitialized']).toBe(false);
    });

    test('should handle multiple processing calls', async () => {
      // Arrange
      await agent.initialize(mockContext);
      
      const mockProcessing = jest.spyOn(agent as any, 'executeProcessing');
      mockProcessing.mockResolvedValue({ call: 'success' });

      const inputs = [
        { data: { text: 'First call' }, metadata: { timestamp: new Date().toISOString() } },
        { data: { text: 'Second call' }, metadata: { timestamp: new Date().toISOString() } },
        { data: { text: 'Third call' }, metadata: { timestamp: new Date().toISOString() } }
      ];

      // Act
      const results = await Promise.all(
        inputs.map(input => agent.process(input, mockContext))
      );

      // Assert
      expect(results).toHaveLength(3);
      results.forEach(result => {
        expect(result.success).toBe(true);
        expect((result.data as any)?.call).toBe('success');
      });
    });
  });
});

/**
 * Integration Test Example
 * Tests agent interaction with real external services
 */
describe('Agent Integration Tests', () => {
  // These tests require real external services and should be run separately
  
  test.skip('should integrate with translation API', async () => {
    // This would test actual API integration
    // Skip by default to avoid API costs during regular testing
  });

  test.skip('should integrate with database', async () => {
    // This would test actual database integration
    // Skip by default to avoid test database requirements
  });
});

/**
 * Load Test Example
 * Tests agent performance under load
 */
describe('Agent Load Tests', () => {
  test.skip('should handle high volume processing', async () => {
    // This would test agent under high load
    // Skip by default as it's resource intensive
    
    const agent = new ExampleAgent();
    const mockContext = createMockContext();
    
    await agent.initialize(mockContext);
    
    // Process 1000 items concurrently
    const inputs = Array.from({ length: 1000 }, (_, i) => ({
      data: { text: `Load test item ${i}` },
      metadata: { timestamp: new Date().toISOString() }
    }));
    
    const startTime = Date.now();
    const results = await Promise.all(
      inputs.map(input => agent.process(input, mockContext))
    );
    const endTime = Date.now();
    
    // Assert performance requirements
    expect(results.every(r => r.success)).toBe(true);
    expect(endTime - startTime).toBeLessThan(30000); // 30 seconds max
    
    await agent.cleanup(mockContext);
  });
});

/**
 * Helper function to create mock context
 */
function createMockContext(): TranslationContext {
  return {
    documentId: 'test-doc-123',
    sourceLanguage: 'en',
    targetLanguage: 'zh-TW',
    documentType: 'news',
    currentPhase: 'extraction',
    completedPhases: [],
    processingMetrics: {
      totalSegments: 0,
      processedSegments: 0,
      cacheHitRate: 0,
      averageConfidence: 0
    },
    terminologyPreferences: new Map(),
    styleGuide: {},
    qualityThresholds: {
      memoryThreshold: 0.85,
      confidenceThreshold: 0.8
    },
    agentStates: new Map(),
    sharedDecisions: []
  };
}

/**
 * USAGE INSTRUCTIONS:
 * 
 * 1. Run unit tests: npm test
 * 2. Run with coverage: npm run test:coverage
 * 3. Run integration tests: npm run test:integration
 * 4. Run load tests: npm run test:load
 * 
 * REQUIREMENTS:
 * - Jest configuration in package.json
 * - Test coverage threshold: >90%
 * - All agents must follow this testing pattern
 */