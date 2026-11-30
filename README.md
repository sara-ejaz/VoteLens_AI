# VoteLens AI

**Know the candidate. Examine the evidence.**

VoteLens AI is an AI-powered civic research platform that helps Pakistani citizens explore political candidates through structured information, traceable public sources and transparent evidence labels.

> Built for **National Hackathon 2026: AWS Student Builder Group COMSATS Sahiwal × ILC × Devsinc**. Track 3: Health, Education & Social Impact.

---

## The problem

Before an election, information about a candidate is scattered across Election Commission filings, assembly websites, court reporting, news archives and highly partisan social media. Asset declarations and the current status of legal cases are hard to find and easy to misrepresent. Most voters, especially first-time and young voters, don't have time to dig through all of it, so they rely on forwarded messages and party messaging.

## The solution

Type a candidate's name (and optionally a province or region). VoteLens AI:

1. **Retrieves public web sources** with Tavily, running a general search plus a search restricted to official Pakistani domains (ECP, National Assembly, Supreme Court, provincial assemblies).
2. **Extracts structured claims** with Google Gemini, using **only** the retrieved source text and a strict JSON schema.
3. **Links every claim to the source it came from**. Claims that reference a source that was not retrieved are discarded.
4. **Labels claims carefully**: promise vs. policy vs. documented record; legal claims carry an explicit status (Allegation, Under Investigation, Charged, Pending, Convicted, Acquitted, Dismissed, Appealed, Overturned, Unable to Verify).

It never ranks candidates and never recommends how to vote.

## Features

| Feature | Status |
|---|---|
| Live candidate research by name with optional region | ✅ Working |
| Eight report categories: identity, education, political history, documented achievements, legal history, disclosed assets, promises & manifesto, issue focus | ✅ Working |
| Every claim linked to a retrieved source (title, publisher, date, link) | ✅ Working |
| Official vs. unclassified source badges; official sources ranked first | ✅ Working |
| Legal status labels with "status as of" date and an outdated-status warning | ✅ Working |
| Graceful degradation: if AI extraction fails, retrieved sources are still shown and no claims are invented | ✅ Working |
| Staged progress indicator during research | ✅ Working |
| English / Urdu interface (RTL) | 🟡 Interface text only; research results stay in English |
| Rate limiting on the research endpoint | ✅ Working |
| Persistent storage, accounts, side-by-side comparison | ❌ Not implemented (out of scope) |
| Photo-based identification | ❌ Intentionally not offered (privacy) |

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 8, React Router 7, Tailwind CSS 3 + custom CSS, lucide-react icons |
| Backend | Node.js (ES modules), Express 4, multer, cors, dotenv |
| Web retrieval | [Tavily Search API](https://tavily.com) (advanced depth, raw content) |
| AI extraction | Google Gemini (`generateContent` with `responseJsonSchema`) |
| Storage | In-memory, time-limited report store (default 15 minutes, capped size) |
| Testing | Node.js built-in test runner (`node --test`), with mocked providers |
| Hosting target | AWS Amplify Hosting (frontend) + AWS App Runner (backend) |

## Architecture

```mermaid
flowchart LR
  U[Browser] --> FE[React SPA<br/>AWS Amplify Hosting]
  FE -->|POST /api/research/candidates| API[Express API<br/>AWS App Runner]
  API --> RL[Rate limit + validation]
  RL --> CR[Candidate research service]
  CR -->|2 parallel searches:<br/>general + official domains| T[(Tavily Search API)]
  CR -->|up to 12 sources| G[(Google Gemini<br/>JSON-schema extraction)]
  G --> N[Normalize: drop claims without a<br/>retrieved source, apply legal labels]
  N --> S[(In-memory store<br/>TTL 15 min)]
  S --> API --> FE
```

## How research works

1. The request is validated (name 2–120 characters, region ≤ 100 characters) and rate limited per client IP.
2. Two Tavily searches run in parallel. If one fails, the other's results are still used.
3. Results are de-duplicated by URL, restricted to public HTTPS URLs, ranked official first, and trimmed to 12 sources (each at most 12,000 characters).
4. Gemini receives the sources and a prompt that forbids prior knowledge and inference, requires a `sourceId` for every claim, and defines the allowed legal statuses.
5. Claims are normalized. Any claim whose `sourceId` was not retrieved is dropped, duplicates are removed, unknown legal statuses become `Unable to Verify`, and every legal claim carries `allegationIsProvenFact: false`.
6. The report is stored in memory under a random ID and returned to the browser.

If Gemini fails, times out or is rate limited, the report is returned with its sources and **empty** claim lists, never with fallback or invented content.

## Getting started

### Prerequisites

- Node.js 18.17 or newer (20+ recommended)
- A Tavily API key and a Google Gemini API key

### Backend setup

```bash
cd backend
npm install
cp .env.example .env      # then fill in WEB_SEARCH_API_KEY and AI_EXTRACTION_API_KEY
npm start                 # http://localhost:3002
npm test                  # runs the test suite with mocked providers (no API calls)
```

### Frontend setup

```bash
cd frontend
npm install
cp .env.example .env      # optional locally; defaults to http://localhost:3002 in dev
npm run dev               # http://localhost:5173
npm run build             # production build to frontend/dist
```

## Environment variables

### Backend (`backend/.env`, server-side only)

| Variable | Secret | Default / example | Purpose |
|---|---|---|---|
| `PORT` | No | `3002` | HTTP port |
| `FRONTEND_ORIGINS` | No | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated CORS allowlist (your deployed frontend URL in production) |
| `WEB_SEARCH_PROVIDER` | No | `tavily` | Must be `tavily` |
| `WEB_SEARCH_API_URL` | No | `https://api.tavily.com/search` | Tavily endpoint |
| `WEB_SEARCH_API_KEY` | **Yes** | — | Tavily API key |
| `AI_EXTRACTION_PROVIDER` | No | `gemini` | Must be `gemini` |
| `AI_EXTRACTION_API_URL` | No | `https://generativelanguage.googleapis.com/v1beta/models` | Gemini endpoint |
| `AI_EXTRACTION_API_KEY` | **Yes** | — | Gemini API key |
| `AI_EXTRACTION_MODEL` | No | see `.env.example` | Gemini model ID |
| `REQUEST_TIMEOUT_MS` | No | `12000` | Per-provider-request timeout |
| `RESEARCH_TTL_SECONDS` | No | `900` | How long reports stay in memory |
| `MAX_STORED_REPORTS` | No | `500` | Memory cap; oldest reports are evicted |
| `RESEARCH_RATE_LIMIT_MAX` | No | `6` | Research requests per window per IP |
| `RESEARCH_RATE_LIMIT_WINDOW_MS` | No | `60000` | Rate-limit window |
| `TRUST_PROXY` | No | `0` | Set to `1` behind App Runner so rate limiting sees the real client IP |
| `MAX_UPLOAD_BYTES` | No | `8388608` | Reference-image upload limit |
| `SECONDARY_SOURCES_JSON` | No | `[]` | Optional JSON array of reviewed publishers `{id,name,url}` |
| `IMAGE_SEARCH_*` | — | empty | Reserved; no image provider is implemented |

### Frontend (`frontend/.env`, **public**, bundled into browser JavaScript)

| Variable | Secret | Example | Purpose |
|---|---|---|---|
| `VITE_API_BASE_URL` | No (public) | `https://xxxxx.awsapprunner.com` | Backend base URL, no trailing slash |

Never put API keys in `VITE_` variables.

## API endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/health` | Health check: `{ status: "ok" }` |
| `POST` | `/api/research/candidates` | Body `{ "candidateName": "…", "region": "Punjab" \| null }`. Runs research and returns the full report including `researchId`. Rate limited. |
| `POST` | `/api/research/compare` | Body `{ "candidateA": { "candidateName": "…", "region": "Punjab" \| null }, "candidateB": { … } }`. Researches both politicians independently with the same pipeline and returns both reports side by side, per-category coverage, possibly-outdated flags, and an AI comparison whose every statement cites findings for both politicians. `region` must be a Pakistan province/territory. The same person twice is rejected (`SAME_CANDIDATE`). If one side fails, the response is `comparisonStatus: "incomplete"` with no AI analysis; if both fail, `502 COMPARISON_RESEARCH_FAILED`. Shares the research rate limit and counts as 2 requests. |
| `GET` | `/api/research/:researchId` | Fetch a stored report (until it expires) |
| `GET` | `/api/research/:researchId/legal-history` | Legal-history claims |
| `GET` | `/api/research/:researchId/political-history` | Political-history claims |
| `GET` | `/api/research/:researchId/political-focus` | Issue-focus claims |
| `GET` | `/api/research/:researchId/public-records` | Disclosed-asset claims |
| `GET` | `/api/research/:researchId/evidence` | Retrieved source list |
| `GET` | `/api/providers/status` | Which providers are configured (never returns keys) |
| `GET` | `/api/sources/status` | Configured official source registry |
| `POST` | `/api/research/reference-image` | Validates an uploaded image's type and signature, then deletes it. **Not** used for identification. |

Errors use a consistent shape: `{ "error": "message", "code": "ERROR_CODE" }`. Internal errors return a generic message without stack traces.

## Limitations

- **Source-linked does not mean verified.** A link shows where a statement came from, not that it is true, complete or current.
- Search coverage is not exhaustive, and absence from retrieved sources proves nothing.
- Sources include unclassified web pages, which can be biased, outdated or wrong. They are badged as *Unclassified web source*.
- Legal statuses reflect what one source reported at its publication date. Cases may since have been appealed, overturned or dismissed.
- The AI may misread sources or confuse people with similar names.
- Reports live in server memory only. They are lost on restart and are not shared across multiple instances.
- AI output is in English even when the interface is in Urdu.
- Research takes roughly 10–25 seconds per request.
- Comparisons never rank politicians or declare a winner. AI comparison statements must cite findings for both politicians; uncited statements and verdict language are discarded. Categories without findings for both are shown as not compared.
- Freshness flags rely on source dates, which Tavily often omits; undated claims are labelled "Date unknown · may be outdated". A successful research result is reused by comparisons for the same name and province while it remains in memory (about 15 minutes).

## Security & privacy

- API keys stay on the server and are read from environment variables. `.env` files are git-ignored, and the provider-status endpoints are tested never to return credentials.
- CORS is restricted to an explicit allowlist of frontend origins.
- The paid research endpoint is rate limited per IP (default 6 requests per minute).
- Input is validated; only public HTTPS source URLs are accepted; logs contain no keys or prompts.
- No accounts and no database. Reports expire from memory after about 15 minutes.
- Uploaded images are checked against their declared type and **deleted immediately**. VoteLens AI deliberately does not perform face recognition.

## Screenshots

_Add screenshots before submission:_

- `docs/screenshots/home.png`: Home page
- `docs/screenshots/progress.png`: Research in progress
- `docs/screenshots/report.png`: Report summary and sections
- `docs/screenshots/legal.png`: Legal history with status labels
- `docs/screenshots/methodology.png`: Methodology

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) for step-by-step AWS Amplify Hosting (frontend) and AWS App Runner (backend) instructions.

Live demo: _add URL after deployment_

## Hackathon

- **Event:** National Hackathon 2026, AWS Student Builder Group COMSATS Sahiwal × ILC × Devsinc
- **Track:** Health, Education & Social Impact
- **Demo video:** _add YouTube/Vimeo link_

## License

MIT. See [LICENSE](LICENSE).
