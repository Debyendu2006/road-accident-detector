# RoadGuard SOS

RoadGuard SOS is a road-safety companion web/PWA application (Capacitor Android APK ready) that combines high-pass gravity-filtered phone accelerometer/gyroscope telemetry, GPS speed tracking, optional Bluetooth smartwatch heart-rate corroboration, server-backed SMS dispatch with `sms:` fallback, and a Google Maps Places nearby hospital finder.

> **Safety Notice:** RoadGuard SOS is a safety aid, **not a medical device**. It never diagnoses cardiac or medical conditions and does not replace official emergency services (`112` / `108` / `911`).

## Security & API Key Restrictions

### 1. Google Maps Platform Key (`VITE_GOOGLE_MAPS_API_KEY`)
Because Google Maps JS runs in the browser, you **must** restrict `VITE_GOOGLE_MAPS_API_KEY` in Google Cloud Console:
- **Application restriction:** Choose **Websites (HTTP referrers)** and allow only your trusted production & preview origins (e.g. `https://your-domain.com/*`).
- **API restriction:** Limit the key strictly to **Maps JavaScript API** and **Places API (New)**.

### 2. Server-Side SMS Provider Keys (Twilio or MSG91)
- SMS provider secrets (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` or `MSG91_AUTH_KEY`) are read **only** on the Node/Express backend (`server.ts`) via environment variables.
- Never prefix SMS provider secrets with `VITE_` or expose them in client code.
- `POST /api/sos` enforces strict input validation, IP sliding-window rate limiting, retry backoff, and blocks any `isTestMode: true` payload from dispatching real SMS alerts.

### 3. On-Device Medical & Heart-Rate Privacy
- Medical ID and emergency contacts remain strictly on-device in sanitized browser `localStorage` and are never persisted in a backend database.
- Smartwatch heart-rate baselines stay strictly in volatile memory on-device and are discarded when the session ends.

## Development & Testing

```bash
npm install
npm run dev      # Starts Express server + Vite dev middleware on port 3000
npm test         # Runs crash detection, phone-drop, and smartwatch matrix unit tests
npm run lint     # Type-checks TypeScript
npm run build    # Builds production bundle into dist/
```
