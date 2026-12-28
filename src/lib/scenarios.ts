import type { SampleScenario } from "./types";

/**
 * Three 1-click scenarios for zero-setup evaluation (no camera or API key required).
 * Clearly labelled as SAMPLE REPLAY — synthesized timing & Sign-Speak /v1 event shapes
 * with zero unconsented third-party video recordings.
 */
export const SAMPLE_SCENARIOS: SampleScenario[] = [
  {
    id: "airport-rebook",
    venueId: "airport",
    title: "Airport Gate Rebooking",
    badge: "Scenario 1 · Airport",
    summary:
      "Missed connection to Chicago O'Hare (ORD). Shows iris.5.glimpse interim captions, Confirm-before-speak inline edit (Gate B40 -> Gate B14), and pre-cached staff ASL reply.",
    highlightFeature: "Inline edit in Confirm-before-speak gate",
    consentNote:
      "SAMPLE REPLAY · Consented scripted scenario simulating Sign-Speak /v1 WebRTC events (no third-party video).",
    steps: [
      {
        delayMs: 350,
        kind: "deaf_interim",
        model: "iris.5.glimpse",
        text: "I missed my connection to Chicago...",
        segments: [
          {
            id: "seg_air_1",
            start: 0.0,
            end: 1.4,
            status: "final",
            text: "I missed my connection",
          },
          {
            id: "seg_air_2",
            start: 1.4,
            end: 2.3,
            status: "tentative",
            text: "to Chicago...",
          },
        ],
      },
      {
        delayMs: 1100,
        kind: "deaf_interim",
        model: "iris.5.glimpse",
        text: "I missed my connection to Chicago O'Hare. Can you rebook me at Gate B40 and check my bag?",
        segments: [
          {
            id: "seg_air_1",
            start: 0.0,
            end: 1.4,
            status: "final",
            text: "I missed my connection to Chicago O'Hare.",
          },
          {
            id: "seg_air_2",
            start: 1.4,
            end: 3.1,
            status: "finalizing",
            text: "Can you rebook me at Gate B40",
          },
          {
            id: "seg_air_3",
            start: 3.1,
            end: 4.0,
            status: "tentative",
            text: "and check my bag?",
          },
        ],
      },
      {
        delayMs: 1850,
        kind: "deaf_final",
        model: "iris.5.glance",
        confidence: 0.84,
        text: "I missed my connection to Chicago O'Hare. Can you rebook me at Gate B40 and check my bag?",
        segments: [
          {
            id: "seg_air_1",
            start: 0.0,
            end: 1.4,
            status: "final",
            text: "I missed my connection to Chicago O'Hare.",
          },
          {
            id: "seg_air_2",
            start: 1.4,
            end: 4.0,
            status: "final",
            text: "Can you rebook me at Gate B40 and check my bag?",
          },
        ],
        suggestedEdit: {
          from: "Gate B40",
          to: "Gate B14",
          reason: "Fingerspelled number slip caught before voicing to staff",
        },
        suggestedPromptId: "air-rebooked-b14",
      },
    ],
  },
  {
    id: "hotel-ada-kit",
    venueId: "hotel",
    title: "Hotel Check-In + ADA Kit",
    badge: "Scenario 2 · Hotel",
    summary:
      "Late check-in requesting a visual fire-alarm & vibrating pillow-shaker kit. Shows sub-second iris.5.glimpse recognition, instant Confirm & Speak, and staff ASL prompt.",
    highlightFeature: "Fast 0.86s glimpse flow + pre-cached ASL prompt",
    consentNote:
      "SAMPLE REPLAY · Consented scripted scenario simulating Sign-Speak /v1 WebRTC events (no third-party video).",
    steps: [
      {
        delayMs: 300,
        kind: "deaf_interim",
        model: "iris.5.glimpse",
        text: "Checking in under Muhammed...",
        segments: [
          {
            id: "seg_hot_1",
            start: 0.0,
            end: 1.2,
            status: "tentative",
            text: "Checking in under Muhammed...",
          },
        ],
      },
      {
        delayMs: 1150,
        kind: "deaf_final",
        model: "iris.5.glimpse",
        confidence: 0.91,
        text: "Hi, I am checking in under Muhammed. Can I get the ADA visual fire alarm and vibrating pillow shaker kit?",
        segments: [
          {
            id: "seg_hot_1",
            start: 0.0,
            end: 1.7,
            status: "final",
            text: "Hi, I am checking in under Muhammed.",
          },
          {
            id: "seg_hot_2",
            start: 1.7,
            end: 4.1,
            status: "final",
            text: "Can I get the ADA visual fire alarm and vibrating pillow shaker kit?",
          },
        ],
        suggestedPromptId: "hot-ada-kit",
      },
    ],
  },
  {
    id: "clinic-allergy",
    venueId: "clinic",
    title: "Clinic Check-In · Low-Confidence VRI Catch",
    badge: "Scenario 3 · Clinic",
    summary:
      "Urgent-care check-in with penicillin allergy. Recognition returns 0.58 confidence — Confirm-before-speak blocks auto-voicing and surfaces 1-tap Certified Medical VRI.",
    highlightFeature: "Low-confidence safety block + 1-tap Certified VRI",
    consentNote:
      "SAMPLE REPLAY · Consented scripted scenario simulating Sign-Speak /v1 WebRTC events (no third-party video).",
    steps: [
      {
        delayMs: 350,
        kind: "deaf_interim",
        model: "iris.5.glimpse",
        text: "I have a fever and allergy to...",
        segments: [
          {
            id: "seg_cli_1",
            start: 0.0,
            end: 1.6,
            status: "tentative",
            text: "I have a fever and allergy to...",
          },
        ],
      },
      {
        delayMs: 1350,
        kind: "deaf_final",
        model: "iris.5.glance",
        confidence: 0.58,
        text: "I have a high fever and I am allergic to pencil.",
        segments: [
          {
            id: "seg_cli_1",
            start: 0.0,
            end: 3.4,
            status: "final",
            text: "I have a high fever and I am allergic to pencil.",
          },
        ],
        suggestedEdit: {
          from: "pencil",
          to: "penicillin",
          reason:
            "Low-confidence (0.58) medical term — Confirm gate prevents voicing an unsafe misrecognition",
        },
        suggestedPromptId: "cli-allergy-noted",
      },
    ],
  },
];
