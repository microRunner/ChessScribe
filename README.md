# ♟️ ChessScribe

**Turn handwritten chess scoresheets into clean, Lichess-ready PGN—in seconds.**

🚀 **Live App:** **[https://chessscribe-570480688616.europe-west1.run.app](https://chessscribe-570480688616.europe-west1.run.app)** · 📖 **[User Guide](./docs/USER_GUIDE.md)**
*(Photo scanning is protected by an Access PIN to keep API costs under control—if you'd like to try it, email the author at [rahilgupta017@gmail.com](mailto:rahilgupta017@gmail.com) for a PIN! You can also try the **Paste Raw / Noisy Moves** tab immediately with no PIN required.)*

Snap a photo of your paper scoresheet after an over-the-board game, let ChessScribe read the handwriting and validate every single move against real chess rules, visually resolve any rare ambiguities with a single click, and export a 100% legal PGN ready for Lichess or Chess.com.

![ChessScribe interactive review workspace showing colored candidate arrows, move list, and original scoresheet side-by-side](docs/screenshots/hitl-workspace.png)

---

## The Problem

If you play over-the-board tournaments—or have a kid playing junior tournaments—you end up with stacks of handwritten paper scoresheets. Getting those games onto **Lichess** to analyze your mistakes is painful:

- **Ambiguous shorthand:** Players routinely write `Nf3` when *two* knights can reach `f3`, or write disambiguators backwards (`bNd2`, `8Rxg5`).
- **Time-trouble mistakes:** Someone writes `e4` when they actually played `e6`, drops a capture `x` or check `+`, or crosses out a move and squeezes the real one into the margin.
- **Messy handwriting:** `e5` looks like `e9`, `Qg3` looks like `2g3`, `Ng6` looks like `N96`.

### Why Pure AI Alone Fails

If you simply upload a scoresheet photo to a chatbot and ask for a PGN, it almost always breaks partway through. **LLMs are great at reading messy handwriting, but bad at tracking a real chessboard**—they routinely hallucinate illegal moves or lose track of where pieces are by move 15.

---

## How ChessScribe Solves It

Instead of asking AI to do everything, ChessScribe splits the job into three parts—giving each part to what does it best:

1. **AI just reads the ink**
   Gemini Vision looks at your photo (1, 2, or 3-column tournament sheets, single or multi-page) and transcribes *only what the ink looks like*—including alternative visual guesses when handwriting is unclear. It is explicitly told **never to guess chess rules**.
2. **A real chess rules engine solves the puzzle**
   A deterministic chess engine (`chess.js`) searches legal game paths across the entire sheet. If move 9 is ambiguous or misread, **moves 10, 11, and 12 automatically prove what move 9 must have been**—quietly repairing typos, missing `+`/`x` symbols, and unreadable cells in milliseconds.
3. **Visual Human-in-the-Loop (HITL) for the rare remaining ties**
   Whenever two legal moves genuinely both fit the rest of the game (or a player wrote something illegal), ChessScribe doesn't guess silently or dump a broken PGN on you. It jumps straight to that move, draws **color-coded arrows on the board** for only the options that keep the game legal, and lets you click an option (or drag any piece on the board). The moment you pick, the rest of the game **recalculates live**—and often clears later ambiguities automatically.

---

## See It in Action

From a real Under-8 junior tournament scoresheet—complete with crossed-out moves, `e9` for `e5`, `bNd2` for `Nbd2`, `8Rxg5` for `R8xg5`, and an illegal `18. Bd6`—straight into an interactive board with **79 moves solved cleanly**, **17 auto-repaired**, and **just 3 quick visual clicks** to finish a 50-move game:

| 1. Snap a Photo of the Handwritten Sheet | 2. Visually Resolve Only the Red Ambiguities |
| :---: | :---: |
| <img src="docs/screenshots/scoresheet-sample.jpg" alt="Handwritten junior chess tournament scoresheet" width="320" /> | <img src="docs/screenshots/hitl-workspace.png" alt="ChessScribe visual HITL review with colored arrows" width="620" /> |

---

## Highlights

- **Built for real scoresheets:** Handles 1, 2, or 3-column sheets, multi-page games, crossed-out moves, circled results, and direct **Take Photo** capture on mobile.
- **Zero-noise review:** Auto-repaired moves stay subtly marked (overridable anytime), while the review stepper focuses **only on true ambiguities**.
- **Hover-to-preview & live re-solve:** Color-matched buttons sync with board arrows; picking a move recalculates downstream moves in milliseconds and auto-scrolls the move list.
- **Lichess-ready export:** Editable PGN headers (`White`, `Black`, `Event`, `Date`, `Result`), one-click **Copy PGN**, **Download `.pgn`**, and full visual game replay.
- **Paste Raw Moves mode:** Test or repair noisy move text right in your browser with no API key required.
- **Safe for public hosting:** Optional Access PIN (`APP_ACCESS_CODE`, remembered per device) and built-in per-IP rate limiting.

---

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install --legacy-peer-deps
   ```
2. **Add your Gemini API key** (from [Google AI Studio](https://aistudio.google.com/apikey)) to `.env.local`:
   ```bash
   cp .env.local.example .env.local
   # edit .env.local and set GEMINI_API_KEY=...
   ```
   *(Or skip this step and use the **Paste Raw / Noisy Moves** tab to try the chess solver without an API key.)*
3. **Run locally:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).
4. **Run tests:**
   ```bash
   npm test
   ```

---

## Deploy to Google Cloud Run

ChessScribe ships with a production standalone [Dockerfile](./Dockerfile) configured for Cloud Run (port `8080`).

1. Open **Cloud Run → Create Service** in your Google Cloud project.
2. Select **Continuously deploy from a repository** and connect your GitHub repo (`main` branch, **Dockerfile**).
3. Under **Variables & Secrets**, set:
   - `GEMINI_API_KEY` — your Gemini API key
   - `APP_ACCESS_CODE` *(recommended)* — a PIN to protect your public URL
4. Click **Create**—every future `git push` to `main` builds and deploys automatically.

For step-by-step usage, photo tips, and Lichess import instructions, see the [User Guide](./docs/USER_GUIDE.md). For the full technical architecture, beam-search cost model, and roadmap, see [DESIGN.md](./DESIGN.md).
