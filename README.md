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
