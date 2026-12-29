import type {
  ConversationTurn,
  PendingUtterance,
  SignSpeakRecognitionModel,
  SlrTranscriptSegment,
} from "./types";

/**
 * Relative confidence threshold below which DeskSign highlights a caution banner
 * and recommends the 1-tap Certified Human Interpreter (VRI) fallback.
 * Note: Sign-Speak's /v1 docs state confidence is a relative score, not a calibrated probability.
 */
export const LOW_CONFIDENCE_THRESHOLD = 0.65;

export interface ConfirmGateState {
  pending: PendingUtterance | null;
  history: ConversationTurn[];
  spokenCount: number;
  discardedCount: number;
}

export function createInitialGateState(): ConfirmGateState {
  return {
    pending: null,
    history: [],
    spokenCount: 0,
    discardedCount: 0,
  };
}

export function shouldRecommendInterpreter(
  pending: PendingUtterance | null,
  venueId?: string
): { recommend: boolean; reason: string | null } {
  if (!pending) return { recommend: false, reason: null };
  if (pending.confidence !== null && pending.confidence < LOW_CONFIDENCE_THRESHOLD) {
    return {
      recommend: true,
      reason: `Low relative confidence (${Math.round(pending.confidence * 100)}%). Review carefully or tap Certified Interpreter.`,
    };
  }
  if (venueId === "clinic" && pending.isFinal) {
    return {
      recommend: true,
      reason:
        "Clinical setting: use Confirm-before-speak for check-in, and tap Certified Interpreter for medical consent or dosing.",
    };
  }
  return { recommend: false, reason: null };
}

export function receiveInterimUtterance(
  state: ConfirmGateState,
  payload: {
    itemId: string;
    text: string;
    model: SignSpeakRecognitionModel;
    segments: SlrTranscriptSegment[];
    source: PendingUtterance["source"];
  }
): ConfirmGateState {
  return {
    ...state,
    pending: {
      itemId: payload.itemId,
      rawText: payload.text,
      editedText: payload.text,
      model: payload.model,
      confidence: null,
      segments: payload.segments,
      isFinal: false,
      source: payload.source,
      receivedAt: Date.now(),
    },
  };
}

export function receiveFinalUtterance(
  state: ConfirmGateState,
  payload: {
    itemId: string;
    text: string;
    model: SignSpeakRecognitionModel;
    confidence: number | null;
    segments: SlrTranscriptSegment[];
    source: PendingUtterance["source"];
    suggestedEdit?: PendingUtterance["suggestedEdit"];
  }
): ConfirmGateState {
  return {
    ...state,
    pending: {
      itemId: payload.itemId,
      rawText: payload.text,
      editedText: payload.text,
      model: payload.model,
      confidence: payload.confidence,
      segments: payload.segments,
      isFinal: true,
      source: payload.source,
      suggestedEdit: payload.suggestedEdit,
      receivedAt: Date.now(),
    },
  };
}

export function editPendingUtterance(
  state: ConfirmGateState,
  newText: string
): ConfirmGateState {
  if (!state.pending) return state;
  return {
    ...state,
    pending: {
      ...state.pending,
      editedText: newText,
    },
  };
}

export function applySuggestedEdit(state: ConfirmGateState): ConfirmGateState {
  if (!state.pending?.suggestedEdit) return state;
  const { from, to } = state.pending.suggestedEdit;
  const updated = state.pending.editedText.replace(from, to);
  return {
    ...state,
    pending: {
      ...state.pending,
      editedText: updated,
      suggestedEdit: undefined,
    },
  };
}

/**
 * Only when the Deaf guest explicitly confirms does the text cross to the Staff side
 * and become eligible for /v1/audio/speech voicing.
 */
export function confirmPendingUtterance(
  state: ConfirmGateState,
  options: { speakAloud: boolean; timestamp?: string }
): { nextState: ConfirmGateState; confirmedTurn: ConversationTurn | null } {
  if (!state.pending) {
    return { nextState: state, confirmedTurn: null };
  }
  // An unfinished (interim) caption cannot be confirmed: it may still change.
  if (!state.pending.isFinal) {
    return { nextState: state, confirmedTurn: null };
  }
  const cleanText = state.pending.editedText.trim();
  if (!cleanText) {
    return { nextState: state, confirmedTurn: null };
  }

  const wasEdited = cleanText !== state.pending.rawText.trim();
  const confirmedTurn: ConversationTurn = {
    id: `turn_${state.pending.itemId}_${Date.now()}`,
    speaker: "deaf",
    text: cleanText,
    originalRecognizedText: wasEdited ? state.pending.rawText : undefined,
    wasEditedBeforeSpeak: wasEdited,
    wasSpokenAloud: options.speakAloud,
    confidence: state.pending.confidence,
    model: state.pending.model,
    source: state.pending.source,
    timestamp:
      options.timestamp ??
      new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
  };

  return {
    confirmedTurn,
    nextState: {
      pending: null,
      history: [...state.history, confirmedTurn],
      spokenCount: state.spokenCount + (options.speakAloud ? 1 : 0),
      discardedCount: state.discardedCount,
    },
  };
}

export function discardPendingUtterance(
  state: ConfirmGateState
): ConfirmGateState {
  if (!state.pending) return state;
  return {
    ...state,
    pending: null,
    discardedCount: state.discardedCount + 1,
  };
}
