"use client";

import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  PhoneCall,
  ShieldCheck,
  X,
} from "lucide-react";
import type { ConversationTurn, VenuePack } from "@/lib/types";
import { useDialogA11y } from "@/lib/use-dialog-a11y";

interface InterpreterModalProps {
  open: boolean;
  venue: VenuePack;
  history: ConversationTurn[];
  reason?: string | null;
  interpreterActive: boolean;
  onClose: () => void;
  onConnectInterpreter: (shareSummary: boolean) => void;
  onEndInterpreter: () => void;
}

const VRI_PROVIDERS = [
  {
    name: "Venue VRI Room (Default)",
    desc: "Provider website only. Opening it does not start a call.",
    url: process.env.NEXT_PUBLIC_VRI_FALLBACK_URL || "https://www.sign-speak.com",
    badge: "Primary",
  },
  {
    name: "Convo VRI / VRS",
    desc: "Provider website only. Opening it does not start a call.",
    url: "https://www.convorelay.com",
    badge: "Certified",
  },
  {
    name: "Sorenson VRI",
    desc: "Provider website only. Opening it does not start a call.",
    url: "https://www.sorenson.com",
    badge: "24/7",
  },
  {
    name: "Purple / ZVRS",
    desc: "Provider website only. Opening it does not start a call.",
    url: "https://www.zvrs.com",
    badge: "Clinical",
  },
];

export function InterpreterModal({
  open,
  venue,
  history,
  reason,
  interpreterActive,
  onClose,
  onConnectInterpreter,
  onEndInterpreter,
}: InterpreterModalProps) {
  const [shareSummary, setShareSummary] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogA11y(open, dialogRef, onClose);

  if (!open) return null;

  const confirmedTurns = history.filter((h) => h.speaker !== "system");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vri-modal-title"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto outline-none rounded-2xl border border-amber-500/40 bg-[#0d1424] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <PhoneCall className="h-6 w-6" />
            </div>
            <div>
              <h2 id="vri-modal-title" className="text-xl font-semibold text-white">
                Request a Certified Human Interpreter
              </h2>
              <p className="text-sm text-slate-400">
                {venue.name} · DeskSign cannot connect an interpreter. Staff must call the venue’s VRI provider.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Close interpreter panel"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 px-6 py-5">
          {reason && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-sm text-amber-200">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div>
                <p className="font-medium text-amber-100">Why VRI was recommended</p>
                <p className="mt-0.5 text-amber-200/90">{reason}</p>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-sm text-slate-300">
            <div className="flex items-center gap-2 font-medium text-slate-100">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Venue Handoff Policy
            </div>
            <p className="mt-1.5 leading-relaxed text-slate-300">{venue.vriPolicyNote}</p>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-800 bg-slate-900/40 p-3.5">
            <input
              type="checkbox"
              checked={shareSummary}
              onChange={(e) => setShareSummary(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-slate-600 bg-slate-900 text-sky-500 focus:ring-sky-500"
            />
            <div className="text-sm">
              <span className="font-medium text-slate-100">
                Deaf guest consent: share {confirmedTurns.length} confirmed desk turn
                {confirmedTurns.length === 1 ? "" : "s"} with the interpreter
              </span>
              <p className="mt-0.5 text-xs text-slate-400">
                Off by default. Unconfirmed or discarded recognitions are never stored or shared.
              </p>
            </div>
          </label>

          <p className="text-xs font-semibold uppercase tracking-wider text-amber-200">
            VRI provider websites (links only, they do not connect a call)
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {VRI_PROVIDERS.map((p) => (
              <a
                key={p.name}
                href={p.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-start justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 transition hover:border-amber-500/50 hover:bg-slate-900"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-100 group-hover:text-amber-200">
                      {p.name}
                    </span>
                    <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                      {p.badge}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{p.desc}</p>
                </div>
                <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 group-hover:text-amber-300" />
              </a>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-6 py-4">
          {interpreterActive ? (
            <>
              <span className="inline-flex items-center gap-2 text-sm font-medium text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                Interpreter requested (AI paused). Staff, please call your VRI provider now.
              </span>
              <button
                type="button"
                onClick={onEndInterpreter}
                className="rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
              >
                Resume DeskSign Kiosk
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onConnectInterpreter(shareSummary)}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-amber-400"
              >
                <PhoneCall className="h-4 w-4" />
                Request interpreter (staff calls VRI)
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
