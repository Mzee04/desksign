"use client";

import React, { useRef } from "react";
import { Sparkles, X } from "lucide-react";
import type { VenuePack } from "@/lib/types";
import { useDialogA11y } from "@/lib/use-dialog-a11y";

interface HintPackDrawerProps {
  open: boolean;
  venue: VenuePack;
  onClose: () => void;
}

export function HintPackDrawer({ open, venue, onClose }: HintPackDrawerProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogA11y(open, dialogRef, onClose);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hint-pack-title"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto outline-none rounded-2xl border border-slate-700 bg-[#0d1424] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-sky-400" />
            <div>
              <h2 id="hint-pack-title" className="text-lg font-semibold text-white">
                Venue Hint Pack · {venue.name}
              </h2>
              <p className="text-xs text-slate-400">
                Sent to Sign-Speak <code>POST /v1/sign/translations</code> (<code>hint</code>) &amp;{" "}
                <code>/v1/realtime/client_secrets</code> (<code>asr.hint</code>)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Close hint pack"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div className="flex flex-wrap gap-2">
            {venue.hintTerms.map((term) => (
              <span
                key={term}
                className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-200"
              >
                {term}
              </span>
            ))}
          </div>

          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Exact payload string sent to Sign-Speak /v1
            </p>
            <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-xs leading-relaxed text-slate-300">
              {venue.hintString}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
