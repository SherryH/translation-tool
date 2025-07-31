/**
 * Database Seeding Script
 * 
 * Seeds the database with initial data for development and testing
 * Run with: npm run db:seed
 */

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function seedDatabase() {
  console.log('🌱 Starting database seeding...');

  try {
    // Clear existing data in development
    if (process.env.NODE_ENV === 'development') {
      console.log('🧹 Clearing existing data...');
      await prisma.auditLog.deleteMany();
      await prisma.qualityMetric.deleteMany();
      await prisma.agentLog.deleteMany();
      await prisma.processingQueue.deleteMany();
      await prisma.document.deleteMany();
      await prisma.translationCache.deleteMany();
      await prisma.fuzzyTranslation.deleteMany();
      await prisma.terminology.deleteMany();
      await prisma.performanceMetric.deleteMany();
      await prisma.costMetric.deleteMany();
    }

    // Seed system configuration
    console.log('⚙️ Seeding system configuration...');
    const systemConfigs = [
      {
        configKey: 'cache_hit_rate_target',
        configValue: '0.6',
        description: 'Target cache hit rate for translation memory (60%)',
      },
      {
        configKey: 'max_processing_time_ms',
        configValue: '300000',
        description: 'Maximum processing time per document (5 minutes)',
      },
      {
        configKey: 'monthly_budget_usd',
        configValue: '10.0',
        description: 'Monthly budget limit in USD',
      },
      {
        configKey: 'cost_alert_threshold',
        configValue: '0.8',
        description: 'Alert when 80% of monthly budget is used',
      },
      {
        configKey: 'data_retention_days',
        configValue: '30',
        description: 'Number of days to retain processed documents',
      },
      {
        configKey: 'google_translate_rate_limit',
        configValue: '{"requestsPerSecond": 100, "charactersPerSecond": 10000}',
        description: 'Google Translate API rate limits',
      },
      {
        configKey: 'deepl_rate_limit',
        configValue: '{"requestsPerSecond": 10, "charactersPerSecond": 2000}',
        description: 'DeepL API rate limits',
      },
      {
        configKey: 'quality_thresholds',
        configValue: '{"memoryThreshold": 0.85, "confidenceThreshold": 0.8, "consistencyThreshold": 0.9}',
        description: 'Quality thresholds for translation validation',
      },
    ];

    for (const config of systemConfigs) {
      await prisma.systemConfig.upsert({
        where: { configKey: config.configKey },
        update: {},
        create: config,
      });
    }

    // Seed sample terminology
    console.log('📚 Seeding terminology database...');
    const terminologyEntries = [
      // Technical terms
      {
        sourceTerm: 'artificial intelligence',
        targetTerm: '人工智慧',
        sourceLanguage: 'en',
        targetLanguage: 'zh-TW',
        domain: 'technical',
        confidence: 0.95,
        approvedBy: 'system',
      },
      {
        sourceTerm: 'machine learning',
        targetTerm: '機器學習',
        sourceLanguage: 'en',
        targetLanguage: 'zh-TW',
        domain: 'technical',
        confidence: 0.95,
        approvedBy: 'system',
      },
      {
        sourceTerm: 'neural network',
        targetTerm: '神經網路',
        sourceLanguage: 'en',
        targetLanguage: 'zh-TW',
        domain: 'technical',
        confidence: 0.95,
        approvedBy: 'system',
      },
      {
        sourceTerm: 'deep learning',
        targetTerm: '深度學習',
        sourceLanguage: 'en',
        targetLanguage: 'zh-TW',
        domain: 'technical',
        confidence: 0.95,
        approvedBy: 'system',
      },
      
      // Common phrases
      {
        sourceTerm: 'thank you',
        targetTerm: '謝謝',
        sourceLanguage: 'en',
        targetLanguage: 'zh-TW',
        domain: 'general',
        confidence: 1.0,
        approvedBy: 'system',
      },
      {
        sourceTerm: 'please',
        targetTerm: '請',
        sourceLanguage: 'en',
        targetLanguage: 'zh-TW',
        domain: 'general',
        confidence: 0.9,
        approvedBy: 'system',
      },
      
      // Reverse translations
      {
        sourceTerm: '人工智慧',
        targetTerm: 'artificial intelligence',
        sourceLanguage: 'zh-TW',
        targetLanguage: 'en',
        domain: 'technical',
        confidence: 0.95,
        approvedBy: 'system',
      },
      {
        sourceTerm: '機器學習',
        targetTerm: 'machine learning',
        sourceLanguage: 'zh-TW',
        targetLanguage: 'en',
        domain: 'technical',
        confidence: 0.95,
        approvedBy: 'system',
      },
    ];

    for (const term of terminologyEntries) {
      await prisma.terminology.upsert({
        where: {
          sourceTerm_sourceLanguage_targetLanguage_domain: {
            sourceTerm: term.sourceTerm,
            sourceLanguage: term.sourceLanguage,
            targetLanguage: term.targetLanguage,
            domain: term.domain,
          },
        },
        update: {},
        create: term,
      });
    }

    // Seed sample translation cache entries
    console.log('💾 Seeding translation cache...');
    const cacheEntries = [
      {
        sourceText: 'Hello, world!',
        targetText: '你好，世界！',
        sourceLanguage: 'en',
        targetLanguage: 'zh-TW',
        sourceHash: require('crypto').createHash('md5').update('Hello, world!').digest('hex'),
        documentType: 'general',
        confidence: 0.9,
        createdBy: 'system',
        qualityScore: 0.9,
        usageCount: 5,
      },
      {
        sourceText: 'Welcome to our application',
        targetText: '歡迎使用我們的應用程式',
        sourceLanguage: 'en',
        targetLanguage: 'zh-TW',
        sourceHash: require('crypto').createHash('md5').update('Welcome to our application').digest('hex'),
        documentType: 'general',
        confidence: 0.85,
        createdBy: 'system',
        qualityScore: 0.85,
        usageCount: 3,
      },
      {
        sourceText: 'This is a test document',
        targetText: '這是一個測試文件',
        sourceLanguage: 'en',
        targetLanguage: 'zh-TW',
        sourceHash: require('crypto').createHash('md5').update('This is a test document').digest('hex'),
        documentType: 'general',
        confidence: 0.8,
        createdBy: 'api',
        qualityScore: 0.8,
        usageCount: 2,
      },
    ];

    for (const entry of cacheEntries) {
      await prisma.translationCache.upsert({
        where: {
          sourceHash_sourceLanguage_targetLanguage: {
            sourceHash: entry.sourceHash,
            sourceLanguage: entry.sourceLanguage,
            targetLanguage: entry.targetLanguage,
          },
        },
        update: {},
        create: entry,
      });
    }

    // Seed sample performance metrics
    console.log('📊 Seeding performance metrics...');
    const now = new Date();
    const performanceMetrics = [
      {
        metricType: 'cache_hit_rate',
        metricValue: 0.65,
        metricUnit: 'rate',
        contextId: 'system',
        timestamp: new Date(now.getTime() - 24 * 60 * 60 * 1000), // 1 day ago
      },
      {
        metricType: 'average_processing_time',
        metricValue: 120000,
        metricUnit: 'ms',
        contextId: 'system',
        timestamp: new Date(now.getTime() - 24 * 60 * 60 * 1000),
      },
      {
        metricType: 'memory_usage',
        metricValue: 256,
        metricUnit: 'MB',
        contextId: 'system',
        timestamp: new Date(now.getTime() - 60 * 60 * 1000), // 1 hour ago
      },
      {
        metricType: 'daily_cost',
        metricValue: 0.33,
        metricUnit: 'USD',
        contextId: 'system',
        timestamp: now,
      },
    ];

    for (const metric of performanceMetrics) {
      await prisma.performanceMetric.create({
        data: metric,
      });
    }

    // Create initial audit log entry
    console.log('📝 Creating initial audit log...');
    await prisma.auditLog.create({
      data: {
        action: 'database_seeded',
        entityType: 'system',
        entityId: 'initial_seed',
        details: JSON.stringify({
          terminologyEntries: terminologyEntries.length,
          cacheEntries: cacheEntries.length,
          configEntries: systemConfigs.length,
          performanceMetrics: performanceMetrics.length,
        }),
        timestamp: now,
      },
    });

    console.log('✅ Database seeding completed successfully!');
    console.log(`   - ${systemConfigs.length} system configuration entries`);
    console.log(`   - ${terminologyEntries.length} terminology entries`);
    console.log(`   - ${cacheEntries.length} translation cache entries`);
    console.log(`   - ${performanceMetrics.length} performance metrics`);

  } catch (error) {
    console.error('❌ Database seeding failed:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Run seeding if called directly
if (require.main === module) {
  seedDatabase()
    .then(() => {
      console.log('🎉 Seeding process completed');
      process.exit(0);
    })
    .catch((error) => {
      console.error('💥 Seeding process failed:', error);
      process.exit(1);
    });
}

module.exports = { seedDatabase };