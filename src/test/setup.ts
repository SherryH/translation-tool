import { afterAll, afterEach, beforeAll } from 'vitest';

// Mock environment variables for testing
process.env.DATABASE_URL = 'file:./test.db';
process.env.GOOGLE_TRANSLATE_API_KEY = 'test-api-key';

// Setup global mocks if needed
beforeAll(() => {
  // Global setup
});

afterEach(() => {
  // Clean up after each test
});

afterAll(() => {
  // Global cleanup
});