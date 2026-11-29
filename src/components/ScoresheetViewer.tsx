"use client";

import React, { useState } from "react";
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Image as ImageIcon,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { PreparedPageImage } from "@/lib/vision/imageUtils";

interface ScoresheetViewerProps {
  pages: PreparedPageImage[];
  activePageIndex: number;
  onSelectPage: (index: number) => void;
}

export function ScoresheetViewer({
  pages,
  activePageIndex,
  onSelectPage,
}: ScoresheetViewerProps) {
  const [zoom, setZoom] = useState(1);

  if (pages.length === 0) {
    return (
      <div className="flex h-full min-h-[320px] flex-col items-center justify-center rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-slate-400">
        <ImageIcon className="mb-3 h-10 w-10 text-slate-600" />
        <p className="text-sm font-medium text-slate-300">No scoresheet photo uploaded</p>
        <p className="mt-1 text-xs text-slate-500">
          When you upload scoresheet images, they appear here with zoom controls for side-by-side verification.
        </p>
      </div>
    );
  }

  const safeIndex = Math.min(activePageIndex, pages.length - 1);
  const current = pages[safeIndex];

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-800 bg-slate-900/80 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Scoresheet
          </span>
          {pages.length > 1 && (
            <div className="ml-1.5 flex items-center gap-1">
              <button
                onClick={() => onSelectPage(Math.max(0, safeIndex - 1))}
                disabled={safeIndex === 0}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200 disabled:opacity-30"
                title="Previous page"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              {pages.map((p, idx) => (
                <button
                  key={p.id}
                  onClick={() => onSelectPage(idx)}
                  className={`rounded px-2 py-0.5 text-xs font-medium transition ${
                    idx === safeIndex
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                      : "bg-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Page {idx + 1}
                </button>
              ))}
              <button
                onClick={() =>
                  onSelectPage(Math.min(pages.length - 1, safeIndex + 1))
                }
                disabled={safeIndex === pages.length - 1}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200 disabled:opacity-30"
                title="Next page"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}
            className="rounded p-1.5 text-slate-300 hover:bg-slate-800"
            title="Zoom out"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="min-w-[44px] text-center text-xs text-slate-400">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}
            className="rounded p-1.5 text-slate-300 hover:bg-slate-800"
            title="Zoom in"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            onClick={() => setZoom(1)}
            className="rounded p-1.5 text-slate-300 hover:bg-slate-800"
            title="Reset zoom"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="relative flex-1 overflow-auto bg-slate-950/80 p-3 min-h-[360px] max-h-[680px]">
        <div
          style={{
            width: `${zoom * 100}%`,
            minWidth: "100%",
          }}
          className="transition-all duration-150"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={current.dataUrl}
            alt={`Scoresheet page ${safeIndex + 1}`}
            className="w-full rounded-lg border border-slate-800 shadow-lg"
          />
        </div>
      </div>
    </div>
  );
}
