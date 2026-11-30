# ChessScribe User Guide

Turn handwritten over-the-board chess scoresheets into clean, 100% legal PGN ready for **Lichess** or **Chess.com**—in seconds.

---

## 1. Taking & Uploading Scoresheet Photos

Good lighting and upright pages make the biggest difference in accuracy.

### Photo Tips
- Lay the scoresheet flat on a table in even lighting (avoid harsh shadows across the move columns).
- Frame the full page so the move numbers and both White/Black columns are readable.
- **1, 2, or 3-column sheets** and **crossed-out moves** are supported automatically.

### Single & Multi-Page Games
- **On a phone:** Tap **Take Photo** to open the rear camera directly.
  - For a 1-page game, tap **Capture & Finish**.
  - For a long game, tap **Capture & Add Page 2** (and keep going for Page 3, etc.) without leaving the camera.
- **From your library / computer:** Click **Choose File(s)** or drag and drop one or more images into the upload box.
- **Before clicking Analyze:**
  - Use the **Rotate 90°** button on any sideways photo so the text is upright.
  - Use the **← / →** arrows to make sure pages are ordered left-to-right (Page 1, Page 2, …).
  - Need to add another page? Use the **+ Add Page** card.
- **Forgot Page 2 after analyzing?** Click **Add / Edit Pages** in the top bar—you don’t have to start over.

### Access PIN & Vision Model
- **Access PIN:** If the hosted app requires a PIN, enter it once; it is saved automatically on your device.
- **Vision Model:** Leave on **Gemini 4 Hydrogen (Recommended)** for the best balance of speed and accuracy. If a sheet has unusually messy handwriting, try **Gemini 4 Neon**.
- **No PIN or just want to try the solver?** Switch to the **Paste Raw / Noisy Moves** tab—it runs entirely in your browser with no API key or PIN required. Use `?` for illegible moves, or click **Load Sample Game** to test it right away.

---

## 2. Understanding the Review Workspace

Once ChessScribe reads your sheet and solves the game, you’ll see three panes (stacked cleanly on mobile):

1. **Export & Header Bar (top):** Edit player names, event, date, round, and result; copy or download PGN.
2. **Interactive Chessboard (left):** Shows the current position, candidate arrows, and replay controls.
3. **Move List & Review Inspector (middle):** Shows every move with color-coded confidence and a guided **Review** stepper.
4. **Original Scoresheet (right on desktop / drawer on mobile):** Zoomable reference photo(s). On phones, tap **View Scoresheet Photo** above the board to open it.

---

## 3. Reading the Move Colors

ChessScribe validates every move against real chess rules and marks each move by status:

| Indicator | Status | What it means |
| :--- | :--- | :--- |
| Plain text (Green when selected) | **Clean** | Matched cleanly and 100% legal. |
| **Amber dot** | **Auto-fixed** | ChessScribe quietly repaired a typo, OCR slip, or missing `x`/`+` using later moves to prove it. **No action needed**—you can still click it anytime to inspect or override. |
| **Red dot** | **Needs review** | Two legal moves genuinely fit the game, or the sheet had an impossible move. **Only red moves need your attention.** |
| **Blue lock** | **Locked** | A move you confirmed or edited manually. Click **Unlock** to let the solver re-solve it automatically. |

---

## 4. Resolving Red Ambiguities in Seconds

When there are red moves, ChessScribe opens directly on the first one.

1. **Check the board:** The board automatically switches to **Pick Move** mode (the position *before* the move) and draws **color-coded arrows** for every legal candidate that keeps the rest of the game valid.
2. **Match colors & hover:** Each candidate button has a colored dot matching its arrow on the board. Hover a button to highlight its arrow and dim the others.
3. **Pick the right move:**
   - Click the matching **candidate button**, or click **Confirm & Next** if the highlighted default is already right.
   - **If the real move isn’t listed:** Drag any piece directly on the board (while in **Pick Move** mode), or choose from the **Other legal move…** dropdown.
4. **Live recalculation:** The moment you pick a move, ChessScribe recalculates all downstream moves in milliseconds and jumps to the next red move. Often, fixing one early ambiguity automatically clears several later ones!
5. **Step manually anytime:** Use **Review 1/N** and its **← / →** buttons at the top of the move list to cycle through remaining red moves.

When all red moves are resolved, the badge turns to **Ready to export**.

---

## 5. Replaying & Checking the Original Sheet

- **Keyboard shortcuts:** Press **←** and **→** arrow keys to step backward and forward through the game.
- **Board controls:** Jump to start/end, press **Play / Pause** to watch the game replay automatically, or click **Flip** to view from Black’s side.
- **Pick Move vs. Result toggle:** Switch between the board *before* the selected move (with arrows and drag-to-override enabled) and *after* the selected move.
- **Multi-page sync:** Clicking a move from Page 2 automatically switches the **Scoresheet** viewer to Page 2. Use `+`, `-`, and Reset Zoom to read tiny handwriting.

---

## 6. Exporting to Lichess or Chess.com

1. Click the **`White vs Black (Result)`** bar at the top to expand and edit **White**, **Black**, **Event**, **Date**, **Site**, **Round**, and **Result** (`1-0`, `0-1`, `1/2-1/2`, `*`).
2. Click **Copy PGN** (or **Download `.pgn`** to save a file).
3. **Import into Lichess:**
   - Open [lichess.org/paste](https://lichess.org/paste) (or **Tools → Import game**).
   - Paste your PGN into the box.
   - Check **Request a computer analysis** (optional) and click **Import game**.
4. **Import into Chess.com:**
   - Open **Learn → Analysis** → **Load From PGN** and paste your PGN.

### Recent Games History
ChessScribe automatically saves your last **10 games** locally in your browser under **Recent** in the top bar. Any move fixes or header edits you make stay synced in your Recent list.

---

## 7. Troubleshooting & FAQ

**“Half the game turned red after move 12.”**
Usually a single early move was misread or written wrong (for example, a player skipped a move or wrote the wrong square in time trouble). Fix the **earliest** wrong move first—once that move is locked, downstream recalculation usually snaps the rest of the game right back into place.

**“My kid wrote an illegal move in time trouble.”**
Click that move, make sure the board is in **Pick Move** mode, check the next 1–2 moves on the scoresheet to see where pieces ended up, and drag the actual piece on the board.

**“The Take Photo button didn’t open my camera.”**
Your browser may have blocked camera access. Allow camera permissions for the site, or tap **Choose File(s)** to snap/select a photo using your phone’s standard camera or photo library.

**“The server timed out while reading my scoresheet.”**
This can happen occasionally on large multi-page uploads or during a cold start. Simply click **Analyze Scoresheet** again—your uploaded pages stay ready.
