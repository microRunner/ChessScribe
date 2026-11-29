"use client";

import React, { useState } from "react";
import { Copy, Check, Download, ChevronDown, ChevronUp, FileText } from "lucide-react";
import type { PgnHeaders, SolvedGame } from "@/lib/types";
import { exportPgn } from "@/lib/solver/pgnExport";

interface ExportBarProps {
  headers: PgnHeaders;
  onChangeHeaders: (headers: PgnHeaders) => void;
  solved: SolvedGame;
}

export function ExportBar({ headers, onChangeHeaders, solved }: ExportBarProps) {
  const [copied, setCopied] = useState(false);
  const [showHeaders, setShowHeaders] = useState(false);

  const pgn = exportPgn(headers, solved);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(pgn);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
      const ta = document.createElement("textarea");
      ta.value = pgn;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = () => {
    const safeName = `${headers.white || "White"}_vs_${headers.black || "Black"}_${headers.date || "game"}`
      .replace(/[^a-zA-Z0-9._-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    const blob = new Blob([pgn], { type: "application/x-chess-pgn;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeName || "game"}.pgn`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={() => setShowHeaders((v) => !v)}
          className="flex items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
        >
          <FileText className="h-3.5 w-3.5 text-emerald-400" />
          <span>
            {headers.white} vs {headers.black} ({headers.result})
          </span>
          {showHeaders ? (
            <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          )}
        </button>

        <div className="flex items-center gap-2">
          <button
            onClick={handleCopy}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 transition"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-emerald-300">Copied PGN</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy PGN</span>
              </>
            )}
          </button>

          <button
            onClick={handleDownload}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 transition shadow-sm"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download .pgn</span>
          </button>
        </div>
      </div>

      {showHeaders && (
        <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-slate-800 pt-3 sm:grid-cols-4">
          {(
            [
              ["white", "White"],
              ["black", "Black"],
              ["event", "Event"],
              ["date", "Date"],
              ["site", "Site"],
              ["round", "Round"],
            ] as const
          ).map(([field, label]) => (
            <label key={field} className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-slate-400">{label}</span>
              <input
                type="text"
                value={headers[field]}
                onChange={(e) =>
                  onChangeHeaders({ ...headers, [field]: e.target.value })
                }
                className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </label>
          ))}

          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-slate-400">Result</span>
            <select
              value={headers.result}
              onChange={(e) =>
                onChangeHeaders({
                  ...headers,
                  result: e.target.value as PgnHeaders["result"],
                })
              }
              className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
            >
              <option value="1-0">1-0 (White wins)</option>
              <option value="0-1">0-1 (Black wins)</option>
              <option value="1/2-1/2">1/2-1/2 (Draw)</option>
              <option value="*">* (Ongoing / Unknown)</option>
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
