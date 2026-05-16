# Log Analyzer Agent

AI-powered log analysis and diagnosis tool with streaming results. Parses multi-format logs, classifies by severity and category, identifies root causes, and provides actionable fix suggestions. Built on EdgeOne Pages with deepagents framework.

## Features

- **Multi-Format Parsing** — Nginx access logs, JSON structured logs, syslog/application logs
- **Intelligent Classification** — Severity (1-5) and category (database/network/auth/performance/general)
- **AI Diagnosis** — Root cause analysis + step-by-step fix suggestions for each error
- **Health Assessment** — Overall system health status (healthy/warning/degraded/critical)
- **Real-time Streaming** — SSE with tool-by-tool progress visibility
- **Example Logs** — One-click sample covering all error patterns
- **Persistent History** — Analysis results archived to Blob storage
- **i18n** — Chinese and English interface

## Tech Stack

| Layer | Technology | Notes |
|-------|-----------|-------|
| Frontend | Next.js 16 + React 19 | App Router, Turbopack |
| Styling | Tailwind CSS 3.4 | shadcn-style components |
| Agent Framework | deepagents 1.9+ | 4-tool chain with middleware |
| LLM Integration | LangChain.js (`@langchain/openai`) | ChatOpenAI direct |
| Storage | `@edgeone/pages-blob` | Analysis history persistence |
| Platform | EdgeOne Pages | Cloud Functions, Memory API |
| Language | TypeScript 5.6 | ESM modules |

## Architecture

```
┌─────────── Frontend ──────────────────────────────────┐
│  LogInput (paste/drop/example) → CustomEvent          │
│  AnalysisPanel (SSE consumer) → renders:              │
│    ├─ StatCards (total, errors, warnings, info)       │
│    ├─ Severity Distribution (stacked bar)             │
│    ├─ Category Breakdown (badges)                     │
│    ├─ Top Errors (table)                              │
│    ├─ Diagnosis Cards (root cause + fix suggestions)  │
│    └─ AI Summary (text)                               │
└───────────────────────────────────────────────────────┘

┌─────────── Backend (agents/) ─────────────────────────┐
│  /analyze — deepagents streaming agent                │
│    Tool 1: parse_logs → structured entries            │
│    Tool 2: classify_entries → severity + category     │
│    Tool 3: generate_report → stats + top errors       │
│    Tool 4: diagnose_errors → root cause + fix         │
│                                                       │
│  /classify — Fast regex classifier (no AI)            │
│  /history  — Analysis archive (Blob CRUD)             │
│  /health   — Health check                             │
│  /stop     — Cancel active analysis                   │
│  /test     — Model connectivity test                  │
└───────────────────────────────────────────────────────┘
```

## deepagents Features Used

| Feature | Purpose |
|---------|---------|
| `createDeepAgent()` | Orchestrates 4-tool analysis pipeline |
| Tool Calling (Zod schemas) | Type-safe tool definitions with structured I/O |
| `modelRetryMiddleware` | Auto-retry on model failures (max 3) |
| `modelCallLimitMiddleware` | Prevent infinite loops (max 30 rounds) |
| `toolRetryMiddleware` | Retry failed tools (max 2 per tool) |
| `toolCallLimitMiddleware` | Per-tool call limits (3-5 per tool) |
| `streamMode: 'messages'` | Real-time tool_call → tool_result → ai_response |

## EdgeOne Pages Features Used

| Feature | Purpose |
|---------|---------|
| `context.store` (Memory API) | Save log input + analysis report per conversation |
| `context.conversation_id` | Associate analysis with session |
| `@edgeone/pages-blob` | Archive completed analyses for history |
| Cloud Functions | Each agent file auto-maps to HTTP endpoint |

## Analysis Pipeline

```
User pastes logs
  → POST /analyze (SSE stream)
  → Tool 1: parse_logs
     Regex-based multi-format parser (nginx/JSON/syslog)
     Output: { entries: [...], total: N }
  → Tool 2: classify_entries
     Keyword matching for category + level→severity mapping
     Output: { entries: [...classified], summary: {...} }
  → Tool 3: generate_report
     Statistics computation (severity dist, category breakdown, top errors)
     Output: { summary, severityDistribution, categoryBreakdown, topErrors }
  → Tool 4: diagnose_errors
     Pattern-matched root cause analysis + fix suggestions
     Output: { diagnoses: [...], healthStatus, summary }
  → AI text summary
  → [DONE]
```

## Diagnosis Coverage

| Pattern | Root Cause | Example |
|---------|-----------|---------|
| Connection pool exhausted | All DB connections in use | `max connections (100) reached` |
| Replication lag | Replica falling behind primary | `lag: 12.4s (threshold: 5s)` |
| DNS timeout | DNS server overload | `DNS resolution timeout` |
| Socket reset | Remote peer closed connection | `connection reset by peer` |
| Redis unreachable | Node crash or network partition | `cluster node unreachable` |
| Token expired | Normal TTL or clock skew | `Authentication token expired` |
| OOM killed | Memory leak or insufficient allocation | `OOM killer invoked` |
| Slow query | Missing indexes or contention | `took 3.2s` |
| Data corruption | Hardware failure or interrupted write | `checksum mismatch` |

## Quick Start

```bash
# Install dependencies
npm install

# Copy environment variables
cp .env.example .env
# Edit .env with your AI Gateway credentials

# Start development
rm -rf .edgeone/agent-node && edgeone dev
```

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `AI_GATEWAY_API_KEY` | Yes | AI Gateway API key |
| `AI_GATEWAY_BASE_URL` | Yes | AI Gateway base URL |
| `AI_MODEL` | No | Model name (default: `@Pages/deepseek-v4-flash`) |
| `BLOB_PROJECT_ID` | No | Blob project ID (auto-injected on Pages; set manually for local dev) |
| `BLOB_TOKEN` | No | Blob token (auto-injected on Pages; set manually for local dev) |

> **Local Blob access**: Add `BLOB_PROJECT_ID` and `BLOB_TOKEN` to your `.env` file to enable analysis history persistence in local development. These are auto-injected when deployed to EdgeOne Pages.

## Project Structure

```
log-organizer-edgeone/
├── agents/
│   ├── _shared.ts       # Model init (ChatOpenAI), logger, helpers
│   ├── analyze.ts       # Main agent: 4-tool pipeline with deepagents
│   ├── classify.ts      # Fast regex classifier (no AI)
│   ├── history.ts       # Analysis history CRUD (Blob)
│   ├── health.ts        # Health check
│   ├── stop.ts          # Cancel active analysis
│   └── test.ts          # Model connectivity test
├── app/
│   ├── page.tsx         # Main dashboard
│   ├── layout.tsx       # Root layout with i18n
│   ├── globals.css
│   └── components/
│       ├── analysis-panel.tsx  # SSE consumer + results renderer
│       ├── log-input.tsx       # Input form + file drop + example
│       ├── error-list.tsx      # Error table
│       └── stat-card.tsx       # Metric cards
├── components/ui/       # Shared UI primitives
├── lib/
│   ├── i18n.tsx         # Chinese/English translations
│   └── utils.ts
├── edgeone.json         # EdgeOne deployment config
├── .env.example
└── package.json
```

## Development Notes

- **After modifying agents/**: Always run `rm -rf .edgeone/agent-node && edgeone dev`
- **Blob storage**: Only available on EdgeOne Pages (or with BLOB_PROJECT_ID + BLOB_TOKEN)
- **Model choice**: `@Pages/deepseek-v4-flash` recommended. No `temperature` parameter.
- **deepagents built-in tools**: System prompt explicitly forbids `ls`, `read_file`, etc. to prevent interference

## Deployment

```bash
edgeone deploy
```

All platform features (Memory, Blob, Observability) are automatically available after deployment.

## License

MIT
