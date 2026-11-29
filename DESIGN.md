# ChessScribe — Design Document

## 1. Overview & Problem Statement

Chess players routinely record tournament and casual games on handwritten paper scoresheets. Converting those sheets into clean, **Lichess-compatible PGN** files is tedious and error-prone because:

- **Ambiguous notation:** Players often write `Nf3` when two knights can legally move to `f3`.
- **Player mistakes:** Players occasionally write an illegal or wrong move (e.g., writing `e4` when they actually played `e6`, omitting `x` for captures or `+` for checks).
- **Illegible handwriting:** The move played on the board was legal, but the ink is unreadable or crossed out.
- **LLMs alone fail at chess legality:** Vision/language models frequently hallucinate illegal moves or lose track of board state after a few plies.

### Core Architectural Principle

**Decouple visual reading from chess legality:**
1. **Multimodal VLM (Gemini Vision API)** does *pure visual transcription*—reading handwritten cells into structured move candidates with confidence scores, without guessing chess rules.
2. **Deterministic Chess Solver (`chess.js`)** runs a *weighted beam search* over legal move trees to resolve ambiguities, repair typos, and use later moves (e.g., moves 10–12) to deduce earlier ambiguous/illegible moves (e.g., move 9).
3. **Human-in-the-Loop Visual UI** surfaces any remaining ties or low-confidence repairs on an interactive chessboard so the user can pick the right move and immediately re-solve downstream moves.

---

## 2. Scope & Product Decisions (v1)

| Dimension | v1 Decision |
| :--- | :--- |
| **Platform** | Responsive web app (phone browser + desktop) |
| **State & Auth** | Stateless (no login, no database); optional `localStorage` recent games |
| **Input** | 1 or multiple photo pages (including 2-column tournament scoresheets), standard English SAN, auto-extracted headers (`White`, `Black`, `Event`, `Date`, `Result`) |
| **Vision / OCR** | Server-side Gemini Vision API returning structured JSON (top-k visual candidates + confidence per ply). Default model **`gemini-4-hydrogen`** (default thinking) with **`gemini-4-neon`** fallback; user-selectable in the UI (`gemini-4-hydrogen`, `gemini-4-neon`, `gemini-3.8-flash`, `gemini-3.5-flash`). Same-model retry before fallback if a response contains fewer than 2 plies |
| **Solver** | Client-side TypeScript (`chess.js`) weighted beam search with fuzzy SAN matching (no Stockfish in v1) |
| **Review & Replay UI** | Interactive chessboard (`react-chessboard`) with candidate arrows + color-coded move list + zoomable scoresheet image + live downstream re-solve. **Only Red (ambiguous) moves require review** |
| **Export** | Download `.pgn` + Copy PGN (no external Lichess API calls) |
| **Hosting** | Google Cloud Run (`europe-west1`, project `chess-analyzer-497918`), continuously deployed from GitHub `main` via Cloud Build + `Dockerfile`; `GEMINI_API_KEY` set as a Cloud Run environment variable |
| **Tech Stack** | Next.js 15 (App Router, TypeScript, `output: "standalone"`), Tailwind CSS 4, `chess.js`, `react-chessboard`, `@google/genai`, `vitest` |

---

## 3. System Architecture

```mermaid
flowchart LR
    A["User (Phone / Desktop)"] -->|"1. Upload 1..N scoresheet photos"| B["Next.js Frontend"]
    B -->|"2. Compressed images (base64/multipart)"| C["POST /api/transcribe (Next.js API Route)"]
    C -->|"3. Structured Vision Prompt"| D["Gemini Vision API"]
    D -->|"4. Raw Plies + Top-k Visual Guesses + Headers (JSON)"| C
    C -->|"5. Transcription JSON"| B
    B -->|"6. Run Beam Search"| E["Client-Side Chess Solver (chess.js)"]
    E -->|"7. Solved Game + Flagged Ambiguities"| B
    B -->|"8. User locks a candidate move (prefix-resume re-solve)"| E
    B -->|"9. Download .pgn / Copy PGN"| A
```

### Why Client-Side Solver + Thin Server API?
- **Security:** The Gemini API key stays strictly server-side in `/api/transcribe`.
- **Fast feedback:** Because `chess.js` runs directly in the browser, re-solving after a user pick needs no network round-trip. Measured in tests: a clean 101-ply sheet solves in **~70ms**; a noisy 50-move sheet with alternatives on ~30% of plies takes **~600ms** initially, and re-solves after a pick in **~5–470ms** (faster the later the picked move, thanks to prefix-resume).
- **Simple deployment:** Single Next.js repo, packaged by a multi-stage `Dockerfile` and deployed to Cloud Run with one environment variable (`GEMINI_API_KEY`).

---

## 4. Stage 1: Multi-Page Ingestion & Gemini Vision Transcription

### 4.1 Upload & Preprocessing (Client-Side)
- Accept 1 or more images (`image/*`) via drag-and-drop, file picker (**Choose File(s)**), or direct rear-camera capture (**Take Photo**, using `navigator.mediaDevices.getUserMedia` with `facingMode: "environment"` and a live viewfinder modal, falling back to `<input capture="environment">` if camera permissions are denied).
- Allow users to **reorder pages** (e.g., Page 1: moves 1–40, Page 2: moves 41–75) and **rotate** sideways photos before submitting.
- Resize/compress large phone photos client-side (e.g., max 2048px on the longest edge, JPEG quality ~0.85) to keep upload fast and API latency low without losing handwriting legibility.
- Also provide a **"Paste Raw Moves"** tab so users (and developers during testing) can bypass OCR and feed raw/noisy move text directly into the solver.

### 4.2 Structured Transcription Schema
The `/api/transcribe` route sends all ordered page images to Gemini with Structured Output (JSON Schema) requesting:

```ts
export interface TranscribedScoresheet {
  headers: {
    white?: string;
    black?: string;
    event?: string;
    site?: string;
    date?: string;   // YYYY.MM.DD or raw string
    round?: string;
    result?: "1-0" | "0-1" | "1/2-1/2" | "*";
  };
  plies: TranscribedPly[];
  warnings?: string[]; // e.g., "Page 1 bottom right is blurry"
}

export interface TranscribedPly {
  plyIndex: number;        // 0-based sequential ply (0 = 1. White, 1 = 1... Black, ...)
  moveNumber: number;      // 1, 1, 2, 2, ...
  side: "w" | "b";
  raw: string;             // Primary visual reading, e.g., "Nf3", "e4", "" if blank/illegible
  alternatives: string[];  // Ranked secondary visual guesses, e.g., ["Bf3", "Ngf3"]
  confidence: number;      // 0.0 - 1.0 visual confidence
  illegible: boolean;      // True if handwriting is unreadable or heavily crossed out
  pageIndex: number;       // Which uploaded photo this move came from
}
```

### 4.3 Vision Prompting Guidelines
- Explicitly instruct Gemini:
  - Read **1, 2, or 3-column sheets** strictly in move-number order (1 White, 1 Black, 2 White, ...), across pages in order.
  - **Multi-page continuation (long games):** Page 2+ continues directly from where Page 1 ended, even when printed row numbers on Page 2 restart at `1`; do not duplicate a repeated seam half-move; tag every ply with its accurate `pageIndex` (`0`, `1`, ...); combine Page 0 headers with the final result on the last page.
  - Ignore crossed-out moves; read the replacement written beside/above them.
  - **Do not try to validate chess legality**—transcribe what the ink looks like, and whenever a character is unclear (e.g., `e4` vs `e6`, `d5` vs `l5`, `N` vs `B`, `Q` vs `2`, `g` vs `9`), list 1–3 visual guesses in `alternatives` and lower `confidence`.
  - Don't put result text ("Black resigned", "1-0") into `plies`; record it in `headers.result` (including circled result boxes).
  - Extract PGN header fields (`White`, `Black`, `Event`, `Date`, `Round`, `Result`) if present.

### 4.4 Server-Side Sanitizing, Timeouts, Thinking Config & Retry (`/api/transcribe`)
- **Output headroom:** `maxOutputTokens: 32768` so long 2-page games (100+ moves / 200+ plies) never truncate mid-JSON.
- **Model & thinking config (benchmarked on `evals/2026-11-29_2page_quad/`, 73 moves / 146 plies):**
  - **`gemini-4-hydrogen` (default)** and **`gemini-4-neon` (fallback)** omit `thinkingConfig` (default dynamic thinking). Both achieved **100% ink-faithful OCR** (128/146 exact vs ground truth; all 18 diffs were player notation errors on paper) with `gemini-4-hydrogen` finishing in **~38s** with complete headers (vs ~88–116s for Neon).
  - *Important pitfall:* Setting `thinkingBudget: 0` on `gemini-3.8-flash` or low `thinkingBudget`/`thinkingLevel: "LOW"` on `gemini-4-*` causes intermittent structured-output short-circuits (`"plies": []`). Keep `thinkingConfig` omitted for `gemini-4-*` and bounded (`512`) for `gemini-3.8-flash`.
- **Timeouts:** `150s` per attempt for multi-page uploads (`120s` for single-page), staying safely inside Cloud Run's `300s` limit.
- Stop at the first ply that is explicit result text (`1-0`, `0-1`, `1/2-1/2`, `resigned`, `draw`, ...). A standalone `*` is **not** treated as a result.
- Mid-game placeholders (`*`, `?`, `???`) become `illegible: true` so the solver deduces them from later moves.
- Recompute `plyIndex`/`moveNumber`/`side` sequentially, and clamp `confidence` and `pageIndex`.
- **Retry & fallback:** If the primary model returns fewer than 2 plies (without timing out), first retry the **same model** once so a transient glitch never silently downgrades OCR accuracy; only then fall back (`gemini-4-hydrogen` ↔ `gemini-4-neon`).
- Log `model`, `budget`, `rawPlies`, `cleanedPlies` for each call.

---

## 5. Stage 2: Deterministic Chess Solver (`chess.js` Weighted Beam Search)

### 5.1 Core Algorithm & Fast Path
Rather than greedily committing to a single move at ply $t$, the solver maintains a **beam** of the top $K$ (e.g., $K = 18$, expanding to $32$ around illegible cells) legal game states as it steps from ply $0$ to ply $N-1$:

1. **Exact-Match Fast Path:** When `ply.raw` is confident (`>= 0.7`) and not illegible, try `chess.move(normalizedRaw)` directly (cost `0`), plus `chess.move(normalizedAlt)` for each visual alternative (cost `0.3 + 0.15·i`), skipping full legal-move generation. Because `chess.js` rejects both illegal moves and ambiguous SAN (e.g. `Nf3` when two knights can reach `f3`), any tricky ply automatically falls through to full expansion.
2. **Full Expansion (Fallback):** Generate legal moves as SAN strings (`chess.moves()`, non-verbose, to avoid allocating move objects), score each against `plies[t]`, keep the top 5 per state (up to 32 for illegible cells), and apply them with `move()`/`undo()` on a single `Chess` instance.
3. **Deduplicate & Margin Prune:** Deduplicate next beam states by normalized FEN (piece placement + turn + castling + en passant), prune states far behind the leader (`cost > bestCost + 2.6`), and keep the top $K$ states ($K = 32$ when the current or previous ply is illegible).
4. **Prefix-Resume on User Picks:** When the user locks a move at ply $t$, the solver reuses the previous solution for plies $0..t-1$ unchanged and runs beam search only from ply $t$ onward (`previousSolved` + `changedFromPly`).

### 5.2 Why Lookahead Automatically Fixes Earlier Moves
Suppose at Move 9 White wrote `Nf3` (ambiguous between `Ngf3` and `Ndf3`), or wrote `e4` instead of `e6`:
- At ply 16, **both** `Ngf3` and `Ndf3` (or `e6` alongside other nearby legal moves) enter the beam.
- On Moves 10, 11, and 12, subsequent moves like `Ndf6` or `Qxd5` are **only legal** in one of those branches.
- The wrong branch incurs massive mismatch penalties on Moves 10–12 (or has zero low-cost legal continuations) and is pruned out of the beam.
- By the end of the game, the true Move 9 survives as the unique lowest-cost legal game.

### 5.3 Move Cost Model (Lower = Better)
First, normalize raw OCR tokens (`normalize.ts`):
- Trim whitespace, strip trailing annotations (`!`, `?`, `.`), normalize `0-0` / `o-o` → `O-O`, `0-0-0` → `O-O-O`, `×`/`X` → `x`, `e8Q` → `e8=Q`.
- Fix reversed disambiguators: `bNd2` → `Nbd2`, `8Rxg5` → `R8xg5`.
- Fix common letter/digit misreads: lowercase piece letters (`nf3` → `Nf3`, `bf4` → `Bf4`), `N96` → `Ng6`, `9xf6` → `gxf6`, `2g3` → `Qg3`, `Dxc3` → `Bxc3`.

For a legal move $m$ (with canonical SAN like `Ngf3`, `Bxc6+`, `e6`) and transcribed ply $p$:

| Match Category | Example | Cost |
| :--- | :--- | :---: |
| **Exact match to `raw`** | `raw="Nf3"`, legal=`Nf3` | `0.0` |
| **Check/mate symbol only** | `raw="Qe7"`, legal=`Qe7+` | `0.05` |
| **Ambiguous SAN** (missing disambiguator) | `raw="Nf3"`, legal=`Ngf3` | `0.12` |
| **Capture/check decoration** (missing/extra `x`, `+`, `#`) | `raw="Bc6"`, legal=`Bxc6+` | `0.2` |
| **Case-only mismatch** | `raw="bxc3"`, legal=`Bxc3` | `0.25` |
| **Match to `alternatives[i]`** | `alternatives=["Nf3"]`, legal=`Nf3` | `0.3 + 0.15·i` + match cost |
| **Close handwriting match** (weighted edit distance ≤ 0.65 using confusion pairs: `4↔6`, `1↔7`, `3↔5`, `9↔5`, `9↔8`, `c↔e`, `a↔d`, `g↔9`, `f↔t`, `N↔B↔R`, `Q↔2`, ...) | `raw="e9"`, legal=`e5` | `0.75 – 1.1` |
| **Same destination square** | `raw="Bf4"`, legal=`Nf4` | `1.0 – 1.55` |
| **Likely typo** (distance ≤ 1.25) | `raw="e4"`, legal=`e6` | `1.25 – 1.9` |
| **Illegible / blank cell** | `raw=""`, any legal move | `1.5` (blank, not flagged illegible: `1.6`) — uniform so later plies decide |
| **Forced repair** (last resort) | `raw="Qh5"`, legal=`a3` | `2.8 + …` |

*(Illegible cells with a tentative guess are capped at `1.7`. Low OCR `confidence` (< 0.7) discounts deviation penalties, so the solver trusts clear handwriting strongly and repairs blurry handwriting more readily.)*

### 5.4 Detecting Remaining Ambiguities & HITL Review Policy
After reaching ply $N-1$, inspect the surviving top paths in the final beam (`costDelta <= 0.35` of the best path):
- **`clean` (Green):** Exact match (or trivial `x`/`+` normalization) and all top surviving paths agree.
- **`auto_fixed` (Yellow/Amber):** Solver repaired a typo/illegible cell or resolved an ambiguity via lookahead, and all top surviving paths agree. **Does NOT require explicit HITL review**—subtly marked in the move list so the user can optionally click and override it anytime.
- **`ambiguous` (Red):** Multiple surviving paths disagree at this ply, OR the best move had a high repair cost (`>= 2.2`). **Only Red plies enter the HITL Review Queue.**

### 5.5 User-Locked Overrides & Live Downstream Recalculation
When the user clicks a candidate option, picks any other legal move from the dropdown, or drags a piece on the board at ply $t$:
- That ply is added to `lockedMoves: Map<plyIndex, san>`.
- The UI immediately shows a **"Recalculating downstream moves..."** indicator, re-runs the solver from ply $t$ (prefix-resume), displays a confirmation banner with timing and remaining red count (e.g. `Set 36. R8xg5 • Recalculated in 42ms (1 left to review)`), and automatically jumps & scrolls to the next remaining Red ambiguity.
- Candidate buttons show **only** moves that keep the game legal to the end ("fits"); every other legal move is available in the dropdown or by dragging a piece.
- Fixing an earlier move recalculates all downstream moves and often resolves later ambiguities automatically.

#### Worked Example: Move 36 (`R8xg5` vs `R4xg5`)
In a real 50-move junior tournament game, White reaches Move 36 with **two rooks on the g-file** (`g8` and `g4`) and a Black pawn on `g5`. On paper, the player wrote `8Rxg5` (reversed disambiguator, slightly smudged).

1. **Why it's flagged Red:** Gemini reads `raw: "Rxg5"` with `alternatives: ["8Rxg5", "BRxg5"]`. Both **`R8xg5`** (rook from `g8`) and **`R4xg5`** (rook from `g4`) are legal *and* keep subsequent moves (`36... Kh6 37. Rg7 f5 38. Rg6+ Kh7`) legal—so both branches survive in the beam within the ambiguity margin. ChessScribe stops at Move 36 and draws color-matched arrows on the board for both options.
2. **You pick `R8xg5`:** Glancing at the zoomable scoresheet on the right, you spot the `8` and click **`R8xg5`** (or drag the `g8` rook to `g5`).
3. **Instant downstream recalculation (~60ms):**
   - **Prefix reused:** Moves 1–35 didn't change, so the solver starts directly from the board state before Move 36.
   - **New board state:** Playing `36. R8xg5` leaves the second rook on **`g4`** (whereas `36. R4xg5` would have left it on `g8`).
   - **Later moves snap into place:** Three moves later at **Move 39**, the sheet says `4Rg5` (`R4g5`). Because a rook is now actually sitting on `g4`, `39. R4g5` becomes an exact legal match (`cost = 0.0`)—eliminating the downstream branch uncertainty on Moves 39–42 in a single click!

```mermaid
flowchart TD
    A["Move 36 (Red): Sheet 'Rxg5' / '8Rxg5'"] --> B["Branch A: 36. R8xg5 (other rook stays on g4)"]
    A --> C["Branch B: 36. R4xg5 (other rook stays on g8)"]
    B --> D["User clicks R8xg5 → Prefix 1–35 reused"]
    D --> E["Live re-solve from Move 36 (~60ms)"]
    E --> F["Move 39 '4Rg5' matches R4g5 legally (cost 0.0)"]
    F --> G["Downstream ambiguities cleared automatically"]
    C -.->|"Pruned after user lock"| H["Move 39 '4Rg5' illegal (no rook on g4)"]
```

---

## 6. Stage 3: Interactive Visual Disambiguation & Replay UI

### 6.1 Responsive Layout
- **Desktop:** 3-column workspace — `[Interactive Chessboard]` | `[Color-Coded Move List & Candidate Picker]` | `[Zoomable Scoresheet Viewer]`
- **Mobile:** Stacked layout with the chessboard pinned (`sticky`) at top, Move List / Review card below, and a **View Scoresheet Photo** button that opens a full-screen slide-over photo viewer drawer.

### 6.2 Key Visual Features
1. **Board Candidate Arrows (Synced with Chips):** When reviewing a ply in **Pick Move (`BEFORE`)** mode, the board shows the position *before* that move with color-coded arrows matching **only the `fits` (surviving) candidate buttons**. Hovering a candidate button dims other arrows and highlights that move's squares. A **Pick Move / Result** toggle switches clearly between `BEFORE` and `AFTER` states.
2. **Guided HITL Review Card (Red-Only Queue):**
   - Shows `Review 1/N` stepper (`<` / `>`) cycling **only through Red (`ambiguous`) plies**, plus a **Confirm & Next** button.
   - Displays `Sheet: "Rxg5"` + color-matched **`fits`** candidate buttons, plus an **`Other legal move...`** dropdown (and drag-a-piece on the board) for any other legal move.
   - Auto-scrolls the 2-column move list smoothly to keep the active ply centered.
   - Shows a live **"Recalculating downstream moves..."** spinner and confirmation toast whenever a move is locked or unlocked.
3. **Zoomable Scoresheet Viewer:** Pan/zoom controls and page tabs (`Page 1`, `Page 2`, ...) so the user can visually double-check their handwriting against the move list.
4. **Visual Game Replay:** Standard controls (`|<`, `<`, `Play/Pause`, `>`, `>|`, `Flip Board`) + keyboard arrow navigation (`←` / `→`).
5. **Editable PGN Headers:** Collapsible header bar to review/edit `White`, `Black`, `Event`, `Site`, `Date`, `Round`, and `Result`.

---

## 7. Stage 4: Export & Persistence

- **Copy PGN:** One-click copy of the clean, standard PGN string (headers + numbered SAN moves + result) ready to paste into `lichess.org/paste` or any chess tool.
- **Download `.pgn`:** Downloads `<White>_vs_<Black>_<Date>.pgn` (or `game.pgn`).
- **Local History (`localStorage`):** Saves the last 10 solved PGNs (label + PGN text, not images) under a **Recent** menu, and automatically updates the current entry whenever you make HITL edits or change PGN headers.

---

## 7b. Deployment & Cost Controls

- **Build:** Multi-stage `Dockerfile` (Node 22 Alpine → `npm ci` → `next build` with `output: "standalone"` → minimal runner as non-root user on port `8080`). `.dockerignore` keeps `.env*`, `node_modules`, `.next`, and `.git` out of the image.
- **Continuous deploy:** Cloud Build trigger on GitHub `main` → builds the Dockerfile → rolls out a new Cloud Run revision. Every `git push` to `main` deploys.
- **Secrets:** `GEMINI_API_KEY` is a Cloud Run environment variable; locally it lives in `.env.local` (git-ignored).
- **Access control & cost controls:** `/api/transcribe` supports an optional **`APP_ACCESS_CODE`** env var (constant-time header check `x-access-code`, saved once in browser `localStorage` so you don't retype it) and a built-in per-IP rate limiter (`RATE_LIMIT_MAX`, default 10 scans per 10 minutes). Pair with a prepaid Gemini balance (auto-recharge off), Cloud Run max instances 1–2 / min 0, Gemini API quotas, Artifact Registry cleanup policy, and a GCP budget alert.

---

## 8. Project Structure

```text
chess_annotations/
├── DESIGN.md
├── README.md                   # Story, screenshots, setup, Cloud Run deploy steps
├── docs/screenshots/           # Redacted README screenshots (excluded from Docker image)
├── Dockerfile                  # Multi-stage standalone build for Cloud Run
├── .dockerignore
├── .gitignore
├── package.json
├── next.config.ts              # output: "standalone"
├── vitest.config.ts
├── .env.local.example          # Template for GEMINI_API_KEY / GEMINI_MODEL
├── .env.local                  # GEMINI_API_KEY=... (git-ignored)
└── src/
    ├── app/
    │   ├── layout.tsx
    │   ├── page.tsx            # Upload → Review/Disambiguate → Export flow
    │   └── api/
    │       └── transcribe/
    │           └── route.ts    # Calls Gemini Vision API with structured JSON schema
    ├── lib/
    │   ├── types.ts            # Shared types (TranscribedScoresheet, SolvedGame, PlyResult)
    │   ├── vision/
    │   │   ├── prompt.ts       # Gemini prompt & JSON schema definition
    │   │   └── imageUtils.ts   # Client-side resize/rotate/compress helpers
    │   └── solver/
    │       ├── normalize.ts    # SAN normalization & handwriting confusion distance
    │       ├── scorer.ts       # Move cost model
    │       ├── beamSearch.ts   # Core chess.js weighted beam search solver (fast path + prefix-resume)
    │       ├── pgnExport.ts    # PGN serializer + raw/noisy move-text parser
    │       └── __tests__/
    │           └── beamSearch.test.ts  # vitest solver + HITL benchmark tests
    └── components/
        ├── UploadPanel.tsx     # Multi-page uploader, reorder/rotate, raw-text fallback
        ├── ChessBoardPanel.tsx # react-chessboard + candidate arrows + replay controls
        ├── MoveListPanel.tsx   # Color-coded 2-column move list + disambiguation chips
        ├── ScoresheetViewer.tsx# Zoom/pan original photo viewer with page switcher
        └── ExportBar.tsx       # Editable PGN headers + Copy PGN + Download .pgn
```

---

## 9. Testing & Verification Strategy

1. **Deterministic Solver Unit Tests (`vitest`, 6 tests in `beamSearch.test.ts`):**
   - **Ambiguous knight resolved by lookahead:** `3. Ne2` (`Nge2` vs `Nce2`) resolved because `4. Nxd5` needs the knight still on `c3`.
   - **Player typo repaired by lookahead:** Black wrote `e4` instead of `e6`, resolved by the French Defense continuation.
   - **Illegible blank cell:** `2. ?` deduced as `Nf3` from `3. Nxe5`.
   - **True unresolved ambiguity + user lock:** `3. Ne2` with no later distinguishing move → flagged `ambiguous` with exactly `Nge2`/`Nce2` as fits; locking `Nce2` clears it.
   - **Real 51-move sheet (Home game):** repairs `nf3`, `2g3`, `l5`, `Dxc3`, `N96`, `9xf6`, `0-0`, `Qe7`→`Qe7+`; PGN round-trips through `chess.js`.
   - **HITL benchmark (50-move junior tournament game, alternatives on ~30% of plies):** randomly picks "fits" options at three points, re-solves with prefix-resume, checks the lock took effect, PGN stays legal, and each solve finishes under 1.5s.
2. **PGN Compatibility Verification:**
   - Validate exported PGN round-trips cleanly through `chess.js` (`loadPgn`) and imports cleanly into Lichess.
3. **End-to-End Smoke Test:**
   - Test with both synthetic noisy move lists (via "Paste Raw Moves") and real handwritten scoresheet photos via `/api/transcribe`.

---

## 10. Post-v1 Roadmap (Out of Scope for v1)

- **Alignment repair:** Handle skipped moves or shifted White/Black columns mid-sheet (DP / sequence alignment over plies).
- **Stockfish WASM tie-breaking:** Rank remaining equally legal branches by chess plausibility when handwriting doesn't distinguish them.
- **Scoresheet row bounding boxes:** Auto-highlight and crop the exact handwritten line for the currently selected move.
- **Lichess Study OAuth:** Push games directly into a Lichess Study.
