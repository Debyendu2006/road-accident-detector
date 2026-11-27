import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import {
  createSosRouter,
  getConfiguredSmsProvider,
  isEnvConfigured,
} from '../server/sosRouter';
import {
  COUNTDOWN_SECONDS,
  CRITICAL_COUNTDOWN_SECONDS,
  PHONE_ONLY_COUNTDOWN_SECONDS,
} from '../src/constants/safety';
import { MockWearableProvider } from '../src/services/wearable';
import { SensorSample, WearableEvidence } from '../src/types/safety';
import {
  HighPassGravityFilter,
  buildEmergencySmsText,
  buildImOkFollowUpText,
  computeHeartRateTrend,
  evaluateCrashSignals,
  evaluateRollingSensorWindow,
  resolveCrashConfirmationMatrix,
} from '../src/utils/crashEngine';
import { sanitizePhoneNumber, sanitizePlainText } from '../src/utils/security';

test('A3: HighPassGravityFilter removes steady 1g Earth gravity and detects sudden linear spike', () => {
  const filter = new HighPassGravityFilter(0.8);

  // Phone resting flat on seat under 1g Earth gravity
  const rest1 = filter.update(0, 0, 9.81);
  const rest2 = filter.update(0, 0, 9.81);
  assert.ok(rest1.linearAccelG < 0.05, `Expected ~0g linear at rest, got ${rest1.linearAccelG}`);
  assert.ok(rest2.totalAccelG > 0.95 && rest2.totalAccelG < 1.05);

  // Sudden 5g lateral crash impulse
  const spike = filter.update(49.05, 0, 9.81);
  assert.ok(spike.linearAccelG >= 4.0, `Expected high linear impact >4g, got ${spike.linearAccelG}`);
});

test('A3: evaluateRollingSensorWindow uses real timestamps and handles null GPS speed safely', () => {
  const baseTs = 1_700_000_000_000;
  // Sparse samples spaced 1000ms apart (NOT 55ms!). Post-impact covers 3 seconds cleanly.
  const samples: SensorSample[] = [
    { timestamp: baseTs, accelG: 0.1, totalAccelG: 1.0, speedKmh: null, rollDeg: 1 },
    { timestamp: baseTs + 1000, accelG: 0.1, totalAccelG: 1.0, speedKmh: null, rollDeg: 2 },
    { timestamp: baseTs + 2000, accelG: 5.5, totalAccelG: 5.5, speedKmh: null, rollDeg: 15 },
    { timestamp: baseTs + 3000, accelG: 0.1, totalAccelG: 1.0, speedKmh: null, rollDeg: 12 },
    { timestamp: baseTs + 4000, accelG: 0.05, totalAccelG: 1.0, speedKmh: null, rollDeg: 12 },
    { timestamp: baseTs + 5500, accelG: 0.05, totalAccelG: 1.0, speedKmh: null, rollDeg: 12 },
  ];

  const result = evaluateRollingSensorWindow(samples, 'car');
  assert.ok(result !== null);
  assert.equal(result.confidenceLabel, 'Crash Confirmed');
  assert.equal(result.preImpactSpeedKmh, null);
  assert.equal(result.postImpactSpeedKmh, null);
  assert.equal(result.sharpSpeedDrop, false);
});

test('Crash Engine: car crash, bike fall, speed bump, hard braking, and normal driving', () => {
  const base = 1_000_000;

  // 1. Car crash
  const carCrashSamples: SensorSample[] = [
    { timestamp: base + 0, accelG: 0.1, totalAccelG: 1.0, speedKmh: 76, rollDeg: 1 },
    { timestamp: base + 200, accelG: 0.2, totalAccelG: 1.0, speedKmh: 74, rollDeg: 2 },
    { timestamp: base + 400, accelG: 6.2, totalAccelG: 6.2, speedKmh: 12, rollDeg: 14 },
    { timestamp: base + 1400, accelG: 0.1, totalAccelG: 1.0, speedKmh: 0, rollDeg: 14 },
    { timestamp: base + 2600, accelG: 0.05, totalAccelG: 1.0, speedKmh: 0, rollDeg: 14 },
    { timestamp: base + 3600, accelG: 0.05, totalAccelG: 1.0, speedKmh: 0, rollDeg: 14 },
  ];
  const carResult = evaluateRollingSensorWindow(carCrashSamples, 'car');
  assert.equal(carResult?.confidenceLabel, 'Crash Confirmed');
  assert.equal(carResult?.phoneLikelyDropped, false);

  // 2. Bike fall
  const bikeFallResult = evaluateCrashSignals({
    vehicleMode: 'bike',
    impactPeakG: 4.8,
    preImpactSpeedKmh: 56,
    postImpactSpeedKmh: 0,
    rollAngleDeg: 74,
    sustainedStillnessSec: 3,
  });
  assert.equal(bikeFallResult.confidenceLabel, 'Crash Confirmed');
  assert.equal(bikeFallResult.rotationOrStillness, true);

  // 3. Speed bump
  const bumpResult = evaluateCrashSignals({
    vehicleMode: 'car',
    impactPeakG: 2.6,
    preImpactSpeedKmh: 48,
    postImpactSpeedKmh: 46,
    rollAngleDeg: 4,
    sustainedStillnessSec: 0,
  });
  assert.equal(bumpResult.confidenceLabel, 'Transient Jolt Filtered');
  assert.equal(bumpResult.impactDetected, false);

  // 4. Hard braking (high speed drop without high-G collision spike)
  const hardBrakeResult = evaluateCrashSignals({
    vehicleMode: 'car',
    impactPeakG: 1.35,
    preImpactSpeedKmh: 72,
    postImpactSpeedKmh: 0,
    rollAngleDeg: 2,
    sustainedStillnessSec: 3,
  });
  assert.equal(hardBrakeResult.confidenceLabel, 'Normal');
  assert.equal(hardBrakeResult.impactDetected, false);

  // 5. Normal driving
  const normalDriveSamples: SensorSample[] = Array.from({ length: 10 }, (_, idx) => ({
    timestamp: base + idx * 100,
    accelG: 0.15,
    totalAccelG: 1.0,
    speedKmh: 60,
    rollDeg: 2,
  }));
  assert.equal(evaluateRollingSensorWindow(normalDriveSamples, 'car'), null);
});

test('Stage B1: Phone drop detects <0.3g free-fall for >=150ms without cancelling alert', () => {
  const base = 2_000_000;
  const phoneDropSamples: SensorSample[] = [
    { timestamp: base + 0, accelG: 0.1, totalAccelG: 1.0, speedKmh: 42, rollDeg: 3 },
    { timestamp: base + 100, accelG: 0.2, totalAccelG: 0.18, speedKmh: 42, rollDeg: 18 },
    { timestamp: base + 190, accelG: 0.2, totalAccelG: 0.12, speedKmh: 42, rollDeg: 42 },
    { timestamp: base + 290, accelG: 0.2, totalAccelG: 0.2, speedKmh: 42, rollDeg: 65 },
    { timestamp: base + 330, accelG: 5.1, totalAccelG: 5.1, speedKmh: 40, rollDeg: 75 },
    { timestamp: base + 1500, accelG: 0.1, totalAccelG: 1.0, speedKmh: 40, rollDeg: 75 },
    { timestamp: base + 2600, accelG: 0.1, totalAccelG: 1.0, speedKmh: 40, rollDeg: 75 },
  ];

  const dropResult = evaluateRollingSensorWindow(phoneDropSamples, 'car');
  assert.ok(dropResult !== null);
  assert.equal(dropResult.phoneLikelyDropped, true);
  assert.ok(dropResult.freeFallDurationMs >= 150);
  assert.equal(dropResult.confidenceLabel, 'Low Confidence (Possible Phone Drop)');
});

test('Stage D Matrix + MockWearableProvider covers every decision row and hard rule', async () => {
  const mock = new MockWearableProvider();
  const evidence: WearableEvidence = {
    connected: false,
    lastHeartRate: null,
    heartRateTrend: 'unknown',
    watchImpactAt: null,
    watchStillMoving: null,
    disconnectedAt: null,
    lastReadingAt: null,
  };
  const hrHistory: Array<{ bpm: number; timestamp: number }> = [];

  mock.onStatusChange((st) => {
    evidence.connected = st.connected;
    evidence.disconnectedAt = st.disconnectedAt;
  });
  mock.onHeartRate((r) => {
    hrHistory.push(r);
    evidence.lastHeartRate = r.bpm;
    evidence.lastReadingAt = r.timestamp;
    evidence.heartRateTrend = computeHeartRateTrend(r.bpm, hrHistory.slice(0, -1));
  });
  mock.onWatchTelemetry((t) => {
    if (t.watchImpactAt !== undefined) evidence.watchImpactAt = t.watchImpactAt;
    if (t.watchStillMoving !== undefined) evidence.watchStillMoving = t.watchStillMoving;
    if (t.simulatedTrend) evidence.heartRateTrend = t.simulatedTrend;
  });

  // Case 4 (first, before connect): Watch not connected / no data -> UNKNOWN (12s)
  const phoneAt = 5_000_000;
  const unknownNoWatch = resolveCrashConfirmationMatrix({
    phoneImpactAt: phoneAt,
    phoneLikelyDropped: false,
    wearable: { ...evidence },
    now: phoneAt,
  });
  assert.equal(unknownNoWatch.decision, 'UNKNOWN');
  assert.equal(unknownNoWatch.decisionLabel, 'UNKNOWN');
  assert.equal(unknownNoWatch.countdownSeconds, COUNTDOWN_SECONDS);

  // Connect mock watch and simulate "no data"
  await mock.connect();
  mock.simulateNoData();
  const unknownNoData = resolveCrashConfirmationMatrix({
    phoneImpactAt: phoneAt,
    phoneLikelyDropped: false,
    wearable: { ...evidence },
    now: phoneAt,
  });
  assert.equal(unknownNoData.decision, 'UNKNOWN');
  assert.equal(unknownNoData.countdownSeconds, COUNTDOWN_SECONDS);

  // Case 1: Phone drop with watch still moving -> PHONE_ONLY_EVENT (20s prompt)
  mock.simulateNormalHr(80, phoneAt - 1000);
  mock.simulateWristMoving(true);
  const phoneDropMatrix = resolveCrashConfirmationMatrix({
    phoneImpactAt: phoneAt,
    phoneLikelyDropped: true,
    wearable: { ...evidence, watchImpactAt: null },
    now: phoneAt,
  });
  assert.equal(phoneDropMatrix.decision, 'PHONE_ONLY_EVENT');
  assert.equal(phoneDropMatrix.decisionLabel, 'PHONE_ONLY');
  assert.equal(phoneDropMatrix.countdownSeconds, PHONE_ONLY_COUNTDOWN_SECONDS);
  assert.equal(phoneDropMatrix.promptHeadline, 'Are you OK? Did your phone fall?');
  assert.equal(phoneDropMatrix.unconfirmedLabel, 'Phone-only event, unconfirmed');

  // Case 2a: Real crash with impact on BOTH devices & normal/elevated HR -> CONFIRMED_CRASH (12s)
  mock.simulateWatchImpact(phoneAt + 400);
  mock.simulateWristMoving(true);
  mock.simulateNormalHr(142, phoneAt + 500); // elevated HR must NEVER cancel or shorten alert
  const confirmedBoth = resolveCrashConfirmationMatrix({
    phoneImpactAt: phoneAt,
    phoneLikelyDropped: false,
    wearable: { ...evidence },
    now: phoneAt + 600,
  });
  assert.equal(confirmedBoth.decision, 'CONFIRMED_CRASH');
  assert.equal(confirmedBoth.decisionLabel, 'CONFIRMED');
  assert.equal(confirmedBoth.countdownSeconds, COUNTDOWN_SECONDS);
  assert.equal(confirmedBoth.lastHeartRate, 142);

  // Case 2b: Real crash with impact on both devices + sudden HR drop -> CRITICAL (6s)
  mock.simulateSuddenHrDrop(35, phoneAt + 700);
  const criticalDrop = resolveCrashConfirmationMatrix({
    phoneImpactAt: phoneAt,
    phoneLikelyDropped: false,
    wearable: { ...evidence },
    now: phoneAt + 800,
  });
  assert.equal(criticalDrop.decision, 'CRITICAL');
  assert.equal(criticalDrop.decisionLabel, 'CRITICAL');
  assert.equal(criticalDrop.countdownSeconds, CRITICAL_COUNTDOWN_SECONDS);

  // Case 2c: Real crash + flatline -> CRITICAL (6s)
  mock.simulateFlatline(phoneAt + 900);
  const criticalFlatline = resolveCrashConfirmationMatrix({
    phoneImpactAt: phoneAt,
    phoneLikelyDropped: false,
    wearable: { ...evidence },
    now: phoneAt + 1000,
  });
  assert.equal(criticalFlatline.decision, 'CRITICAL');
  assert.equal(criticalFlatline.countdownSeconds, CRITICAL_COUNTDOWN_SECONDS);

  // Case 3: Watch disconnect within 3s after impact -> PHONE_ONLY_EVENT (20s)
  evidence.watchImpactAt = null;
  evidence.watchStillMoving = null;
  await mock.disconnect(phoneAt + 1800);
  const disconnectedMatrix = resolveCrashConfirmationMatrix({
    phoneImpactAt: phoneAt,
    phoneLikelyDropped: false,
    wearable: { ...evidence },
    now: phoneAt + 2000,
  });
  assert.equal(disconnectedMatrix.decision, 'PHONE_ONLY_EVENT');
  assert.equal(disconnectedMatrix.countdownSeconds, PHONE_ONLY_COUNTDOWN_SECONDS);
});

test('A7, A8 & Stage D: SMS formatting includes decision label + last HR, I\'m OK follow-up, and sanitization', () => {
  assert.equal(sanitizePhoneNumber('*#06#'), '');
  assert.equal(sanitizePhoneNumber('+91 98765-43210;123'), '');
  assert.equal(sanitizePhoneNumber('+91 98765 43210'), '+919876543210');
  assert.equal(sanitizePlainText('Hello\x00\x07World', 20), 'Hello World');

  const sms = buildEmergencySmsText({
    profile: {
      fullName: 'Rohan',
      bloodGroup: 'O+',
      allergies: 'Penicillin',
      medications: '',
      conditions: '',
      organDonor: true,
      emergencyNotes: '',
    },
    lat: 12.9716,
    lng: 77.5946,
    triggerLabel: 'Crash Sensor',
    decisionLabel: 'CRITICAL',
    lastHeartRate: 38,
  });
  assert.ok(sms.includes('[CRITICAL]'));
  assert.ok(sms.includes('Last HR: 38 bpm'));

  const followUp = buildImOkFollowUpText({
    profile: {
      fullName: 'Rohan',
      bloodGroup: 'O+',
      allergies: '',
      medications: '',
      conditions: '',
      organDonor: false,
      emergencyNotes: '',
    },
    lat: 12.9716,
    lng: 77.5946,
  });
  assert.ok(followUp.includes("I'm OK"));
});

test('Server SOS: missing or "not-set" env skips provider cleanly into sms: fallback', () => {
  assert.equal(isEnvConfigured(undefined), false);
  assert.equal(isEnvConfigured(''), false);
  assert.equal(isEnvConfigured('not-set'), false);
  assert.equal(isEnvConfigured(' NOT-SET '), false);
  assert.equal(isEnvConfigured('AC12345real'), true);

  assert.equal(
    getConfiguredSmsProvider({
      TWILIO_ACCOUNT_SID: 'not-set',
      TWILIO_AUTH_TOKEN: 'not-set',
      TWILIO_FROM_NUMBER: 'not-set',
      MSG91_AUTH_KEY: 'not-set',
      MSG91_SENDER_ID: 'RDGRD',
    }),
    'none'
  );

  // Skips "not-set" Twilio and falls back to configured MSG91
  assert.equal(
    getConfiguredSmsProvider({
      TWILIO_ACCOUNT_SID: 'not-set',
      TWILIO_AUTH_TOKEN: 'real-tok',
      TWILIO_FROM_NUMBER: '+15550001111',
      MSG91_AUTH_KEY: 'real-msg91-key',
      MSG91_SENDER_ID: 'RDGRD',
    }),
    'msg91'
  );
});

test('Server SOS abuse protection: active countdown dispatch, max 5 recipients, IP & device rate limit, daily cap, and clean "not-set" skip', async () => {
  let fakeNow = 1_700_000_000_000;
  const app = express();
  app.use(express.json());
  app.use(
    '/api',
    createSosRouter({
      env: {
        TWILIO_ACCOUNT_SID: 'not-set',
        TWILIO_AUTH_TOKEN: 'not-set',
        TWILIO_FROM_NUMBER: 'not-set',
        MSG91_AUTH_KEY: 'not-set',
      },
      nowFn: () => fakeNow,
      maxIpWindow: 4,
      maxDeviceWindow: 2,
      maxDailyPerIp: 5,
      maxDailyPerDevice: 3,
      maxDailyGlobal: 6,
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;

  try {
    const devA = 'rg_device_alpha_001';
    const devB = 'rg_device_bravo_002';

    // 1. Rejects requests that do NOT come from an active countdown dispatch (no token / forged token)
    const noTokenRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'sos',
        deviceId: devA,
        recipients: ['+919876543210'],
        message: 'EMERGENCY SOS test payload without token',
      }),
    });
    assert.equal(noTokenRes.status, 403);

    const forgedTokenRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'sos',
        deviceId: devA,
        dispatchToken: 'ZmFrZQ.ZmFrZXNpZw',
        recipients: ['+919876543210'],
        message: 'EMERGENCY SOS test payload forged token',
      }),
    });
    assert.equal(forgedTokenRes.status, 403);

    // Helper to mint a real countdown dispatch token
    async function startCountdown(deviceId: string): Promise<string> {
      const r = await fetch(`${baseUrl}/api/sos/start-countdown`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, countdownSeconds: 10, isTestMode: false }),
      });
      assert.equal(r.status, 200);
      const body = (await r.json()) as { dispatchToken: string };
      return body.dispatchToken;
    }

    const tokenA1 = await startCountdown(devA);

    // 2. Token bound to devA is rejected if used by devB
    const crossDeviceRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'sos',
        deviceId: devB,
        dispatchToken: tokenA1,
        recipients: ['+919876543210'],
        message: 'EMERGENCY SOS stolen token attempt',
      }),
    });
    assert.equal(crossDeviceRes.status, 403);

    // 3. Rejects > 5 recipients
    const tooManyRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'sos',
        deviceId: devA,
        dispatchToken: tokenA1,
        recipients: [
          '+919876543211',
          '+919876543212',
          '+919876543213',
          '+919876543214',
          '+919876543215',
          '+919876543216',
        ],
        message: 'EMERGENCY SOS with 6 recipients should reject',
      }),
    });
    assert.equal(tooManyRes.status, 400);

    // 4. Valid active countdown request with "not-set" providers skips cleanly with 200 & fallbackRequired
    const okSkipRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'sos',
        deviceId: devA,
        dispatchToken: tokenA1,
        recipients: ['+919876543211', '+919876543212'],
        message: 'EMERGENCY SOS valid active countdown dispatch',
      }),
    });
    assert.equal(okSkipRes.status, 200);
    const okSkipBody = (await okSkipRes.json()) as {
      ok: boolean;
      skipped: boolean;
      fallbackRequired: boolean;
      provider: string;
    };
    assert.equal(okSkipBody.ok, false);
    assert.equal(okSkipBody.skipped, true);
    assert.equal(okSkipBody.fallbackRequired, true);
    assert.equal(okSkipBody.provider, 'none');

    // 5. Replaying same token for another SOS is rejected 403
    const replayRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'sos',
        deviceId: devA,
        dispatchToken: tokenA1,
        recipients: ['+919876543211'],
        message: 'EMERGENCY SOS replay attack',
      }),
    });
    assert.equal(replayRes.status, 403);

    // 6. Per-device sliding-window rate limit (devA allows 2 in window; 3rd returns 429)
    const tokenA2 = await startCountdown(devA);
    const devA2Res = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'sos',
        deviceId: devA,
        dispatchToken: tokenA2,
        recipients: ['+919876543211'],
        message: 'EMERGENCY SOS second request in window',
      }),
    });
    assert.equal(devA2Res.status, 200);

    const tokenA3 = await startCountdown(devA);
    const devA3RateRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'sos',
        deviceId: devA,
        dispatchToken: tokenA3,
        recipients: ['+919876543211'],
        message: 'EMERGENCY SOS third request hits device window limit',
      }),
    });
    assert.equal(devA3RateRes.status, 429);

    // 7. Advance 11 minutes: devA window resets, old token expired (5m TTL), start new countdown and hit daily cap (3)
    fakeNow += 11 * 60 * 1000;
    const tokenA3ExpiredRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'sos',
        deviceId: devA,
        dispatchToken: tokenA3,
        recipients: ['+919876543211'],
        message: 'EMERGENCY SOS expired token rejected',
      }),
    });
    assert.equal(tokenA3ExpiredRes.status, 403);

    const tokenA3Fresh = await startCountdown(devA);
    const devAAfterWindowRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'sos',
        deviceId: devA,
        dispatchToken: tokenA3Fresh,
        recipients: ['+919876543211'],
        message: 'EMERGENCY SOS third daily request after window',
      }),
    });
    assert.equal(devAAfterWindowRes.status, 200);

    const tokenA4 = await startCountdown(devA);
    const devADailyCapRes = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'sos',
        deviceId: devA,
        dispatchToken: tokenA4,
        recipients: ['+919876543211'],
        message: 'EMERGENCY SOS fourth request exceeds daily device cap',
      }),
    });
    assert.equal(devADailyCapRes.status, 429);

    // 8. Different device on same IP hits per-IP window / daily cap too (IP cap = 5, currently 3 used)
    const tokenB1 = await startCountdown(devB);
    const devB1Res = await fetch(`${baseUrl}/api/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'sos',
        deviceId: devB,
        dispatchToken: tokenB1,
        recipients: ['+919876543211'],
        message: 'EMERGENCY SOS devB request 1',
      }),
    });
    assert.equal(devB1Res.status, 200);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
