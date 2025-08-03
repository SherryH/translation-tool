# Multi-Agent Translation System - Project Context

## Project Overview
Building a multi-agent translation system for PDF documents (20-30 pages) focusing on English ↔ Traditional Chinese translation, with future expansion to Arabic and Turkish.

**Target Content**: News articles and activity records
**Usage Pattern**: Personal tool, batch processing, low volume (~12-30 documents/hour)
**Budget Constraint**: <$10/month API costs

## Project Guidelines
- Always proactively tell me the information needed from me before starting a new Phase. e.g. API keys, or test sample
- Compact memory before starting each Phase

## Current Status

### ✅ Phase 1 - Foundation Setup (COMPLETED)
- Next.js 14 with TypeScript strict mode ✅
- SQLite database with Prisma schema ✅
- PDF processing and agent orchestration ✅
- Google Translate API integration ✅
- Build validation passed ✅

### ✅ Phase 2 - Translation Memory System (COMPLETED)
- Three-tier caching system (exact/fuzzy/terminology) ✅
- Fuzzy matching algorithms (85% threshold) ✅
- Embedding-based similarity search ✅
- Cache optimization strategies ✅
- Translation service integration ✅
- Build validation passed ✅

### **Phase 3: API Integration Testing** (NEXT)
**Requirements needed from user before starting**:
- Google Translate API key in .env.local
- Optional: DeepL API key for backup
- Test PDF file (5-10 pages, English content)

## Technology Stack
- **Framework**: Next.js 14 + TypeScript strict mode
- **Database**: SQLite with Prisma ORM
- **Translation**: Google Translate API (primary), DeepL (backup)
- **Agents**: Claude Code Task tool integration

## Development Commands
- `npm run build` - Build validation
- `npm run dev` - Development server
- `npm run db:push` - Apply schema changes
- `npm run db:seed` - Populate test data (optional)

## Implementation Notes
- Translation memory: SHA256 exact matching + Levenshtein fuzzy matching
- Rate limiting: Token bucket algorithm
- Error handling: Circuit breaker pattern with exponential backoff
- Cost tracking: Character-based estimation with budget alerts

## Testing Guidelines
- Before implementing tests, check whether all of the code logics have been implemented according to plan

## Session Context
- **Status**: Phase 2 completed, ready for Phase 3
- **Build**: All TypeScript errors resolved
- **Next**: Waiting for API keys and test PDF

## Git Configuration
- Use `/usr/bin/git` when using git command

*Detailed implementation notes, debugging info, and complete phase documentation available in SESSION_CONTEXT.md*