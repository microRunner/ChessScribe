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
| **Vision / OCR** | Server-side Gemini Vision API returning structured JSON (top-k visual candidates + confidence per ply) |
| **Solver** | Client-side TypeScript (`chess.js`) weighted beam search with fuzzy SAN matching (no Stockfish in v1) |
| **Review & Replay UI** | Interactive chessboard (`react-chessboard`) with candidate arrows + color-coded move list + zoomable scoresheet image + live downstream re-solve |
| **Export** | Download `.pgn` + Copy PGN (no external Lichess API calls) |
| **Tech Stack** | Next.js (App Router, TypeScript), Tailwind CSS, `chess.js`, `react-chessboard`, `@google/genai` |

---

## 3. System Architecture

```mermaid
flowchart LR
    A["User (Phone / Desktop)"] -->|"1. Upload 1..N scoresheet photos"| B["Next.js Frontend"]
    B -->|"2. Compressed images (base64/multipart)"| C["POST /api/transcribe (Next.js API Route)"]
    C -->|"3. Structured Vision Prompt"| D["Gemini Vision API"]
    D -->|"4. Raw Plies + Top-k Visual Guesses + Headers (JSON)"| C
    C -->|"5. Transcription JSON"| B
    B -->|"6. Run Beam Search (< 50ms)"| E["Client-Side Chess Solver (chess.js)"]
    E -->|"7. Solved Game + Flagged Ambiguities"| B
    B -->|"8. User locks a candidate move"| E
    B -->|"9. Download .pgn / Copy PGN"| A
```

### Why Client-Side Solver + Thin Server API?
- **Security:** The Gemini API key stays strictly server-side in `/api/transcribe`.
- **Instant feedback:** Because `chess.js` runs directly in the browser, clicking a candidate move or editing a move re-solves the rest of the game in `< 50ms` with zero network round-trips.
- **Simple deployment:** Single Next.js repo, deployable locally or to Vercel with one environment variable (`GEMINI_API_KEY`).

---

## 4. Stage 1: Multi-Page Ingestion & Gemini Vision Transcription

### 4.1 Upload & Preprocessing (Client-Side)
- Accept 1 or more images (`image/jpeg`, `image/png`, `image/webp`) via drag-and-drop, file picker, or mobile camera (`capture="environment"`).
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
  - Read **two-column tournament sheets** in order (left column top-to-bottom, then right column top-to-bottom, across pages in order).
  - Ignore crossed-out moves; read the replacement written beside/above them.
  - **Do not try to validate chess legality**—transcribe what the ink looks like, and whenever a character is unclear (e.g., `e4` vs `e6`, `N` vs `B`, `c` vs `e`), list up to 3–4 visual guesses in `alternatives` and lower `confidence`.
  - Extract PGN header fields (`White`, `Black`, `Event`, `Date`, `Result`) if present at the top/bottom of the sheet.

---

## 5. Stage 2: Deterministic Chess Solver (`chess.js` Weighted Beam Search)

### 5.1 Core Algorithm
Rather than greedily committing to a single move at ply $t$, the solver maintains a **beam** of the top $K$ (e.g., $K = 40$) legal game states as it steps from ply $0$ to ply $N-1$.

At each ply $t$, for each surviving state $s$ in the beam:
1. Generate all legal moves $M(s)$ using `chess.js` (`chess.moves({ verbose: true })`).
2. Score every legal move $m \in M(s)$ against the transcribed ply `plies[t]` (see Cost Model below).
3. Keep the best candidate transitions (e.g., top 6 per state, or all ties within a small margin) and push resulting `(nextState, cumulativeCost, moveRecord)` into the next beam.
4. **Deduplicate** next beam states by normalized FEN (piece placement + turn + castling + en passant) — if two paths reach the exact same board position at ply $t$, keep the lower-cost path (while recording if an alternative path was close in cost).
5. Prune the next beam to the top $K$ states by `cumulativeCost`.

### 5.2 Why Lookahead Automatically Fixes Earlier Moves
Suppose at Move 9 White wrote `Nf3` (ambiguous between `Ngf3` and `Ndf3`), or wrote `e4` instead of `e6`:
- At ply 16, **both** `Ngf3` and `Ndf3` (or `e6` alongside other nearby legal moves) enter the beam.
- On Moves 10, 11, and 12, subsequent moves like `Ndf6` or `Qxd5` are **only legal** in one of those branches.
- The wrong branch incurs massive mismatch penalties on Moves 10–12 (or has zero low-cost legal continuations) and is pruned out of the beam.
- By the end of the game, the true Move 9 survives as the unique lowest-cost legal game.

### 5.3 Move Cost Model (Lower = Better)
First, normalize raw OCR tokens:
- Trim whitespace, normalize `0-0` / `o-o` → `O-O`, `0-0-0` → `O-O-O`, strip trailing annotations (`!`, `?`, `!?`), normalize `×`/`X` → `x`.

For a legal move $m$ (with canonical SAN like `Ngf3`, `Bxc6+`, `e6`) and transcribed ply $p$:

| Match Category | Example | Base Cost |
| :--- | :--- | :---: |
| **Exact match to `raw`** | `raw="Nf3"`, legal=`Nf3` | `0.0` |
| **Ambiguous SAN match to `raw`** (matches piece + destination, missing disambiguator) | `raw="Nf3"`, legal=`Ngf3` or `Ndf3` | `0.1` |
| **Punctuation/capture-only mismatch** (missing/extra `x`, `+`, `#`) | `raw="Bc6"`, legal=`Bxc6+` | `0.25` |
| **Exact / normalized match to `alternatives[i]`** | `raw="Bf3"`, `alternatives=["Nf3"]`, legal=`Nf3` | `0.4 + 0.15 * i` |
| **Visual confusion / 1-edit typo** (weighted Levenshtein using handwriting confusion pairs: `e↔c`, `4↔6`, `1↔7`, `3↔5`, `N↔B↔R`, `g↔q`, `a↔d`, `f↔t`) | `raw="e4"`, legal=`e6` | `0.8 – 1.8` |
| **Illegible / blank cell fallback** (`p.illegible === true` or `p.raw === ""`) | `raw=""`, any legal move | `1.5` (uniform across legal moves so future plies decide) |
| **Unmatched legal fallback** (last resort when OCR is completely wrong) | `raw="Qh5"`, legal=`a3` | `3.5 + normalizedEditDist` |

*(Low OCR `confidence` scales down the penalty of deviating from `raw`, so the solver trusts clear handwriting strongly and repairs blurry handwriting more readily.)*

### 5.4 Detecting Remaining Ambiguities & Flagging Plies
After reaching ply $N-1$, inspect the surviving top paths in the final beam:
- **Best path** = lowest `cumulativeCost`.
- **Competing paths** = any distinct legal path within `costDelta <= 1.5` of the best path.
- Each ply in the result is tagged with a status:
  - **`clean` (Green):** Exact match (or trivial `x`/`+` normalization) and all top surviving paths agree on this move.
  - **`auto_fixed` (Amber):** Solver repaired a typo/illegible cell or resolved an ambiguity via lookahead, and all top surviving paths agree—user can optionally inspect/override.
  - **`ambiguous` (Red):** Multiple surviving paths disagree at this ply (e.g., two knights could both move to `f3` and neither moved again), OR the best move had a high repair cost (`>= 2.5`) with low confidence—user should pick visually.

### 5.5 User-Locked Overrides & Live Re-Solve
When the user clicks an alternative move (or plays a move directly on the chessboard) at ply $t$:
- That ply is added to `lockedMoves: Map<plyIndex, san>`.
- The solver re-runs instantaneously (forcing `lockedMoves.get(t)` at ply $t$ with cost `0`) and updates all downstream plies and statuses live.

---

## 6. Stage 3: Interactive Visual Disambiguation & Replay UI

### 6.1 Responsive Layout
- **Desktop:** 3-column workspace — `[Interactive Chessboard]` | `[Color-Coded Move List & Candidate Picker]` | `[Zoomable Scoresheet Viewer]`
- **Mobile:** Stacked layout with Board pinned at top, Move List / Disambiguation card below, and a quick toggle drawer for the original Scoresheet photo.

### 6.2 Key Visual Features
1. **Board Candidate Arrows:** When an `ambiguous` or `auto_fixed` ply is selected, the board shows the position *before* that move with color-coded arrows:
   - **Green arrow:** Currently selected / top-ranked move
   - **Amber / Blue arrows:** Competing legal candidates
2. **Inline Disambiguation Card:** Above/inside the move list for the selected ply:
   - Shows `OCR read: "Nf3" (alt: "Bf3")`
   - Clickable candidate chips (e.g., `Ngf3` | `Ndf3` | `Bf3`) showing whether each choice keeps the rest of the game legal.
   - Option to **drag a piece on the board** to manually force any legal move at that ply.
   - "Jump to Next Issue" button to step quickly through all Red/Amber plies.
3. **Zoomable Scoresheet Viewer:** Pan/zoom controls and page tabs (`Page 1`, `Page 2`, ...) so the user can visually double-check their handwriting against the move list.
4. **Visual Game Replay:** Standard controls (`|<`, `<`, `Play/Pause`, `>`, `>|`, `Flip Board`) + keyboard arrow navigation (`←` / `→`).
5. **Editable PGN Headers:** Collapsible header bar to review/edit `White`, `Black`, `Event`, `Site`, `Date`, `Round`, and `Result`.

---

## 7. Stage 4: Export & Persistence

- **Copy PGN:** One-click copy of the clean, standard PGN string (headers + numbered SAN moves + result) ready to paste into `lichess.org/paste` or any chess tool.
- **Download `.pgn`:** Downloads `<White>_vs_<Black>_<Date>.pgn` (or `game.pgn`).
- **Local History (Optional `localStorage`):** Saves the last ~10 solved PGNs (metadata + PGN text, not full raw images to stay within storage quotas) so users don't lose work on refresh.

---

## 8. Project Structure

```text
chess_annotations/
├── DESIGN.md
├── package.json
├── next.config.ts
├── .env.local                  # GEMINI_API_KEY=...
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
    │       ├── beamSearch.ts   # Core chess.js weighted beam search solver
    │       └── pgnExport.ts    # Standard Lichess-compatible PGN serializer
    └── components/
        ├── UploadPanel.tsx     # Multi-page uploader, reorder/rotate, raw-text fallback
        ├── ChessBoardPanel.tsx # react-chessboard + candidate arrows + replay controls
        ├── MoveListPanel.tsx   # Color-coded 2-column move list + disambiguation chips
        ├── ScoresheetViewer.tsx# Zoom/pan original photo viewer with page switcher
        └── ExportBar.tsx       # Editable PGN headers + Copy PGN + Download .pgn
```

---

## 9. Testing & Verification Strategy

1. **Deterministic Solver Unit Tests (`vitest`):**
   - **Ambiguous knight resolved by lookahead:** Move 9 `Nf3` (`Ngf3` vs `Ndf3`), where Move 11 `Ndf6` or `Nd2` forces the right knight.
   - **Player typo repaired by lookahead:** Player wrote `e4` instead of `e6`, resolved by subsequent `d5`/`exd5`.
   - **Illegible blank cell:** `raw: "", illegible: true` deduced uniquely from subsequent moves.
   - **Missing captures & checks:** `Bc6` → `Bxc6+`, `0-0` → `O-O`.
   - **True unresolved ambiguity:** Two legal moves both valid through end of game → flagged as `ambiguous` with both candidates surfaced.
   - **User lock & live re-solve:** Locking an alternative candidate updates downstream moves cleanly.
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
