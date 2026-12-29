import type { VenueId, VenuePack } from "./types";

function formatHint(venueName: string, terms: string[]): string {
  return `${venueName} front-desk check-in vocabulary: ${terms.join(", ")}.`;
}

export const VENUE_PACKS: Record<VenueId, VenuePack> = {
  airport: {
    id: "airport",
    name: "Airport Gate Desk",
    deskTitle: "Departure & Rebooking Desk · Terminal B",
    tagline: "Gate changes, missed connections, boarding passes, and baggage transfer",
    accentHex: "#0ea5e9",
    hintTerms: [
      "boarding pass",
      "Gate B14",
      "Chicago O'Hare",
      "ORD",
      "missed connection",
      "standby list",
      "checked bag",
      "baggage claim tag",
      "wheelchair assist",
      "TSA PreCheck",
      "boarding group",
      "seat reassignment",
    ],
    hintString: "",
    vriPolicyNote:
      "For complex international customs, re-ticketing disputes, or medical-oxygen clearance, escalate to a certified VRI interpreter with one tap.",
    prompts: [
      {
        id: "air-welcome",
        shortLabel: "Welcome · Show ID / Pass",
        category: "greeting",
        englishText:
          "Welcome to Gate Desk {desk}. Please show your boarding pass or photo ID whenever you are ready.",
        fields: [{ key: "desk", label: "Desk", defaultValue: "B" }],
        aslGloss: "WELCOME GATE DESK B. PLEASE SHOW BOARDING-PASS OR PHOTO ID READY YOU.",
        durationSec: 4.5,
      },
      {
        id: "air-rebooked-b14",
        shortLabel: "Rebooked · Gate B14 Ready",
        category: "action",
        englishText:
          "Your new boarding pass for {destination} at Gate {gate} is ready. Your checked bag transfers automatically.",
        fields: [{ key: "destination", label: "Destination", defaultValue: "Chicago O'Hare" }, { key: "gate", label: "Gate", defaultValue: "B14" }],
        aslGloss: "NEW BOARDING-PASS CHICAGO O-R-D GATE B-1-4 READY. CHECKED BAG TRANSFER AUTOMATIC.",
        durationSec: 5.5,
      },
      {
        id: "air-boarding-time",
        shortLabel: "Boarding Starts in 15 Min",
        category: "info",
        englishText:
          "Pre-boarding begins in {minutes} minutes at Gate {gate}. Visual boarding alerts will flash on the gate screen.",
        fields: [{ key: "minutes", label: "Minutes", defaultValue: "15" }, { key: "gate", label: "Gate", defaultValue: "B14" }],
        aslGloss: "PRE-BOARD START 15 MINUTES GATE B-1-4. VISUAL ALERT FLASH GATE SCREEN.",
        durationSec: 5.0,
      },
      {
        id: "air-bag-tag",
        shortLabel: "Scan Bag Claim Tag",
        category: "action",
        englishText:
          "May I scan your baggage claim tag so I can confirm your suitcase is on the next flight?",
        aslGloss: "CAN SCAN YOUR BAG TAG? CONFIRM SUITCASE ON NEXT FLIGHT.",
        durationSec: 4.5,
      },
      {
        id: "air-seat-window",
        shortLabel: "Confirm Seat Preference",
        category: "confirm",
        englishText:
          "I have an aisle seat in row {aisleRow} or a window seat in row {windowRow}. Which seat do you prefer?",
        fields: [{ key: "aisleRow", label: "Aisle row", defaultValue: "12" }, { key: "windowRow", label: "Window row", defaultValue: "14" }],
        aslGloss: "HAVE AISLE SEAT ROW 12 OR WINDOW SEAT ROW 14. WHICH YOU PREFER?",
        durationSec: 5.0,
      },
      {
        id: "air-interpreter-wait",
        shortLabel: "Connecting Live Interpreter",
        category: "info",
        englishText:
          "I am connecting a certified ASL video interpreter right now. Please wait one moment.",
        aslGloss: "NOW CONNECT CERTIFIED ASL VIDEO INTERPRETER. PLEASE WAIT ONE MOMENT.",
        durationSec: 4.0,
      },
    ],
  },
  hotel: {
    id: "hotel",
    name: "Hotel Front Desk",
    deskTitle: "Guest Reception & Accessibility Services",
    tagline: "Check-in, ADA visual-alarm kits, keycards, and late checkout",
    accentHex: "#14b8a6",
    hintTerms: [
      "reservation",
      "confirmation number",
      "keycard",
      "ADA accessibility kit",
      "visual fire alarm",
      "vibrating pillow shaker",
      "doorbell strobe",
      "closed captions",
      "late checkout",
      "deposit hold",
      "elevator",
      "housekeeping",
    ],
    hintString: "",
    vriPolicyNote:
      "Use certified VRI for billing disputes, incident reports, or extended accessibility accommodation agreements.",
    prompts: [
      {
        id: "hot-welcome",
        shortLabel: "Welcome · Reservation Name",
        category: "greeting",
        englishText:
          "Welcome to the hotel. Please share your last name or reservation confirmation number.",
        aslGloss: "WELCOME HOTEL. PLEASE SHARE LAST-NAME OR CONFIRMATION NUMBER.",
        durationSec: 4.2,
      },
      {
        id: "hot-ada-kit",
        shortLabel: "ADA Visual-Alarm Kit Ready",
        category: "action",
        englishText:
          "Your room includes the ADA kit with a strobe doorbell, visual fire alarm, and vibrating pillow shaker. Housekeeping is placing it now.",
        aslGloss: "YOUR ROOM INCLUDE ADA KIT: FLASH DOORBELL, VISUAL FIRE-ALARM, VIBRATE PILLOW SHAKER. BRING NOW.",
        durationSec: 6.2,
      },
      {
        id: "hot-keycard",
        shortLabel: "Two Keycards · Floor 6",
        category: "info",
        englishText:
          "Here are {count} keycards for Room {room}. Tap your card in the elevator to reach the {floor} floor.",
        fields: [{ key: "count", label: "Keycards", defaultValue: "two" }, { key: "room", label: "Room", defaultValue: "612" }, { key: "floor", label: "Floor", defaultValue: "sixth" }],
        aslGloss: "HERE TWO KEYCARD ROOM 6-1-2. TAP CARD ELEVATOR GO FLOOR 6.",
        durationSec: 4.8,
      },
      {
        id: "hot-late-checkout",
        shortLabel: "2 PM Late Checkout Approved",
        category: "confirm",
        englishText:
          "Late checkout at {time} tomorrow is approved at no extra charge.",
        fields: [{ key: "time", label: "Checkout time", defaultValue: "2:00 PM" }],
        aslGloss: "TOMORROW LATE CHECKOUT 2 P-M APPROVED, NO EXTRA COST.",
        durationSec: 3.8,
      },
      {
        id: "hot-wifi",
        shortLabel: "Wi-Fi & Text Front Desk",
        category: "info",
        englishText:
          "Wi-Fi is free using your room number and last name. You can also text the front desk anytime.",
        aslGloss: "WIFI FREE USE ROOM NUMBER LAST-NAME. CAN TEXT FRONT-DESK ANYTIME.",
        durationSec: 4.8,
      },
      {
        id: "hot-interpreter-wait",
        shortLabel: "Connecting Live Interpreter",
        category: "info",
        englishText:
          "I am connecting a certified ASL video interpreter for you right now.",
        aslGloss: "NOW CONNECT CERTIFIED ASL VIDEO INTERPRETER FOR YOU.",
        durationSec: 3.5,
      },
    ],
  },
  clinic: {
    id: "clinic",
    name: "Clinic Check-In",
    deskTitle: "Outpatient & Urgent Care Reception",
    tagline: "Check-in, insurance card, allergies, and mandatory VRI handoff for clinical care",
    accentHex: "#f59e0b",
    hintTerms: [
      "appointment check-in",
      "insurance card",
      "co-pay",
      "penicillin allergy",
      "amoxicillin",
      "ibuprofen",
      "fever",
      "prescription refill",
      "intake form",
      "waiting room",
      "certified medical interpreter",
      "date of birth",
    ],
    hintString: "",
    vriPolicyNote:
      "Clinical safety rule: DeskSign assists front-desk check-in only. For medical history, diagnosis, medication dosing, or informed consent, always connect a certified medical VRI interpreter.",
    prompts: [
      {
        id: "cli-welcome",
        shortLabel: "Check-In · Name & DOB",
        category: "greeting",
        englishText:
          "Welcome to the clinic. Please confirm your name, date of birth, and insurance card for check-in.",
        aslGloss: "WELCOME CLINIC. PLEASE CONFIRM NAME, BIRTH-DATE, INSURANCE CARD CHECK-IN.",
        durationSec: 4.8,
      },
      {
        id: "cli-allergy-noted",
        shortLabel: "Allergy Flagged on Chart",
        category: "confirm",
        englishText:
          "I have flagged your penicillin allergy in red on your intake chart and notified the nurse.",
        aslGloss: "FLAGGED YOUR PENICILLIN ALLERGY RED ON CHART, NOTIFY NURSE ALREADY.",
        durationSec: 4.6,
      },
      {
        id: "cli-vri-room",
        shortLabel: "Medical VRI Ready in Exam Room",
        category: "action",
        englishText:
          "A certified medical ASL interpreter is being scheduled for your exam room before the doctor arrives.",
        aslGloss: "CERTIFIED MEDICAL ASL INTERPRETER SCHEDULED EXAM ROOM BEFORE DOCTOR ARRIVE.",
        durationSec: 5.0,
      },
      {
        id: "cli-visual-pager",
        shortLabel: "Take Vibrating Pager",
        category: "info",
        englishText:
          "Please take this vibrating pager. It will flash and vibrate when your exam room is ready.",
        aslGloss: "PLEASE TAKE VIBRATE PAGER. WILL FLASH VIBRATE WHEN EXAM ROOM READY.",
        durationSec: 4.4,
      },
      {
        id: "cli-copay",
        shortLabel: "No Co-Pay Today",
        category: "info",
        englishText:
          "Your insurance verified cleanly and there is no co-pay due today.",
        aslGloss: "INSURANCE VERIFIED GOOD, NO CO-PAY TODAY.",
        durationSec: 3.6,
      },
      {
        id: "cli-interpreter-now",
        shortLabel: "Connect Medical VRI Now",
        category: "action",
        englishText:
          "Let us connect a certified medical interpreter right now so every medical detail is interpreted accurately.",
        aslGloss: "LET US CONNECT CERTIFIED MEDICAL INTERPRETER NOW SO MEDICAL DETAIL 100% ACCURATE.",
        durationSec: 5.2,
      },
    ],
  },
  retail: {
    id: "retail",
    name: "Retail Service Counter",
    deskTitle: "Returns, Exchanges & Pickup Counter",
    tagline: "Order pickup, receipt lookup, warranty exchanges, and gift receipts",
    accentHex: "#8b5cf6",
    hintTerms: [
      "order pickup",
      "receipt lookup",
      "exchange",
      "refund to card",
      "store credit",
      "warranty",
      "serial number",
      "gift receipt",
      "size swap",
      "price match",
      "curbside code",
      "loyalty account",
    ],
    hintString: "",
    vriPolicyNote:
      "For financing contracts, high-value warranty claims, or accessibility escalations, tap Certified Interpreter.",
    prompts: [
      {
        id: "ret-welcome",
        shortLabel: "Welcome · Pickup or Return?",
        category: "greeting",
        englishText:
          "Welcome to the service counter. Are you picking up an online order or making a return?",
        aslGloss: "WELCOME SERVICE COUNTER. YOU PICK-UP ONLINE ORDER OR RETURN?",
        durationSec: 4.2,
      },
      {
        id: "ret-receipt",
        shortLabel: "Show Order QR or Email",
        category: "action",
        englishText:
          "Please show your order QR code or the email address used for the purchase.",
        aslGloss: "PLEASE SHOW ORDER Q-R CODE OR EMAIL USED BUY.",
        durationSec: 4.0,
      },
      {
        id: "ret-refund",
        shortLabel: "Refund Processed · 3–5 Days",
        category: "confirm",
        englishText:
          "Your refund has been processed back to your original card. It posts within {days} business days.",
        fields: [{ key: "days", label: "Business days", defaultValue: "3 to 5" }],
        aslGloss: "YOUR REFUND PROCESSED BACK ORIGINAL CARD. ARRIVE 3 TO 5 BUSINESS DAYS.",
        durationSec: 5.0,
      },
      {
        id: "ret-exchange",
        shortLabel: "Checking Back Stock",
        category: "info",
        englishText:
          "Let me check our back stock for the replacement size. I will be back in two minutes.",
        aslGloss: "I CHECK BACK STOCK REPLACEMENT SIZE. BACK 2 MINUTES.",
        durationSec: 4.2,
      },
      {
        id: "ret-pickup-ready",
        shortLabel: "Order Ready · Sign Pad",
        category: "action",
        englishText:
          "Your online order is right here. Please tap Confirm on the pin pad to complete pickup.",
        aslGloss: "YOUR ONLINE ORDER HERE. PLEASE TAP CONFIRM PIN-PAD FINISH PICK-UP.",
        durationSec: 4.5,
      },
      {
        id: "ret-interpreter-wait",
        shortLabel: "Connecting Live Interpreter",
        category: "info",
        englishText:
          "I am connecting a certified ASL video interpreter right now.",
        aslGloss: "NOW CONNECT CERTIFIED ASL VIDEO INTERPRETER.",
        durationSec: 3.5,
      },
    ],
  },
};

for (const pack of Object.values(VENUE_PACKS)) {
  pack.hintString = formatHint(pack.name, pack.hintTerms);
}

export const VENUE_LIST: VenuePack[] = [
  VENUE_PACKS.airport,
  VENUE_PACKS.hotel,
  VENUE_PACKS.clinic,
  VENUE_PACKS.retail,
];

export function getVenuePack(id: string): VenuePack {
  if (id in VENUE_PACKS) {
    return VENUE_PACKS[id as VenueId];
  }
  return VENUE_PACKS.airport;
}
