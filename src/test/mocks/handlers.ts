import { http, HttpResponse } from 'msw';

// Mock handlers for external APIs
export const handlers = [
  // Google Translate API
  http.post('https://translation.googleapis.com/language/translate/v2', async ({ request }) => {
    const body = await request.json() as any;
    const texts = body.q || [];
    
    // Simulate different responses based on input
    if (texts.some((text: string) => text.includes('error'))) {
      return HttpResponse.json({
        error: {
          code: 500,
          message: 'Internal Server Error',
        },
      }, { status: 500 });
    }

    if (texts.some((text: string) => text.includes('rate limit'))) {
      return HttpResponse.json({
        error: {
          code: 429,
          message: 'Rate limit exceeded',
        },
      }, { status: 429 });
    }

    // Normal response
    const translations = texts.map((text: string) => ({
      translatedText: `[Translated] ${text}`,
      detectedSourceLanguage: body.source || 'en',
    }));

    return HttpResponse.json({
      data: {
        translations,
      },
    });
  }),

  // DeepL API (for future backup provider)
  http.post('https://api-free.deepl.com/v2/translate', async ({ request }) => {
    const formData = await request.text();
    const params = new URLSearchParams(formData);
    const text = params.get('text') || '';

    return HttpResponse.json({
      translations: [
        {
          detected_source_language: 'EN',
          text: `[DeepL] ${text}`,
        },
      ],
    });
  }),

  // Health check endpoints
  http.get('/api/health', () => {
    return HttpResponse.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
    });
  }),
];

// Error scenarios for testing
export const errorHandlers = [
  http.post('https://translation.googleapis.com/language/translate/v2', () => {
    return HttpResponse.json({ error: 'Service Unavailable' }, { status: 503 });
  }),
];

// Rate limit scenario
export const rateLimitHandlers = [
  http.post('https://translation.googleapis.com/language/translate/v2', () => {
    return HttpResponse.json({
      error: {
        code: 429,
        message: 'Quota exceeded',
        status: 'RESOURCE_EXHAUSTED',
      },
    }, { 
      status: 429,
      headers: {
        'Retry-After': '60',
      },
    });
  }),
];