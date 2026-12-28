"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Edit3,
  Hand,
  Hospital,
  Lock,
  MessageSquare,
  PhoneCall,
  Plane,
  Play,
  Radio,
  RefreshCw,
  Send,
  ShoppingBag,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  Wand2,
} from "lucide-react";
import {
  applySuggestedEdit,
  confirmPendingUtterance,
  createInitialGateState,
  discardPendingUtterance,
  editPendingUtterance,
  LOW_CONFIDENCE_THRESHOLD,
  receiveFinalUtterance,
  receiveInterimUtterance,
  shouldRecommendInterpreter,
} from "@/lib/confirm-gate";
import { SAMPLE_SCENARIOS } from "@/lib/scenarios";
import {
  SignSpeakWebRTCClient,
  type RealtimeSessionStatus,
} from "@/lib/signspeak-webrtc";
import type {
  ConversationTurn,
  RealtimeClientSecretResponse,
  SampleScenario,
  SignSpeakRecognitionModel,
  SignSpeakStatusResponse,
  StaffPrompt,
  VenueId,
} from "@/lib/types";
import { getVenuePack, VENUE_LIST } from "@/lib/venues";
import { HintPackDrawer } from "./HintPackDrawer";
import { InterpreterModal } from "./InterpreterModal";

type FontScale = "m" | "l" | "xl";

const VENUE_ICONS: Record<VenueId, React.ComponentType<{ className?: string }>> = {
  airport: Plane,
  hotel: Building2,
  clinic: Hospital,
  retail: ShoppingBag,
};

const CAPTION_SIZE_CLASS: Record<FontScale, string> = {
  m: "text-lg leading-snug",
  l: "text-2xl leading-snug",
  xl: "text-3xl leading-tight",
};

interface ActiveStaffReplay {
  id: string;
  englishText: string;
  aslGloss?: string;
  durationSec: number;
  source: "live-webrtc" | "live-rest" | "sample-replay";
  videoUrl?: string | null;
  statusLabel: string;
  startedAt: number;
}

export function KioskApp() {
  const [venueId, setVenueId] = useState<VenueId>("airport");
  const [fontScale, setFontScale] = useState<FontScale>("l");
  const [swappedSides, setSwappedSides] = useState(false);

  const [apiStatus, setApiStatus] = useState<SignSpeakStatusResponse | null>(null);
  const [gate, setGate] = useState(() => createInitialGateState());
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);
  const [scenarioRunning, setScenarioRunning] = useState(false);
  const [highlightedPromptId, setHighlightedPromptId] = useState<string | null>(null);

  // Live WebRTC state
  const [liveToggleOn, setLiveToggleOn] = useState(false);
  const [selectedModel, setSelectedModel] =
    useState<SignSpeakRecognitionModel>("iris.5.glimpse");
  const [rtStatus, setRtStatus] = useState<RealtimeSessionStatus>("idle");
  const [rtDetail, setRtDetail] = useState<string>("");
  const [rtQueuePos, setRtQueuePos] = useState<number | null>(null);
  const [rtUsageSec, setRtUsageSec] = useState<number>(0);
  const [isSigningLive, setIsSigningLive] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);

  // Staff ASL replay & custom reply
  const [staffReplyInput, setStaffReplyInput] = useState("");
  const [activeStaffReplay, setActiveStaffReplay] =
    useState<ActiveStaffReplay | null>(null);
  const [replayProgress, setReplayProgress] = useState(0);

  // Modals & VRI state
  const [vriModalOpen, setVriModalOpen] = useState(false);
  const [interpreterActive, setInterpreterActive] = useState(false);
  const [hintDrawerOpen, setHintDrawerOpen] = useState(false);

  const webrtcRef = useRef<SignSpeakWebRTCClient | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAvatarVideoRef = useRef<HTMLVideoElement | null>(null);
  const scenarioTimersRef = useRef<number[]>([]);

  const venue = useMemo(() => getVenuePack(venueId), [venueId]);
  const vriRecommendation = useMemo(
    () => shouldRecommendInterpreter(gate.pending, venueId),
    [gate.pending, venueId]
  );

  // Check server-side Sign-Speak /v1 configuration on mount
  useEffect(() => {
    let cancelled = false;
    fetch("/api/sign-speak/status")
      .then((r) => r.json())
      .then((data: SignSpeakStatusResponse) => {
        if (!cancelled) setApiStatus(data);
      })
      .catch(() => {
        if (!cancelled) {
          setApiStatus({
            liveConfigured: false,
            mode: "sample-replay",
            apiBase: "https://api.sign-speak.com/v1",
            recommendedModels: {
              fastestInterim: "iris.5.glimpse",
              balancedFinal: "iris.5.glance",
              avatarGeneration: "slg.3.md",
              speechRecognition: "asr.1",
            },
            cachedPromptCount: 0,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Animate sample ASL prompt progress bar
  useEffect(() => {
    if (!activeStaffReplay || activeStaffReplay.videoUrl) {
      setReplayProgress(0);
      return;
    }
    const durationMs = Math.max(2500, activeStaffReplay.durationSec * 1000);
    const interval = window.setInterval(() => {
      const elapsed = Date.now() - activeStaffReplay.startedAt;
      const pct = Math.min(100, Math.round((elapsed / durationMs) * 100));
      setReplayProgress(pct);
      if (pct >= 100) {
        window.clearInterval(interval);
      }
    }, 80);
    return () => window.clearInterval(interval);
  }, [activeStaffReplay]);

  const clearScenarioTimers = useCallback(() => {
    for (const id of scenarioTimersRef.current) {
      window.clearTimeout(id);
    }
    scenarioTimersRef.current = [];
    setScenarioRunning(false);
  }, []);

  const stopLiveSession = useCallback(async () => {
    if (webrtcRef.current) {
      await webrtcRef.current.disconnect();
      webrtcRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    setIsSigningLive(false);
    setRtStatus("idle");
    setRtDetail("");
    setRtQueuePos(null);
    setLiveToggleOn(false);
  }, []);

  useEffect(() => {
    return () => {
      clearScenarioTimers();
      void webrtcRef.current?.disconnect();
    };
  }, [clearScenarioTimers]);

  const startLiveWebRTC = useCallback(async () => {
    setLiveError(null);
    setLiveToggleOn(true);

    if (!apiStatus?.liveConfigured) {
      setRtStatus("idle");
      setRtDetail(
        "Server SIGN_SPEAK_API_KEY is not set. Add your Sign-Speak /v1 secret key (s8k_sk_...) in .env.local or Vercel env vars to stream live iris.5.glimpse WebRTC."
      );
      return;
    }

    try {
      setRtStatus("minting");
      setRtDetail(`Minting client secret for ${selectedModel} (${venue.name})…`);

      const res = await fetch("/api/sign-speak/realtime/secret", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venueId,
          slrModel: selectedModel,
          includeInterimGlimpse: true,
          includeAsr: true,
          includeSlg: true,
        }),
      });

      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        throw new Error(err.error?.message || `HTTP ${res.status}`);
      }

      const secret = (await res.json()) as RealtimeClientSecretResponse;
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 1280, height: 720, facingMode: "user" },
        audio: true,
      });

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      const client = new SignSpeakWebRTCClient({
        onStatus: (status, detail, queuePos) => {
          setRtStatus(status);
          if (detail) setRtDetail(detail);
          setRtQueuePos(queuePos ?? null);
        },
        onSlrDelta: (evt) => {
          setGate((prev) =>
            receiveInterimUtterance(prev, {
              itemId: evt.item_id,
              text: evt.text,
              model: evt.model,
              segments: evt.segments,
              source: "live-webrtc",
            })
          );
        },
        onSlrDone: (evt) => {
          setIsSigningLive(false);
          setGate((prev) =>
            receiveFinalUtterance(prev, {
              itemId: evt.item_id,
              text: evt.text,
              model: evt.model,
              confidence: evt.confidence,
              segments: evt.segments,
              source: "live-webrtc",
            })
          );
        },
        onAsrDone: (evt) => {
          const text = evt.text.trim();
          if (!text) return;
          setGate((prev) => ({
            ...prev,
            history: [
              ...prev.history,
              {
                id: `asr_${evt.item_id}_${Date.now()}`,
                speaker: "staff",
                text,
                model: "asr.1",
                source: "live-webrtc",
                timestamp: new Date().toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                }),
              },
            ],
          }));
        },
        onSlgStream: (remoteStream) => {
          if (remoteAvatarVideoRef.current) {
            remoteAvatarVideoRef.current.srcObject = remoteStream;
          }
        },
        onUsageUpdate: (sec) => setRtUsageSec(sec),
        onError: (msg) => setLiveError(msg),
      });

      webrtcRef.current = client;
      await client.connect(secret, stream, apiStatus.apiBase);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to start WebRTC session";
      setLiveError(msg);
      setRtStatus("error");
      setRtDetail(msg);
    }
  }, [apiStatus, selectedModel, venue.name, venueId]);

  const handleToggleLive = () => {
    if (liveToggleOn) {
      void stopLiveSession();
    } else {
      void startLiveWebRTC();
    }
  };

  const runSampleScenario = useCallback(
    (scenario: SampleScenario) => {
      clearScenarioTimers();
      setInterpreterActive(false);
      setVenueId(scenario.venueId);
      setActiveScenarioId(scenario.id);
      setHighlightedPromptId(null);
      setActiveStaffReplay(null);
      setSpeechNotice(null);
      setGate(createInitialGateState());
      setScenarioRunning(true);

      const itemId = `sample_${scenario.id}_${Date.now()}`;

      scenario.steps.forEach((step, idx) => {
        const timer = window.setTimeout(() => {
          if (step.kind === "deaf_interim") {
            setGate((prev) =>
              receiveInterimUtterance(prev, {
                itemId,
                text: step.text,
                model: step.model ?? "iris.5.glimpse",
                segments: step.segments ?? [],
                source: "sample-replay",
              })
            );
          } else if (step.kind === "deaf_final") {
            setGate((prev) =>
              receiveFinalUtterance(prev, {
                itemId,
                text: step.text,
                model: step.model ?? "iris.5.glance",
                confidence: step.confidence ?? 0.85,
                segments: step.segments ?? [],
                source: "sample-replay",
                suggestedEdit: step.suggestedEdit,
              })
            );
            if (step.suggestedPromptId) {
              setHighlightedPromptId(step.suggestedPromptId);
            }
          }
          if (idx === scenario.steps.length - 1) {
            setScenarioRunning(false);
          }
        }, step.delayMs);
        scenarioTimersRef.current.push(timer);
      });
    },
    [clearScenarioTimers]
  );

  const speakConfirmedText = useCallback(
    async (text: string) => {
      setSpeechNotice(null);
      let liveFailure: string | null = null;
      if (apiStatus?.liveConfigured) {
        try {
          const res = await fetch("/api/sign-speak/speech", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ input: text, voice: "default-female" }),
          });
          if (res.ok) {
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const audio = new Audio(url);
            audio.onended = () => URL.revokeObjectURL(url);
            await audio.play();
            setSpeechNotice("Voiced via Sign-Speak /v1/audio/speech");
            return;
          }
          const err = (await res.json().catch(() => ({}))) as {
            error?: { code?: string; message?: string };
          };
          liveFailure =
            err.error?.code === "insufficient_credits"
              ? "Sign-Speak speech unavailable: the account has no API credits left."
              : `Sign-Speak speech unavailable (${err.error?.message || `HTTP ${res.status}`}).`;
        } catch {
          liveFailure = "Sign-Speak speech unavailable (network error).";
        }
      }

      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(text);
          utter.rate = 0.98;
          window.speechSynthesis.speak(utter);
          setSpeechNotice(
            liveFailure
              ? `${liveFailure} Read aloud with the browser's voice instead.`
              : "Sample Replay · Browser TTS (set SIGN_SPEAK_API_KEY for /v1/audio/speech)"
          );
          return;
        } catch {
          // Headless or muted browser
        }
      }
      setSpeechNotice(
        liveFailure
          ? `${liveFailure} Shown as text on the Staff screen.`
          : "Confirmed & displayed on Staff screen"
      );
    },
    [apiStatus?.liveConfigured]
  );

  const handleConfirmSpeak = (speakAloud: boolean) => {
    const { nextState, confirmedTurn } = confirmPendingUtterance(gate, {
      speakAloud,
    });
    setGate(nextState);
    if (confirmedTurn && speakAloud) {
      void speakConfirmedText(confirmedTurn.text);
    }
  };

  const handleSendStaffPrompt = async (prompt: StaffPrompt) => {
    setHighlightedPromptId(null);
    const turnId = `staff_${prompt.id}_${Date.now()}`;
    const nowTime = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    // Path 1: Live WebRTC slg.render
    if (rtStatus === "admitted" && webrtcRef.current) {
      webrtcRef.current.renderAvatarPrompt(prompt.englishText);
      const turn: ConversationTurn = {
        id: turnId,
        speaker: "staff",
        text: prompt.englishText,
        aslGloss: prompt.aslGloss,
        promptId: prompt.id,
        model: "slg.3 (WebRTC)",
        source: "live-webrtc",
        timestamp: nowTime,
      };
      setGate((prev) => ({ ...prev, history: [...prev.history, turn] }));
      setActiveStaffReplay({
        id: turnId,
        englishText: prompt.englishText,
        aslGloss: prompt.aslGloss,
        durationSec: prompt.durationSec,
        source: "live-webrtc",
        statusLabel: "LIVE WebRTC · slg.render streaming to Deaf Guest",
        startedAt: Date.now(),
      });
      return;
    }

    // Path 2: Live REST /v1/sign/generations (cached server-side)
    if (apiStatus?.liveConfigured) {
      const showCaptionFallback = (reason: string) => {
        setActiveStaffReplay({
          id: turnId,
          englishText: prompt.englishText,
          aslGloss: prompt.aslGloss,
          durationSec: prompt.durationSec,
          source: "sample-replay",
          statusLabel: `${reason} Showing captions instead.`,
          startedAt: Date.now(),
        });
      };
      const failureReason = (status: number, code?: string, message?: string) =>
        code === "insufficient_credits"
          ? "Sign-Speak avatar unavailable: the account has no API credits left."
          : `Sign-Speak avatar unavailable (${message || `HTTP ${status}`}).`;

      setActiveStaffReplay({
        id: turnId,
        englishText: prompt.englishText,
        aslGloss: prompt.aslGloss,
        durationSec: prompt.durationSec,
        source: "live-rest",
        statusLabel: "Requesting cached Sign-Speak /v1/sign/generations (slg.3.md)…",
        startedAt: Date.now(),
      });
      try {
        const res = await fetch("/api/sign-speak/generations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            venueId,
            promptId: prompt.id,
            text: prompt.englishText,
          }),
        });
        type Generation = {
          id?: string;
          status?: string;
          output?: { url?: string } | null;
          error?: { message?: string } | null;
        };
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as {
            error?: { code?: string; message?: string };
          };
          showCaptionFallback(failureReason(res.status, err.error?.code, err.error?.message));
        } else {
          const data = (await res.json()) as { cached: boolean; generation: Generation };
          let gen = data.generation ?? {};
          // Jobs are asynchronous (202 queued): poll until the avatar video is ready.
          const deadline = Date.now() + 90_000;
          while (
            !gen.output?.url &&
            gen.id &&
            gen.status !== "failed" &&
            gen.status !== "canceled" &&
            Date.now() < deadline
          ) {
            await new Promise((r) => window.setTimeout(r, 2000));
            const poll = await fetch(`/api/sign-speak/generations/${encodeURIComponent(gen.id)}`);
            if (!poll.ok) break;
            gen = (await poll.json()) as Generation;
          }
          const videoUrl = gen.output?.url ?? null;
          if (videoUrl) {
            setActiveStaffReplay({
              id: turnId,
              englishText: prompt.englishText,
              aslGloss: prompt.aslGloss,
              durationSec: prompt.durationSec,
              source: "live-rest",
              videoUrl,
              statusLabel: data.cached
                ? "LIVE · Pre-cached slg.3.md avatar prompt"
                : "LIVE · slg.3.md avatar prompt",
              startedAt: Date.now(),
            });
          } else {
            showCaptionFallback(
              gen.status === "failed"
                ? `Sign-Speak avatar generation failed${gen.error?.message ? ` (${gen.error.message})` : ""}.`
                : "Sign-Speak avatar video was not ready in time."
            );
          }
        }
      } catch {
        showCaptionFallback("Sign-Speak avatar unavailable (network error).");
      }
      setGate((prev) => ({
        ...prev,
        history: [
          ...prev.history,
          {
            id: turnId,
            speaker: "staff",
            text: prompt.englishText,
            aslGloss: prompt.aslGloss,
            promptId: prompt.id,
            model: "slg.3.md",
            source: "live-rest",
            timestamp: nowTime,
          },
        ],
      }));
      return;
    }

    // Path 3: Clearly labelled Sample Replay mode
    setGate((prev) => ({
      ...prev,
      history: [
        ...prev.history,
        {
          id: turnId,
          speaker: "staff",
          text: prompt.englishText,
          aslGloss: prompt.aslGloss,
          promptId: prompt.id,
          model: "slg.3.md (sample)",
          source: "sample-replay",
          timestamp: nowTime,
        },
      ],
    }));
    setActiveStaffReplay({
      id: turnId,
      englishText: prompt.englishText,
      aslGloss: prompt.aslGloss,
      durationSec: prompt.durationSec,
      source: "sample-replay",
      statusLabel: "SAMPLE REPLAY · Pre-cached slg.3.md Staff ASL Prompt",
      startedAt: Date.now(),
    });
  };

  const handleSendCustomStaffReply = (e: React.FormEvent) => {
    e.preventDefault();
    const text = staffReplyInput.trim();
    if (!text) return;
    setStaffReplyInput("");
    void handleSendStaffPrompt({
      id: `custom_${Date.now()}`,
      shortLabel: "Custom Staff Reply",
      category: "info",
      englishText: text,
      aslGloss: "",
      durationSec: Math.max(3, Math.min(8, Math.ceil(text.split(/\s+/).length / 2.2))),
    });
  };

  const handleConnectInterpreter = (shareSummary: boolean) => {
    clearScenarioTimers();
    if (liveToggleOn) {
      void stopLiveSession();
    }
    setInterpreterActive(true);
    setVriModalOpen(false);
    setGate((prev) => ({
      ...prev,
      pending: null,
      history: [
        ...prev.history,
        {
          id: `vri_${Date.now()}`,
          speaker: "system",
          text: shareSummary
            ? "Certified Human Interpreter (VRI) activated · AI paused · Guest consented to share confirmed desk summary."
            : "Certified Human Interpreter (VRI) activated · AI paused · No prior transcript shared.",
          source: "system",
          timestamp: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        },
      ],
    }));
  };

  const handleResetDesk = () => {
    clearScenarioTimers();
    setGate(createInitialGateState());
    setActiveScenarioId(null);
    setHighlightedPromptId(null);
    setActiveStaffReplay(null);
    setSpeechNotice(null);
    setInterpreterActive(false);
  };

  const deafPane = (
    <section
      aria-label="Deaf Guest Side"
      className="flex flex-col rounded-2xl border border-sky-500/30 bg-[#0c1324] shadow-xl"
    >
      {/* Pane Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
            <Hand className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">Deaf Guest Side</h2>
            <p className="text-xs text-slate-400">
              Sign to camera · Review &amp; Confirm before Staff hears anything
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
              rtStatus === "admitted"
                ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40"
                : "bg-sky-500/10 text-sky-300 ring-1 ring-sky-500/30"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                rtStatus === "admitted" ? "bg-emerald-400" : "bg-sky-400"
              }`}
            />
            {rtStatus === "admitted"
              ? `LIVE · ${selectedModel}`
              : "SAMPLE REPLAY · Sign-Speak /v1"}
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-4 p-5">
        {/* Live WebRTC Panel (shown when Live Toggle is ON) */}
        {liveToggleOn && (
          <div className="rounded-xl border border-sky-500/40 bg-slate-950/90 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radio
                  className={`h-4 w-4 ${
                    rtStatus === "admitted" ? "text-emerald-400" : "text-sky-400"
                  }`}
                />
                <span className="text-sm font-semibold text-white">
                  Live Sign-Speak WebRTC (<code>/v1/realtime/calls</code>)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Select IRIS 5 model"
                  value={selectedModel}
                  onChange={(e) =>
                    setSelectedModel(e.target.value as SignSpeakRecognitionModel)
                  }
                  disabled={rtStatus === "admitted" || rtStatus === "connecting"}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200"
                >
                  <option value="iris.5.glimpse">iris.5.glimpse (0.86s fastest)</option>
                  <option value="iris.5.glance">iris.5.glance (balanced + glimpse interim)</option>
                  <option value="iris.5.view">iris.5.view (highest short-utterance)</option>
                </select>
                <button
                  type="button"
                  onClick={() => void stopLiveSession()}
                  className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-700"
                >
                  Close Live
                </button>
              </div>
            </div>

            {!apiStatus?.liveConfigured ? (
              <div className="mt-3 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
                <p className="font-semibold text-amber-200">
                  Live API key not configured on this server (Sample Replay works now)
                </p>
                <p className="mt-1 text-amber-100/90">
                  To activate live <code>iris.5.glimpse</code> WebRTC: register at{" "}
                  <code>sign-speak.com/hackathon</code>, activate your $100 free credit at{" "}
                  <code>client.sign-speak.com</code>, and set{" "}
                  <code>SIGN_SPEAK_API_KEY=s8k_sk_...</code> in <code>.env.local</code> or Vercel
                  Environment Variables.
                </p>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <div className="relative overflow-hidden rounded-lg border border-slate-800 bg-black">
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="h-44 w-full object-cover"
                  />
                  <div
                    role="status"
                    className={`absolute bottom-2 left-2 right-2 rounded-md bg-black/75 px-2.5 py-1 text-xs ${
                      rtStatus === "error" ? "text-rose-200" : "text-slate-200"
                    }`}
                  >
                    {rtDetail || rtStatus}
                    {rtQueuePos ? ` · Queue #${rtQueuePos}` : ""}
                    {rtUsageSec > 0 ? ` · ${rtUsageSec.toFixed(1)}s billed` : ""}
                  </div>
                </div>
                {liveError && liveError !== rtDetail && (
                  <p role="alert" className="text-xs text-rose-300">Error: {liveError}</p>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={rtStatus !== "admitted" || isSigningLive}
                    onClick={() => {
                      if (webrtcRef.current?.startSigning()) {
                        setIsSigningLive(true);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 disabled:opacity-40"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Start Signing (slr.start)
                  </button>
                  <button
                    type="button"
                    disabled={rtStatus !== "admitted" || !isSigningLive}
                    onClick={() => {
                      webrtcRef.current?.stopSigning();
                      setIsSigningLive(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    <Square className="h-3.5 w-3.5" />
                    Finish Utterance (slr.stop)
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Interpreter Active Privacy Shield */}
        {interpreterActive && (
          <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <PhoneCall className="h-5 w-5 text-amber-400" />
                <div>
                  <p className="text-sm font-semibold text-amber-100">
                    Certified Human Interpreter (VRI) Active
                  </p>
                  <p className="text-xs text-amber-200/85">
                    Sign-Speak AI recognition is paused for privacy while your interpreter is connected.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInterpreterActive(false)}
                className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                Resume AI Kiosk
              </button>
            </div>
          </div>
        )}

        {/* Incoming Staff ASL Prompt Stage */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-teal-300">
              Staff Reply in ASL + Large Captions
            </span>
            {activeStaffReplay && (
              <span className="rounded-full bg-teal-500/15 px-2.5 py-0.5 text-[11px] font-medium text-teal-200">
                {activeStaffReplay.statusLabel}
              </span>
            )}
          </div>

          {activeStaffReplay ? (
            <div className="mt-3 space-y-3" aria-live="polite">
              {activeStaffReplay.source === "live-webrtc" ? (
                <video
                  ref={remoteAvatarVideoRef}
                  autoPlay
                  playsInline
                  className="h-44 w-full rounded-lg border border-slate-800 bg-black object-contain"
                />
              ) : activeStaffReplay.videoUrl ? (
                <video
                  src={activeStaffReplay.videoUrl}
                  autoPlay
                  controls
                  playsInline
                  className="h-44 w-full rounded-lg border border-slate-800 bg-black object-contain"
                />
              ) : (
                <div className="rounded-lg border border-teal-500/30 bg-gradient-to-br from-slate-900 via-[#0d1d2d] to-slate-900 p-4">
                  <div className="flex items-center justify-between text-xs text-teal-300">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Play className="h-3.5 w-3.5 fill-teal-400 text-teal-400" />
                      {activeStaffReplay.source === "sample-replay"
                        ? "Sample ASL Avatar Preview (slg.3.md)"
                        : "Generating slg.3.md Avatar…"}
                    </span>
                    <span>{replayProgress}%</span>
                  </div>
                  <p className={`mt-2.5 font-semibold text-white ${CAPTION_SIZE_CLASS[fontScale]}`}>
                    “{activeStaffReplay.englishText}”
                  </p>
                  {activeStaffReplay.aslGloss && (
                    <p className="mt-2 font-mono text-xs tracking-wide text-teal-200/80">
                      ASL GLOSS: {activeStaffReplay.aslGloss}
                    </p>
                  )}
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-teal-400 transition-all duration-100"
                      style={{ width: `${replayProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-2.5 flex min-h-[64px] items-center justify-center rounded-lg border border-dashed border-slate-800 bg-slate-900/30 px-4 text-center text-xs text-slate-400">
              When front-desk staff taps a pre-cached ASL prompt or replies, the signing avatar &amp;
              large captions appear here immediately.
            </div>
          )}
        </div>

        {/* CONFIRM BEFORE SPEAK GATE */}
        <div
          className={`flex-1 rounded-2xl border p-5 transition ${
            gate.pending
              ? vriRecommendation.recommend
                ? "border-amber-400/70 bg-amber-950/20"
                : "border-sky-400/70 bg-sky-950/20 kiosk-live-ring"
              : "border-slate-800 bg-slate-900/40"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-sky-400" />
              <span className="text-xs font-bold uppercase tracking-wider text-sky-300">
                Confirm Before Speak Gate
              </span>
            </div>
            {gate.pending ? (
              <div className="flex items-center gap-2 text-xs">
                <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-slate-300">
                  {gate.pending.model}
                </span>
                {gate.pending.confidence !== null && (
                  <span
                    className={`rounded-md px-2 py-0.5 font-semibold ${
                      gate.pending.confidence < LOW_CONFIDENCE_THRESHOLD
                        ? "bg-amber-500/20 text-amber-300"
                        : "bg-emerald-500/20 text-emerald-300"
                    }`}
                    title="Sign-Speak relative confidence score (not a calibrated probability)"
                  >
                    Confidence {Math.round(gate.pending.confidence * 100)}%
                  </span>
                )}
              </div>
            ) : (
              <span className="text-xs text-slate-400">
                Nothing is voiced until you tap Confirm
              </span>
            )}
          </div>

          {!gate.pending ? (
            <div className="mt-6 flex flex-col items-center justify-center py-6 text-center">
              <p className="max-w-md text-base text-slate-300">
                Tap any <strong>1-Click Scenario</strong> above for an instant zero-setup proof, or
                toggle <strong>Live iris.5.glimpse WebRTC</strong> to sign with your camera.
              </p>
              {speechNotice && (
                <p role="status" className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-300">
                  <Volume2 className="h-3.5 w-3.5" />
                  {speechNotice}
                </p>
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {/* Interim vs Final segment badges */}
              {!gate.pending.isFinal && gate.pending.segments.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {gate.pending.segments.map((seg) => (
                    <span
                      key={seg.id}
                      className={`rounded-lg px-2.5 py-1 text-sm ${
                        seg.status === "final"
                          ? "bg-slate-800 text-white"
                          : seg.status === "finalizing"
                            ? "bg-sky-500/20 text-sky-100"
                            : "border border-dashed border-sky-400/50 text-sky-300"
                      }`}
                    >
                      {seg.text}
                    </span>
                  ))}
                </div>
              )}

              {/* Editable high-contrast caption */}
              <div>
                <label
                  htmlFor="confirm-caption-input"
                  className="mb-1.5 flex items-center justify-between text-xs text-slate-400"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Edit3 className="h-3.5 w-3.5" />
                    {gate.pending.isFinal
                      ? "Review or edit before voicing to front-desk staff:"
                      : "Recognizing signing live (waiting for final utterance)…"}
                  </span>
                  <span className="text-slate-400">Private to Deaf guest</span>
                </label>
                <textarea
                  id="confirm-caption-input"
                  rows={2}
                  value={gate.pending.editedText}
                  onChange={(e) => setGate((prev) => editPendingUtterance(prev, e.target.value))}
                  className={`w-full rounded-xl border border-slate-700 bg-slate-950/90 p-3.5 font-semibold text-white focus:border-sky-400 focus:outline-none ${CAPTION_SIZE_CLASS[fontScale]}`}
                />
              </div>

              {/* One-tap Suggested Edit Chip (demonstrates catching a slip before voicing) */}
              {gate.pending.suggestedEdit && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/40 bg-sky-500/10 p-3 text-xs">
                  <div className="text-sky-100">
                    <span className="font-semibold">Catch before speaking: </span>
                    {gate.pending.suggestedEdit.reason}
                  </div>
                  <button
                    type="button"
                    onClick={() => setGate((prev) => applySuggestedEdit(prev))}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-300"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    Fix “{gate.pending.suggestedEdit.from}” → “{gate.pending.suggestedEdit.to}”
                  </button>
                </div>
              )}

              {/* Low-confidence / Clinical VRI Recommendation Banner */}
              {vriRecommendation.recommend && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/50 bg-amber-500/15 p-3 text-xs text-amber-100">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <span>{vriRecommendation.reason}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setVriModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
                  >
                    <PhoneCall className="h-3.5 w-3.5" />
                    Tap Certified Interpreter
                  </button>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={!gate.pending.editedText.trim()}
                  onClick={() => handleConfirmSpeak(true)}
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-base font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:opacity-40"
                >
                  <Volume2 className="h-5 w-5" />
                  Confirm &amp; Speak to Staff
                </button>
                <button
                  type="button"
                  disabled={!gate.pending.editedText.trim()}
                  onClick={() => handleConfirmSpeak(false)}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-3 text-sm font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-40"
                >
                  <Check className="h-4 w-4" />
                  Text Only
                </button>
                <button
                  type="button"
                  onClick={() => setGate((prev) => discardPendingUtterance(prev))}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm font-semibold text-rose-300 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-4 w-4" />
                  Discard
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );

  const staffPane = (
    <section
      aria-label="Front-Desk Staff Side"
      className="flex flex-col rounded-2xl border border-slate-800 bg-[#0d1424] shadow-xl"
    >
      {/* Pane Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300">
            <MessageSquare className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">Front-Desk Staff Side</h2>
            <p className="text-xs text-slate-400">{venue.deskTitle}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setHintDrawerOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-sky-300 hover:border-sky-500/50 hover:bg-slate-800"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Hint Pack ({venue.hintTerms.length} terms)
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-4 p-5">
        {/* Confirmed Conversation Transcript */}
        <div className="flex min-h-[210px] flex-1 flex-col rounded-xl border border-slate-800 bg-slate-950/60 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Confirmed Desk Transcript
            </span>
            <span className="text-[11px] text-slate-400">
              {gate.spokenCount} voiced · {gate.discardedCount} discarded privately
            </span>
          </div>

          {gate.history.length === 0 ? (
            <div className="flex flex-1 items-center justify-center text-center text-sm text-slate-400">
              Only confirmed Deaf guest messages appear here. Staff never sees unconfirmed drafts.
            </div>
          ) : (
            <div
              className="max-h-[260px] space-y-2.5 overflow-y-auto pr-1"
              role="log"
              aria-live="polite"
              aria-label="Confirmed desk transcript"
            >
              {gate.history.map((turn) => (
                <div
                  key={turn.id}
                  className={`rounded-xl p-3 text-sm ${
                    turn.speaker === "deaf"
                      ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-50"
                      : turn.speaker === "staff"
                        ? "border border-indigo-500/30 bg-indigo-500/10 text-indigo-50"
                        : "border border-amber-500/30 bg-amber-500/10 text-amber-100"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] opacity-80">
                    <span className="font-semibold uppercase tracking-wide">
                      {turn.speaker === "deaf"
                        ? "Deaf Guest (Confirmed)"
                        : turn.speaker === "staff"
                          ? "Staff → ASL Avatar"
                          : "Kiosk System"}
                    </span>
                    <div className="flex items-center gap-2">
                      {turn.wasEditedBeforeSpeak && (
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-medium text-sky-200">
                          Edited before speak
                        </span>
                      )}
                      {turn.wasSpokenAloud && (
                        <span className="inline-flex items-center gap-1 text-emerald-300">
                          <Volume2 className="h-3 w-3" />
                          Voiced
                        </span>
                      )}
                      <span>{turn.timestamp}</span>
                    </div>
                  </div>
                  <p className="mt-1.5 text-base font-medium leading-snug">{turn.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Pre-Cached Staff ASL Prompts */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
              Pre-Cached Staff ASL Prompts ({venue.name})
            </span>
            <span className="text-[11px] text-slate-400">
              1 tap → <code>slg.3.md</code> avatar + captions
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {venue.prompts.map((prompt) => {
              const isHighlighted = highlightedPromptId === prompt.id;
              return (
                <button
                  key={prompt.id}
                  type="button"
                  onClick={() => void handleSendStaffPrompt(prompt)}
                  className={`group flex flex-col items-start rounded-xl border p-3 text-left transition ${
                    isHighlighted
                      ? "border-teal-400 bg-teal-500/15 ring-2 ring-teal-400/40"
                      : "border-slate-800 bg-slate-900/70 hover:border-indigo-400/50 hover:bg-slate-900"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white group-hover:text-teal-200">
                      {prompt.shortLabel}
                    </span>
                    <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                      {prompt.durationSec}s
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                    {prompt.englishText}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Staff Reply -> ASL */}
        <form onSubmit={handleSendCustomStaffReply} className="flex gap-2">
          <input
            type="text"
            value={staffReplyInput}
            onChange={(e) => setStaffReplyInput(e.target.value)}
            placeholder="Type a custom staff reply to send as ASL + captions…"
            aria-label="Custom staff reply"
            className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-white placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!staffReplyInput.trim()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-indigo-500 px-4 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
            Sign Reply
          </button>
        </form>
      </div>
    </section>
  );

  return (
    <div className="mx-auto flex min-h-screen max-w-[1480px] flex-col px-4 py-4 sm:px-6 lg:px-8">
      {/* Top Kiosk Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800/90 bg-[#0c1324]/95 px-4 py-2.5 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-teal-400 text-slate-950 shadow-md shadow-sky-500/20">
            <Hand className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-white">DeskSign</h1>
              <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
                Sign-Speak IRIS 5 · /v1
              </span>
            </div>
            <p className="hidden text-[11px] text-slate-400 2xl:block">
              Walk-up split-screen ASL kiosk · Confirm before speak · 1-tap certified VRI
            </p>
          </div>
        </div>

        {/* Venue Switcher */}
        <nav aria-label="Venue selector" className="flex flex-wrap items-center gap-1.5">
          {VENUE_LIST.map((v) => {
            const Icon = VENUE_ICONS[v.id];
            const active = v.id === venueId;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => setVenueId(v.id)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-white text-slate-950 shadow"
                    : "bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {v.name.split(" ")[0]}
              </button>
            );
          })}
        </nav>

        {/* Global Kiosk Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Font Scale */}
          <div
            className="inline-flex rounded-xl border border-slate-800 bg-slate-950 p-0.5 text-xs"
            role="group"
            aria-label="Caption size"
          >
            {(["m", "l", "xl"] as FontScale[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setFontScale(s)}
                aria-pressed={fontScale === s}
                aria-label={`Caption size ${s.toUpperCase()}`}
                className={`rounded-lg px-2.5 py-1 font-semibold uppercase ${
                  fontScale === s
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          {/* Swap Sides */}
          <button
            type="button"
            onClick={() => setSwappedSides((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            title="Flip left/right countertop layout"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Flip
          </button>

          {/* Live WebRTC Toggle */}
          <button
            type="button"
            onClick={handleToggleLive}
            aria-pressed={liveToggleOn}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              liveToggleOn
                ? "bg-emerald-500 text-slate-950 shadow shadow-emerald-500/20"
                : "border border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            {liveToggleOn ? "Live WebRTC ON" : "Live iris.5.glimpse"}
          </button>

          {/* 1-Tap Certified Human Interpreter Fallback */}
          <button
            type="button"
            onClick={() => setVriModalOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              interpreterActive
                ? "bg-amber-400 text-slate-950"
                : "border border-amber-500/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
            }`}
          >
            <PhoneCall className="h-3.5 w-3.5" />
            {interpreterActive ? "VRI Active" : "Certified Interpreter"}
          </button>
        </div>
      </header>

      {/* Zero-Setup 60-Second Proof Strip: 3 Consented 1-Click Scenarios */}
      <div className="mt-4 rounded-2xl border border-slate-800/80 bg-slate-950/70 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-200">
              <Play className="h-3 w-3 text-sky-400" />
              Try a 1-Click Scenario (Sample Replay · No Camera Needed)
            </span>
            {SAMPLE_SCENARIOS.map((sc) => {
              const isCurrent = activeScenarioId === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => runSampleScenario(sc)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    isCurrent
                      ? "border-sky-400 bg-sky-500/20 text-white"
                      : "border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-600 hover:text-white"
                  }`}
                >
                  <span>{sc.title}</span>
                  {isCurrent && scenarioRunning && (
                    <span className="h-2 w-2 animate-pulse rounded-full bg-sky-400" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden text-xs text-slate-400 xl:inline">
              {apiStatus?.liveConfigured ? (
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Server API key active
                </span>
              ) : (
                "Keyless Sample Replay active · Live /v1 routes ready"
              )}
            </span>
            <button
              type="button"
              onClick={handleResetDesk}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-400 hover:text-white"
            >
              <RefreshCw className="h-3 w-3" />
              Reset Desk
            </button>
          </div>
        </div>
      </div>

      {/* Main Split-Screen Kiosk */}
      <main className="mt-4 grid flex-1 grid-cols-1 gap-4 lg:grid-cols-2">
        {swappedSides ? (
          <>
            {staffPane}
            {deafPane}
          </>
        ) : (
          <>
            {deafPane}
            {staffPane}
          </>
        )}
      </main>

      {/* Honest Footer */}
      <footer className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-900 pt-3 text-xs text-slate-400">
        <span>
          DeskSign · Built for the Sign-Speak IRIS 5 Hackathon · Powered by Sign-Speak{" "}
          <code>/v1/realtime/calls</code>, <code>/v1/sign/translations</code>,{" "}
          <code>/v1/sign/generations</code> &amp; <code>/v1/audio/speech</code>.
        </span>
        <span>
          AI sign translation assists check-in only — use 1-tap Certified VRI for medical, legal, or
          high-stakes consent.
        </span>
      </footer>

      <InterpreterModal
        open={vriModalOpen}
        venue={venue}
        history={gate.history}
        reason={vriRecommendation.reason}
        interpreterActive={interpreterActive}
        onClose={() => setVriModalOpen(false)}
        onConnectInterpreter={handleConnectInterpreter}
        onEndInterpreter={() => {
          setInterpreterActive(false);
          setVriModalOpen(false);
        }}
      />

      <HintPackDrawer
        open={hintDrawerOpen}
        venue={venue}
        onClose={() => setHintDrawerOpen(false)}
      />
    </div>
  );
}
