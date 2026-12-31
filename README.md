# DeskSign — Walk-Up Front-Desk ASL Kiosk (Sign-Speak IRIS 5)

**Live app:** [https://desksign.vercel.app](https://desksign.vercel.app)

**Demo video:** [https://youtu.be/z2DQTc2kRMs](https://youtu.be/z2DQTc2kRMs)

![DeskSign split-screen kiosk running the Airport sample scenario](docs/desksign-screenshot.png)

**DeskSign** is a split-screen walk-up front-desk accessibility kiosk for **airports, hotels, clinics, and retail service counters**, built for the **Sign-Speak IRIS 5 Hackathon** on the Sign-Speak `/v1` API.

Instead of forcing Deaf and Hard-of-Hearing visitors to pass sticky notes across a counter or wait for routine check-in questions, DeskSign pairs **real-time IRIS 5 sign language recognition** with **Deaf-first safety controls**:

1. **Confirm-Before-Speak Gate (Deaf-side agency):** Recognized ASL captions are not spoken or sent to staff until the guest taps **Confirm & Speak to Staff** (or edit a fingerspelled number/word inline, or discard and re-sign). Staff never hears an unapproved misrecognition.
2. **Pre-Cached Staff ASL Prompts (`slg.3.md`):** Six one-tap front-desk prompts per venue (boarding pass, ADA visual-alarm kit, allergy chart flag, refund timeline, etc.) plus custom staff replies streamed via WebRTC `slg.render` or cached server-side via `POST /v1/sign/generations`.
3. **Venue-Specific Hint Packs:** Curated domain vocabularies for Airport, Hotel, Clinic, and Retail sent to `POST /v1/realtime/client_secrets` (`asr.hint`) for staff speech captions, plus `metadata: { kiosk: true, venue }` for Sign-Speak's waiting-room priority policy.
4. **1-Tap Interpreter Request:** Always visible in the top bar and proactively surfaced whenever relative confidence falls below `0.65` or in clinical settings. Requesting an interpreter pauses AI recognition and shows staff a clear alert: "Interpreter requested. Staff, please call your VRI provider now." DeskSign does not place the call itself; the listed provider links open provider websites only.
5. **Zero-Setup 60-Second Proof (3 Scripted 1-Click Scenarios) + Live `iris.5.glimpse` WebRTC Toggle:** Try Airport Rebooking, Hotel + ADA Kit, or Clinic Low-Confidence Catch with one click (no camera or API key needed), or toggle **Live `iris.5.glimpse`** to stream from your webcam over Sign-Speak WebRTC.

---

## Sign-Speak `/v1` API Integration

All secret-key calls live strictly in Next.js server routes under `src/app/api/sign-speak/` so `SIGN_SPEAK_API_KEY` (`s8k_sk_...`) is never exposed to the browser.

| DeskSign Feature | Sign-Speak `/v1` Endpoint | Models / Options Used |
| --- | --- | --- |
| Live webcam ASL recognition + staff captions + live avatar | `POST /v1/realtime/client_secrets` → browser `POST /v1/realtime/calls` (WebRTC + RFC 8840 `PATCH` trickle ICE + `sign-speak-events` data channel) | `iris.5.glimpse` (0.86s fastest / interim), `iris.5.glance` (balanced final), `asr.1` (with venue `asr.hint`), `slg` (`default-female`, `480p` live stream), `metadata: { kiosk: true, venue }` |
| Pre-cached Staff ASL prompts | `POST /v1/sign/generations` & `GET /v1/sign/generations/{id}` (server caches the generation id by venue, prompt, avatar, and resolved text, and fetches a fresh short-lived video URL on each use; known prompt text is looked up on the server, and staff can fill in details such as room or gate) | `slg.3.md`, `avatar: "default-female"`, `size: "720p"` |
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

## Live API Usage Limit

DeskSign accepts a combined **300 new paid requests per UTC day on each server instance**, across live-session secrets, speech and signing-avatar generation. Set `DESKSIGN_DAILY_REQUEST_LIMIT` on the server to change this limit; `0` disables new paid requests. The counter resets at 00:00 UTC.

Repeated staff prompts reuse cached avatar generations, and repeated speech with the same text and voice reuses cached audio. Cached results remain available after the limit is reached. When the limit is reached, live camera signing returns to sample mode, staff replies fall back to captions, and confirmed guest text falls back to the browser's voice. Judges do not need a passcode or CAPTCHA.

**Limitation:** The counter and caches are in memory on each server instance. Vercel can run several instances, and restarts or new deployments reset the counters, so this is a request limit per instance, not a strict account-wide or dollar spending limit. Sessions that have already started can continue until closed. A shared store and a credit limit on the Sign-Speak key itself are needed for an account-wide cap.

### Tests & Verification
```bash
npm run typecheck
npm test
npm run build
```

---

## Honest Limits & Safety Notes

- **Two modes:** Without `SIGN_SPEAK_API_KEY`, DeskSign runs in clearly labelled **Sample Replay** (Demo) mode. The three 1-click scenarios are scripted timelines, not recordings of real signers, and voicing uses the browser's speech engine. With `SIGN_SPEAK_API_KEY` set on the server, **Live camera signing** uses Sign-Speak's `/v1` API (real-time recognition, staff speech captions, signing avatar generation, and speech). Sample Replay stays available and labelled either way.
- **Relative Confidence Score:** Per Sign-Speak's `/v1` documentation, `confidence` is a relative score rather than a calibrated probability. DeskSign uses `0.65` as a conservative caution threshold to surface the 1-tap Certified VRI banner, while always keeping the Confirm-before-speak gate active regardless of score.
- **Not a Replacement for Certified Interpreters:** DeskSign is designed for routine walk-up check-in friction. Medical consent, medication dosing, legal agreements, and complex disputes must escalate to a certified human ASL interpreter via the 1-tap interpreter request.
- **Prompt Cache Scope:** The pre-cached `slg.3.md` prompt map is currently in-memory per server instance (suitable for a hackathon prototype; production kiosks would back it with object storage / CDN).

---

## License

MIT © 2026 Toyyib Olamilekan Muhammed (Mzee04)
