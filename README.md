# ChessScribe

Convert handwritten chess scoresheets into validated, Lichess-compatible PGN files using **Gemini Vision** (pure visual transcription) + a **deterministic `chess.js` weighted beam-search solver** + an **interactive visual disambiguation UI**.

See [DESIGN.md](./DESIGN.md) for the full architecture.

## Quick Start

1. Install dependencies:
   ```bash
   npm install --legacy-peer-deps
   ```
2. Add your Gemini API key (free from [Google AI Studio](https://aistudio.google.com/apikey)) to `.env.local`:
   ```bash
   cp .env.local.example .env.local
   # edit .env.local and set GEMINI_API_KEY=...
   ```
   *(You can also test the solver without an API key using the **Paste Raw / Noisy Moves** tab.)*
3. Start the dev server:
   ```bash
   npm run dev
   ```
4. Open [http://localhost:3000](http://localhost:3000).

## Tests

```bash
npm test
```

## Deploy to Google Cloud Run

ChessScribe includes a standalone Next.js production [Dockerfile](./Dockerfile) configured for Cloud Run (port `8080`).

### Option A: Continuous Deploy from GitHub (Cloud Run Console)
1. Open **Cloud Run → Create Service** in your GCP project.
2. Select **Continuously deploy from a repository** and connect `microRunner/ChessScribe` (`main` branch, **Dockerfile**).
3. Under **Variables & Secrets**, add `GEMINI_API_KEY`.
4. Choose **Allow unauthenticated invocations** for a public URL (or require authentication for private use) and click **Create**.

### Option B: CLI Deploy (`gcloud`)
```bash
gcloud auth login
gcloud config set project chess-analyzer-497918
gcloud run deploy chessscribe \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars GEMINI_API_KEY=YOUR_KEY
```
