# Deploying VoteLens AI on AWS

- **Backend:** AWS App Runner, built from source in the GitHub repo (`backend/` folder).
- **Frontend:** AWS Amplify Hosting (`frontend/` folder, using `amplify.yml` at the repo root).
- **External providers:** Tavily and Google Gemini. Their keys live **only** in App Runner.

Do it in this order. CORS needs the frontend URL, and the frontend needs the backend URL, so the backend is deployed first and then updated once.

---

## Step 0: Push the repository to GitHub

See the "GitHub publishing" commands in the project notes. Confirm on github.com that **`backend/.env` is NOT in the repository**.

## Step 1: Backend on AWS App Runner

1. Open **AWS Console → App Runner** and pick a region (for example `ap-south-1`, Mumbai, the closest to Pakistan). Click **Create service**.
2. **Source**
   - Repository type: **Source code repository**
   - Provider: **GitHub** → *Add new* → authorize the AWS Connector for GitHub → select your repository
   - Branch: `main`
   - **Source directory: `/backend`**
   - Deployment trigger: **Automatic** (redeploys on every push)
3. **Configure build** → *Configure all settings here*
   - Runtime: **Nodejs 22** (or the newest Node.js runtime listed; it must be 18 or newer)
   - Build command: `npm ci --omit=dev`
   - Start command: `npm start`
   - Port: `8080`
4. **Configure service**
   - Service name: `votelens-api`
   - Virtual CPU / memory: **1 vCPU / 2 GB** is plenty
   - **Environment variables** (*Add environment variable*, plain text):

     | Key | Value | Secret? |
     |---|---|---|
     | `PORT` | `8080` | no |
     | `NODE_ENV` | `production` | no |
     | `TRUST_PROXY` | `1` | no |
     | `FRONTEND_ORIGINS` | `http://localhost:5173` (temporary; updated in Step 3) | no |
     | `WEB_SEARCH_PROVIDER` | `tavily` | no |
     | `WEB_SEARCH_API_URL` | `https://api.tavily.com/search` | no |
     | `WEB_SEARCH_API_KEY` | *your Tavily key* | **YES** |
     | `AI_EXTRACTION_PROVIDER` | `gemini` | no |
     | `AI_EXTRACTION_API_URL` | `https://generativelanguage.googleapis.com/v1beta/models` | no |
     | `AI_EXTRACTION_API_KEY` | *your Gemini key* | **YES** |
     | `AI_EXTRACTION_MODEL` | *same model ID as in your local `.env`* | no |
     | `REQUEST_TIMEOUT_MS` | `20000` | no |
     | `RESEARCH_RATE_LIMIT_MAX` | `6` | no |

     Optional, and more secure: store the two keys in **AWS Secrets Manager** and add them under *Environment variables → Reference a secret*. The App Runner instance role then needs `secretsmanager:GetSecretValue`.
   - **Health check**: Protocol **HTTP**, Path **`/api/health`**, Interval 10 s, Timeout 5 s
   - Auto scaling: you can lower the maximum to **1 instance**. Reports and rate-limit counters are in memory, so one instance keeps the behaviour consistent.
5. **Create & deploy**. The first build takes about 5 minutes.
6. **Verify** using the *Default domain* (`https://xxxxxxxx.<region>.awsapprunner.com`):
   - `https://<default-domain>/api/health` should return `{"status":"ok",...}`
   - `https://<default-domain>/api/providers/status` should show `webSearch.configured: true` and `structuredExtraction.configured: true`
   - If the deploy fails, check **Logs → Deployment logs**, then **Application logs**.

Copy the default domain URL. You need it in Step 2.

## Step 2: Frontend on AWS Amplify Hosting

1. Open **AWS Console → AWS Amplify** → **Create new app** → **GitHub** → authorize → select the repository and branch `main`.
2. Tick **"My app is a monorepo"** and set **root directory: `frontend`**.
3. Build settings: Amplify detects `amplify.yml` at the repository root (`appRoot: frontend`, `npm ci`, `npm run build`, output `dist`). Leave it as is.
4. **Advanced settings → Environment variables**:

   | Key | Value | Secret? |
   |---|---|---|
   | `VITE_API_BASE_URL` | `https://<app-runner-default-domain>` (no trailing slash) | no, it is public |

   Do **not** add the Tavily or Gemini keys here.
5. **Save and deploy**. It takes about 3 minutes.
6. **SPA routing** (required so `/research` and `/methodology` work when reloaded): **Hosting → Rewrites and redirects → Manage redirects → Add rewrite**
   - Source address: `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>`
   - Target address: `/index.html`
   - Type: **200 (Rewrite)**
   - Save.
7. Copy the Amplify URL (`https://main.xxxxxxxx.amplifyapp.com`).

## Step 3: Connect CORS

1. App Runner → `votelens-api` → **Configuration → Configure service → Environment variables**.
2. Set `FRONTEND_ORIGINS` to the exact Amplify URL with no trailing slash, for example `https://main.d1abc234.amplifyapp.com`. To also allow local development, add it after a comma: `https://main.d1abc234.amplifyapp.com,http://localhost:5173`.
3. **Save changes**. App Runner redeploys in about 3 minutes.

## Step 4: Verify end to end

1. Open the Amplify URL, run one search, and confirm the progress steps appear, followed by a report with sources.
2. Open `https://<amplify-url>/methodology` directly and reload. The page should load (this tests the SPA rewrite).
3. In the browser DevTools Network tab, the request should go to `…awsapprunner.com/api/research/candidates` and return **200**.
4. If you see a CORS error, `FRONTEND_ORIGINS` doesn't exactly match the Amplify origin (check `https`, no trailing slash).
5. If you see "research service URL is not configured", `VITE_API_BASE_URL` was missing at build time. Add it, then **Redeploy this version** in Amplify.

## Cost notes

- App Runner bills for provisioned instances while the service is running. **Pause** the service after judging to stop most of the cost.
- Amplify Hosting is effectively free at demo traffic.
- Set an **AWS Budgets** alert (for example $10) before the demo.
- Tavily and Gemini usage is billed by those providers. The rate limit protects your quota during judging.
