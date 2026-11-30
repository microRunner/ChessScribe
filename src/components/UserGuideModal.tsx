"use client";

import React, { useEffect } from "react";
import {
  BookOpen,
  Camera,
  CheckCircle2,
  Download,
  Keyboard,
  Lock,
  Sparkles,
  X,
} from "lucide-react";

interface UserGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export function UserGuideModal({ open, onClose }: UserGuideModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-guide-title"
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-emerald-400" />
            <h2
              id="user-guide-title"
              className="text-sm font-bold tracking-tight text-white"
            >
              ChessScribe Quick Guide
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
            aria-label="Close guide"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 text-xs leading-relaxed text-slate-300">
          {/* Step 1: Photo Tips */}
          <section className="space-y-2">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
              <Camera className="h-3.5 w-3.5" />
              <span>1. Snap or Upload Your Scoresheet</span>
            </h3>
            <ul className="list-disc space-y-1 pl-5 text-slate-300">
              <li>
                Lay the sheet flat in even lighting. 1, 2, and 3-column sheets
                and crossed-out moves are handled automatically.
              </li>
              <li>
                <strong>Multi-page games:</strong> Tap <strong>Take Photo</strong>{" "}
                and use <strong>Capture &amp; Add Page 2</strong>, or upload
                multiple photos at once. Rotate any sideways page upright and
                check page order before clicking <strong>Analyze</strong>.
              </li>
              <li>
                Forgot Page 2? Click <strong>Add / Edit Pages</strong> in the
                top bar anytime.
              </li>
            </ul>
          </section>

          {/* Step 2: Color Legend */}
          <section className="space-y-2">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
              <Sparkles className="h-3.5 w-3.5" />
              <span>2. Reading the Move Colors</span>
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
                <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Clean</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Matched cleanly and 100% legal—nothing to do.
                </p>
              </div>
              <div className="rounded-xl border border-amber-500/25 bg-amber-950/15 p-2.5">
                <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                  <span>Auto-fixed (Amber)</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Typo or missing <code className="text-amber-200">x</code>/
                  <code className="text-amber-200">+</code> repaired using later
                  moves. No review needed, but clickable to override.
                </p>
              </div>
              <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-2.5">
                <div className="flex items-center gap-1.5 font-semibold text-rose-300">
                  <span className="h-2 w-2 rounded-full bg-rose-400" />
                  <span>Needs Review (Red)</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  True ambiguity or illegal cell. <strong>Only red moves</strong>{" "}
                  need your attention.
                </p>
              </div>
              <div className="rounded-xl border border-sky-500/30 bg-sky-950/20 p-2.5">
                <div className="flex items-center gap-1.5 font-semibold text-sky-300">
                  <Lock className="h-3 w-3" />
                  <span>Locked (Blue)</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Confirmed or edited by you. Click <strong>Unlock</strong> to
                  let the solver re-solve automatically.
                </p>
              </div>
            </div>
          </section>

          {/* Step 3: Resolving Ambiguities */}
          <section className="space-y-2">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>3. Resolving Red Moves</span>
            </h3>
            <ul className="list-disc space-y-1 pl-5 text-slate-300">
              <li>
                Use <strong>Review 1/N</strong> to jump straight to each red
                move. The board switches to <strong>Pick Move</strong> (position
                before the move) with color-coded arrows.
              </li>
              <li>
                <strong>Hover</strong> a candidate button to highlight its arrow
                on the board, then <strong>click</strong> it (or{" "}
                <strong>Confirm &amp; Next</strong>).
              </li>
              <li>
                <strong>Real move not listed?</strong> Drag any piece directly
                on the board while in <strong>Pick Move</strong> mode, or use{" "}
                <strong>Other legal move…</strong>.
              </li>
              <li>
                <strong>Tip:</strong> If several moves look red in a row, fix
                the <strong>earliest</strong> wrong move first—downstream moves
                recalculate live and often clear automatically.
              </li>
            </ul>
          </section>

          {/* Step 4: Export to Lichess */}
          <section className="space-y-2">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
              <Download className="h-3.5 w-3.5" />
              <span>4. Export to Lichess / Chess.com</span>
            </h3>
            <ol className="list-decimal space-y-1 pl-5 text-slate-300">
              <li>
                Click the <strong>White vs Black (Result)</strong> bar to edit
                player names, event, date, round, or result.
              </li>
              <li>
                Click <strong>Copy PGN</strong> (or <strong>Download .pgn</strong>).
              </li>
              <li>
                On Lichess, open{" "}
                <a
                  href="https://lichess.org/paste"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-emerald-400 underline hover:text-emerald-300"
                >
                  lichess.org/paste
                </a>
                , paste your PGN, check <strong>Request a computer analysis</strong>,
                and click <strong>Import game</strong>.
              </li>
            </ol>
          </section>

          {/* Handy Extras */}
          <section className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <h3 className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Keyboard className="h-3.5 w-3.5 text-emerald-400" />
              <span>Shortcuts &amp; Extras</span>
            </h3>
            <ul className="list-disc space-y-1 pl-5 text-[11px] text-slate-400">
              <li>
                Use <strong>← / →</strong> arrow keys to step through moves, or
                press <strong>Play</strong> / <strong>Flip</strong> under the
                board.
              </li>
              <li>
                On mobile, tap <strong>View Scoresheet Photo</strong> to open
                the zoomable sheet drawer.
              </li>
              <li>
                Your last 10 games are saved locally under{" "}
                <strong>Recent</strong> in the top bar.
              </li>
              <li>
                Want to test without a PIN? Use the{" "}
                <strong>Paste Raw / Noisy Moves</strong> tab (use{" "}
                <code className="text-emerald-300">?</code> for illegible moves).
              </li>
            </ul>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-slate-800 bg-slate-950/60 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 transition"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
