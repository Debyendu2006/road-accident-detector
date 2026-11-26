# RoadGuard SOS — AI QA & Automated Test Suite

Give this file to any AI coding or browser-testing assistant (e.g., Claude Code, ChatGPT, Gemini, or a Playwright/browser-use agent) to inspect, run, and verify **RoadGuard SOS** end-to-end without performing dangerous real-world tests.

---

## 1. Prompt to Give Another AI

Copy and paste this instruction along with this file:

> Review the RoadGuard SOS codebase and run all verification checks in `AI_TEST_PLAN.md`. Start the dev server (`npm run dev` on port `3000`), verify all TypeScript types (`npm run lint`) and production build (`npm run build`), then execute every functional, safety, persistence, and responsive UI test case (`TC-01` through `TC-09`). Report any failing assertions, console errors, broken selectors, or safety regressions.

---

## 1A. Real Implementation vs. Prototype Status (For Reviewers)

- **Real & Working in Browser Web App:**
  - Continuous browser GPS tracking (`navigator.geolocation.watchPosition`) with accuracy (`±m`) and live speed (`km/h`).
  - Hardware accelerometer & orientation stream (`DeviceMotionEvent` / `DeviceOrientationEvent`) feeding a rolling 3-second crash fusion window (`evaluateRollingSensorWindow` in `src/utils/crashEngine.ts`) to reject transient jolts.
  - 30-second countdown modal with Web Audio API dual-tone siren (`src/utils/alarmAudio.ts`), device vibration, `"I'm OK"` cancellation, and 1.5s **Hold for Immediate SOS**.
  - Multi-channel emergency payload dispatch (`sms:` URI, `https://wa.me/...` WhatsApp fallback, `tel:` primary contact quick call, clipboard copy, and offline network detection).
  - Live Google Maps & Places API (New) hospital finder (`Place.searchNearby`) and driving route calculation (`Route.computeRoutes`).
  - Persistent local storage (`localStorage`) for emergency contacts, medical ID, incident logs, and build checklist.
- **Simulated / Requires Native Android (Kotlin) + Backend:**
  - Car Bluetooth pairing & `ActivityRecognitionClient` auto-start are simulated toggles in the web app (native Android requires a Foreground Service).
  - Direct background SMS sending without user tap requires a backend SMS gateway (e.g., Twilio) or native Android `SEND_SMS`.
  - Safe Bench Simulator buttons (`Simulate Car Impact`, `Simulate Bike Fall`, `Test Speed Bump`) inject synthetic telemetry spikes for safe testing.

---

## 2. Application Architecture Reference

- **App Entry:** `src/App.tsx`
- **Core Logic:** `src/utils/crashEngine.ts`, `src/utils/alarmAudio.ts`, `src/utils/storage.ts`
- **Views:**
  - `Drive Monitor` (`src/components/DriveMonitorView.tsx`)
  - `Hospital Map` (`src/components/HospitalMapView.tsx`)
  - `Contacts & ID` (`src/components/ContactsMedicalView.tsx`)
  - `Build Guide` (`src/components/BuildGuideView.tsx`)
  - `Countdown Overlay` (`src/components/CountdownOverlay.tsx`)
- **Persistent `localStorage` Keys:**
  - `roadguard_contacts_v1`
  - `roadguard_medical_v1`
  - `roadguard_alert_logs_v1`
  - `roadguard_build_checklist_v1`
- **Crash Detection Thresholds (`CRASH_THRESHOLDS` in `src/utils/crashEngine.ts`):**
  - Car impact threshold: `>= 4.0g`
  - Bike impact threshold: `>= 3.5g`
  - Pre-impact minimum speed: `>= 25 km/h`
  - Speed drop delta: `>= 20 km/h` and post-impact speed `<= 8 km/h`
  - Bike fall roll angle: `>= 55°` (or sustained stillness `>= 2s`)

---

## 3. Functional & Safety Test Cases (For Browser / AI Agents)

### TC-01: Driving Mode & Vehicle Profile Switching
1. Open the app at `http://localhost:3000`.
2. Confirm the top bar shows `RoadGuard SOS`, navigation tabs (`Drive Monitor`, `Hospital Map`, `Contacts & ID`, `Build Guide`), and `Trigger SOS`.
3. Click `Bike` under **Vehicle Profile**; confirm the subtitle updates to `Two-Wheeler Lean Profile` and the waveform threshold label updates to `Crash Threshold: 3.5g`.
4. Click `Car` under **Vehicle Profile**; confirm threshold returns to `4.0g`.
5. Toggle `Car Audio Paired` off (`Bluetooth Unpaired`); confirm Driving Mode switches to `Standby` (`Start Driving Mode` button appears). Toggle it back on (`Car Audio Paired`) while `In-Vehicle Motion` is `YES`; confirm Driving Mode auto-arms (`Driving Mode On`).

### TC-02: Simulated Car Crash & "I'm OK" Cancellation
1. On `Drive Monitor`, click `Simulate Car Impact (6.2g + Stop)`.
2. **Expected:**
   - Fullscreen dialog appears (`role="dialog"`, `aria-label="Emergency Crash Countdown"`).
   - Countdown starts at `30` and decrements every second.
   - `Mute Alarm` button toggles to `Unmute Alarm`.
3. Wait 2–3 seconds, then click `I'm OK — Cancel Alert`.
4. **Expected:**
   - Countdown modal closes immediately.
   - **Recent Sensor & Alert Events** table logs a new row with Trigger `Crash Sensor` and Outcome `Cancelled by User`.

### TC-03: Bike Fall, Immediate Hold-to-SOS, Fallbacks & 112 Safe Test Guard
1. Click `Simulate Bike Fall (4.8g + 74° Roll)` (or hold `Hold 1.5s for Immediate SOS (Skip Timer)` for 1.5 seconds).
2. If using the countdown, click `Send Emergency Alert Now`.
3. **Expected:**
   - Panel shows **SOS Location & Medical Payload Prepared**.
   - SMS box contains `https://maps.google.com/?q=` with coordinates and the saved Blood Group.
   - Primary & fallback channels appear: `1. Send SMS (...)`, `2. WhatsApp Fallback`, `Call <Primary>`, and `Nearby Hospitals`.
   - **112 Safe Test Guard:** By default, `112 Locked (Test)` is shown (no active `tel:112` link). Clicking `Unlock 112 Link` reveals `Call 112` (`href="tel:112"`).
   - Clicking `Nearby Hospitals` closes the overlay and navigates to `Hospital Map`.

### TC-04: False-Alarm Filter (Speed Bump / Phone Drop)
1. On `Drive Monitor`, click `Test Speed Bump / Phone Drop (2.6g)`.
2. **Expected:**
   - Countdown overlay **MUST NOT** open.
   - Detector State displays `Transient Jolt Filtered`.
   - **Recent Sensor & Alert Events** logs a new row with Trigger `False Alarm Filtered` and Outcome `Filtered`.

### TC-05: Contacts & Medical ID Persistence
1. Navigate to `Contacts & ID`.
2. Add a contact (`Full name`: `Test Runner`, `Relation`: `Friend`, `Phone`: `+91 90000 11111`) and click `Save Contact`.
3. Change Blood Group to `AB-` and Allergies to `Latex`.
4. **Expected:**
   - **Generated SMS Alert Preview** immediately updates to include `Blood Group: AB- | Allergies: Latex`.
   - Reload the browser page (`F5`). Return to `Contacts & ID` and confirm `Test Runner`, `AB-`, and `Latex` persist from `localStorage`.

### TC-06: Nearby Hospital Finder (Google Maps & Places API)
1. Navigate to `Hospital Map`.
2. Click city preset `San Francisco` (or `Bengaluru`), then toggle radius between `5 km` and `10 km`.
3. **Expected:**
   - Google Map container has non-zero dimensions (`height >= 420px`).
   - Nearest medical facilities list populates (or displays a graceful error/quota banner if no API key/quota is available, without crashing).
   - Clicking a hospital in the list highlights it and displays route distance/duration plus `Directions` link.

### TC-07: Build Guide Checklist & Print Support
1. Navigate to `Build Guide`.
2. Check 2 tasks in Phase 1; confirm the header counter increments (`2/14 tasks complete`).
3. Reload the page and confirm the checked state persists.
4. Click `Copy Prompt` on Phase 1 and confirm feedback changes to `Copied`.

### TC-08: Mobile Viewport & Touch Target Audit (`390x844`)
1. Resize viewport to `390x844`.
2. **Expected:**
   - Desktop top nav links hide; mobile bottom tab bar (`4` destinations) becomes visible with height `56px` (`<= 15%` of viewport).
   - Zero horizontal page overflow (`document.documentElement.scrollWidth <= window.innerWidth`).
   - Countdown `I'm OK — Cancel Alert` button remains fully visible and tappable without clipping.

---

## 4. Pure Logic Unit Verification (Node / Vitest / TSX)

An AI can also run a quick logic check against `src/utils/crashEngine.ts` using `npx tsx`:

```ts
// Run via: npx tsx -e "..." or save temporarily as test-crash-engine.ts
import assert from 'node:assert/strict';
import {
  evaluateCrashSignals,
  buildEmergencySmsText,
  buildSmsHref,
} from './src/utils/crashEngine';

// 1. Confirmed car crash (6.2g + 78 -> 0 km/h + stillness)
const carCrash = evaluateCrashSignals({
  vehicleMode: 'car',
  impactPeakG: 6.2,
  preImpactSpeedKmh: 78,
  postImpactSpeedKmh: 0,
  rollAngleDeg: 10,
  sustainedStillnessSec: 3,
});
assert.equal(carCrash.confidenceLabel, 'Crash Confirmed');

// 2. Confirmed bike fall (4.8g + 56 -> 0 km/h + 74 deg roll)
const bikeCrash = evaluateCrashSignals({
  vehicleMode: 'bike',
  impactPeakG: 4.8,
  preImpactSpeedKmh: 56,
  postImpactSpeedKmh: 0,
  rollAngleDeg: 74,
  sustainedStillnessSec: 1,
});
assert.equal(bikeCrash.confidenceLabel, 'Crash Confirmed');

// 3. Speed bump / dropped phone must be filtered
const bump = evaluateCrashSignals({
  vehicleMode: 'car',
  impactPeakG: 2.6,
  preImpactSpeedKmh: 48,
  postImpactSpeedKmh: 46,
  rollAngleDeg: 3,
  sustainedStillnessSec: 0,
});
assert.equal(bump.confidenceLabel, 'Transient Jolt Filtered');

// 4. SMS payload & URI formatting
const sms = buildEmergencySmsText({
  profile: {
    fullName: 'Test Driver',
    bloodGroup: 'O+',
    allergies: 'Penicillin',
    medications: 'None',
    conditions: 'None',
    organDonor: true,
    emergencyNotes: 'Call mom',
  },
  lat: 12.9716,
  lng: 77.5946,
  triggerLabel: 'Crash Sensor',
});
assert.ok(sms.includes('https://maps.google.com/?q=12.971600,77.594600'));
assert.ok(sms.includes('Blood Group: O+'));

const href = buildSmsHref(
  [
    { id: '1', name: 'A', relation: 'Friend', phone: '+911234567890', smsEnabled: true, isPrimary: true },
    { id: '2', name: 'B', relation: 'Sibling', phone: '+910000000000', smsEnabled: false, isPrimary: false },
  ],
  sms
);
assert.ok(href.startsWith('sms:+911234567890?body='));
console.log('All crashEngine assertions passed.');
```

---

## 5. Playwright E2E Starter Script

If the testing AI has Playwright installed (`npx playwright test`), it can execute this smoke test:

```ts
import { test, expect } from '@playwright/test';

test('crash simulation, false alarm filter, and contacts persistence', async ({ page }) => {
  await page.goto('http://localhost:3000');

  // False alarm test must NOT open countdown modal
  await page.getByRole('button', { name: /Test Speed Bump/i }).click();
  await expect(page.getByRole('dialog', { name: /Emergency Crash Countdown/i })).toHaveCount(0);
  await expect(page.getByText('Transient Jolt Filtered').first()).toBeVisible();

  // Car crash simulation MUST open countdown and allow safe cancellation
  await page.getByRole('button', { name: /Simulate Car Impact/i }).click();
  const dialog = page.getByRole('dialog', { name: /Emergency Crash Countdown/i });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: /I'm OK — Cancel Alert/i }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Cancelled by User').first()).toBeVisible();

  // Contacts & Medical ID persistence
  await page.getByRole('button', { name: 'Contacts & ID' }).click();
  await page.getByPlaceholder('Full name').fill('QA Contact');
  await page.getByPlaceholder('+91 98765 00000').fill('+91 99999 88888');
  await page.getByRole('button', { name: 'Save Contact' }).click();
  await expect(page.getByText('QA Contact')).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Contacts & ID' }).click();
  await expect(page.getByText('QA Contact')).toBeVisible();
});
```
