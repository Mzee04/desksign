# DeskSign — Walk-Up Front-Desk ASL Kiosk (Sign-Speak IRIS 5)

**DeskSign** is a split-screen walk-up front-desk accessibility kiosk for **airports, hotels, clinics, and retail service counters**, built for the **Sign-Speak IRIS 5 Hackathon** on the Sign-Speak `/v1` API.

Instead of forcing Deaf and Hard-of-Hearing visitors to pass sticky notes across a counter or wait 30+ minutes for routine check-in questions, DeskSign pairs **real-time IRIS 5 sign language recognition** with **Deaf-first safety controls**:

1. **Confirm-Before-Speak Gate (Deaf-side agency):** Recognized ASL captions stay private to the Deaf guest until they tap **Confirm & Speak to Staff** (or edit a fingerspelled number/word inline, or discard and re-sign). Staff never hears an unapproved misrecognition.
2. **Pre-Cached Staff ASL Prompts (`slg.3.md`):** Six one-tap front-desk prompts per venue (boarding pass, ADA visual-alarm kit, allergy chart flag, refund timeline, etc.) plus custom staff replies streamed via WebRTC `slg.render` or cached server-side via `POST /v1/sign/generations`.
3. **Venue-Specific Hint Packs:** Curated domain vocabularies for Airport, Hotel, Clinic, and Retail sent to `POST /v1/sign/translations` (`hint`) and `POST /v1/realtime/client_secrets` (`asr.hint`), plus `metadata: { kiosk: true, venue }` for Sign-Speak's waiting-room priority policy.
4. **1-Tap Certified Human Interpreter (VRI) Fallback:** Always visible in the top bar and proactively surfaced whenever relative confidence falls below `0.65` or in clinical settings. Activating VRI pauses AI recognition immediately and keeps transcript sharing off by default unless the Deaf guest opts in.
5. **Zero-Setup 60-Second Proof (3 Consented 1-Click Scenarios) + Live `iris.5.glimpse` WebRTC Toggle:** Try Airport Rebooking, Hotel + ADA Kit, or Clinic Low-Confidence Catch with one click (no camera or API key needed), or toggle **Live `iris.5.glimpse`** to stream from your webcam over Sign-Speak WebRTC.

---

## Sign-Speak `/v1` API Integration

All secret-key calls live strictly in Next.js server routes under `src/app/api/sign-speak/` so `SIGN_SPEAK_API_KEY` (`s8k_sk_...`) is never exposed to the browser.

| DeskSign Feature | Sign-Speak `/v1` Endpoint | Models / Options Used |
| --- | --- | --- |
| Live webcam ASL recognition + staff captions + live avatar | `POST /v1/realtime/client_secrets` → browser `POST /v1/realtime/calls` (WebRTC + RFC 8840 `PATCH` trickle ICE + `sign-speak-events` data channel) | `iris.5.glimpse` (0.86s fastest / interim), `iris.5.glance` (balanced final), `asr.1` (with venue `asr.hint`), `slg` (`default-female`, `480p`), `metadata: { kiosk: true, venue }` |
| Recorded clip recognition with venue hint pack | `POST /v1/files` (`purpose` before `file`) → `POST /v1/sign/translations` & `GET /v1/sign/translations/{id}` | `iris.5.glance` / `iris.5.glimpse`, venue `hint` string |
| Pre-cached Staff ASL prompts | `POST /v1/sign/generations` & `GET /v1/sign/generations/{id}` (with server-side cache by `venue:promptId:avatar`) | `slg.3.md`, `avatar: "default-female"`, `size: "480p"` |
| Voicing confirmed Deaf-side text to staff | `POST /v1/audio/speech` (synchronous MP3 stream) | `voice: "default-female"` / `"default-male"`, `language: "en"` |

---

## Running Locally

```bash
npm install
cp .env.example .env.local
# Add your Sign-Speak /v1 secret key (s8k_sk_...) to .env.local for live mode
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Obtaining a Sign-Speak Hackathon API Key ($100 Free Credit)
1. Register at [sign-speak.com/hackathon](https://www.sign-speak.com/hackathon).
2. Activate API access at [client.sign-speak.com](https://client.sign-speak.com) with the same email to receive $100 in free hackathon API credits and create a `/v1` secret key (`s8k_sk_...`).
3. Set `SIGN_SPEAK_API_KEY=s8k_sk_...` in `.env.local` (or in your Vercel project Environment Variables).

### Tests & Verification
```bash
npm run typecheck
npm test
npm run build
```

---

## Honest Limits & Safety Notes

- **Keyless Sample Replay Mode:** Without `SIGN_SPEAK_API_KEY`, DeskSign runs in clearly labelled **Sample Replay** mode using scripted, consented scenario timelines (zero unconsented third-party ASL videos) and browser Web Speech API fallback for voicing. Setting `SIGN_SPEAK_API_KEY` enables the live Sign-Speak `/v1` routes automatically.
- **Relative Confidence Score:** Per Sign-Speak's `/v1` documentation, `confidence` is a relative score rather than a calibrated probability. DeskSign uses `0.65` as a conservative caution threshold to surface the 1-tap Certified VRI banner, while always keeping the Confirm-before-speak gate active regardless of score.
- **Not a Replacement for Certified Interpreters:** DeskSign is designed for routine walk-up check-in friction. Medical consent, medication dosing, legal agreements, and complex disputes must escalate to a certified human ASL interpreter via the 1-tap VRI fallback.
- **Prompt Cache Scope:** The pre-cached `slg.3.md` prompt map is currently in-memory per server instance (suitable for a hackathon prototype; production kiosks would back it with object storage / CDN).

---

## License

MIT © 2026 Toyyib Olamilekan Muhammed (Mzee04)
