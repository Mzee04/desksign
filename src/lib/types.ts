export type VenueId = "airport" | "hotel" | "retail" | "clinic";

export type SignSpeakRecognitionModel =
  | "iris.5.glimpse"
  | "iris.5.glance"
  | "iris.5.view"
  | "iris.5.gaze";

export type SignSpeakVoice = "default-female" | "default-male";

export type SegmentStatus = "tentative" | "finalizing" | "final";

export interface SlrTranscriptSegment {
  id: string;
  start: number;
  end: number;
  text: string;
  status?: SegmentStatus;
}

export interface StaffPrompt {
  id: string;
  shortLabel: string;
  category: "greeting" | "action" | "info" | "confirm";
  englishText: string;
  aslGloss: string;
  durationSec: number;
  /**
   * Optional fill-in details. When present, englishText is a template containing
   * {key} placeholders that staff can edit before sending (defaults keep one-tap use).
   */
  fields?: StaffPromptField[];
}

export interface StaffPromptField {
  key: string;
  label: string;
  defaultValue: string;
}

export interface VenuePack {
  id: VenueId;
  name: string;
  deskTitle: string;
  tagline: string;
  accentHex: string;
  hintTerms: string[];
  hintString: string;
  vriPolicyNote: string;
  prompts: StaffPrompt[];
}

export interface ScenarioStep {
  delayMs: number;
  kind:
    | "deaf_interim"
    | "deaf_final"
    | "staff_caption"
    | "staff_prompt_suggestion";
  text: string;
  segments?: SlrTranscriptSegment[];
  confidence?: number;
  model?: SignSpeakRecognitionModel;
  suggestedEdit?: {
    from: string;
    to: string;
    reason: string;
  };
  suggestedPromptId?: string;
}

export interface SampleScenario {
  id: string;
  venueId: VenueId;
  title: string;
  badge: string;
  summary: string;
  highlightFeature: string;
  consentNote: string;
  steps: ScenarioStep[];
}

export interface PendingUtterance {
  itemId: string;
  rawText: string;
  editedText: string;
  model: SignSpeakRecognitionModel;
  confidence: number | null;
  segments: SlrTranscriptSegment[];
  isFinal: boolean;
  source: "live-webrtc" | "live-rest" | "sample-replay";
  suggestedEdit?: {
    from: string;
    to: string;
    reason: string;
  };
  receivedAt: number;
}

export interface ConversationTurn {
  id: string;
  speaker: "deaf" | "staff" | "system";
  text: string;
  originalRecognizedText?: string;
  wasEditedBeforeSpeak?: boolean;
  wasSpokenAloud?: boolean;
  aslGloss?: string;
  promptId?: string;
  generationVideoUrl?: string | null;
  confidence?: number | null;
  model?: string;
  source: "live-webrtc" | "live-rest" | "sample-replay" | "system";
  timestamp: string;
}

export interface RealtimeIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface RealtimeClientSecretResponse {
  id: string;
  object: "realtime.client_secret";
  client_secret: {
    value: string;
    expires_at: number;
  };
  session: Record<string, unknown>;
  ice_servers: RealtimeIceServer[];
}

export interface SignSpeakStatusResponse {
  liveConfigured: boolean;
  mode: "live" | "sample-replay";
  apiBase: string;
  recommendedModels: {
    fastestInterim: "iris.5.glimpse";
    balancedFinal: "iris.5.glance";
    avatarGeneration: "slg.3.md";
    speechRecognition: "asr.1";
  };
  cachedPromptCount: number;
}
