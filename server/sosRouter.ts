import crypto from 'crypto';
import express, { type Request, type Response, type Router } from 'express';

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]+/g;
const DEVICE_ID_RE = /^[a-zA-Z0-9_-]{12,64}$/;

export const MAX_SOS_RECIPIENTS = 5;
export const WINDOW_LIMIT_MS = 10 * 60 * 1000;
export const MAX_REQUESTS_PER_IP_WINDOW = 5;
export const MAX_REQUESTS_PER_DEVICE_WINDOW = 5;
export const MAX_DAILY_CAP_PER_IP = 20;
export const MAX_DAILY_CAP_PER_DEVICE = 15;
export const MAX_DAILY_CAP_GLOBAL = 200;
export const COUNTDOWN_TOKEN_TTL_MS = 5 * 60 * 1000;

export function sanitizePlainText(value: unknown, maxLength = 320): string {
  if (typeof value !== 'string') return '';
  return value.replace(CONTROL_CHARS_RE, ' ').trim().slice(0, maxLength);
}

export function sanitizePhoneNumber(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim();
  if (/[*#;,]/.test(cleaned)) return '';
  const hasLeadingPlus = cleaned.startsWith('+');
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return '';
  return hasLeadingPlus ? `+${digits}` : digits;
}

/**
 * Returns true only when an env var is present, non-empty, not "not-set", and not a placeholder.
 */
export function isEnvConfigured(val: string | undefined): boolean {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower === 'not-set' || lower === 'none' || lower === 'null' || lower === 'undefined') {
    return false;
  }
  if (trimmed.startsWith('MY_')) return false;
  return true;
}

export function getConfiguredSmsProvider(
  env: Record<string, string | undefined> = process.env
): 'twilio' | 'msg91' | 'none' {
  if (
    isEnvConfigured(env.TWILIO_ACCOUNT_SID) &&
    isEnvConfigured(env.TWILIO_AUTH_TOKEN) &&
    isEnvConfigured(env.TWILIO_FROM_NUMBER)
  ) {
    return 'twilio';
  }
  if (
    isEnvConfigured(env.MSG91_AUTH_KEY) &&
    (isEnvConfigured(env.MSG91_FLOW_ID) || isEnvConfigured(env.MSG91_SENDER_ID))
  ) {
    return 'msg91';
  }
  return 'none';
}

interface ActiveCountdownRecord {
  dispatchId: string;
  deviceId: string;
  issuedAt: number;
  expiresAt: number;
  sosUsed: boolean;
  imOkUsed: boolean;
}

interface DailyCounter {
  dayKey: string;
  count: number;
}

function currentUtcDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function secondsUntilNextUtcDay(nowMs: number): number {
  const d = new Date(nowMs);
  const nextMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  return Math.max(1, Math.ceil((nextMidnight - nowMs) / 1000));
}

async function sendTwilioSms(
  to: string,
  body: string,
  env: Record<string, string | undefined>
): Promise<void> {
  const sid = (env.TWILIO_ACCOUNT_SID || '').trim();
  const token = (env.TWILIO_AUTH_TOKEN || '').trim();
  const from = (env.TWILIO_FROM_NUMBER || '').trim();

  const authHeader = Buffer.from(`${sid}:${token}`).toString('base64');
  const form = new URLSearchParams({ To: to, From: from, Body: body });

  const resp = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    }
  );

  if (!resp.ok) {
    const err = new Error(`Twilio API returned HTTP ${resp.status}`) as Error & { status?: number };
    err.status = resp.status;
    throw err;
  }
}

async function sendMsg91Sms(
  recipients: string[],
  message: string,
  env: Record<string, string | undefined>
): Promise<void> {
  const authKey = (env.MSG91_AUTH_KEY || '').trim();
  const flowId = isEnvConfigured(env.MSG91_FLOW_ID) ? (env.MSG91_FLOW_ID || '').trim() : '';
  const sender = isEnvConfigured(env.MSG91_SENDER_ID)
    ? (env.MSG91_SENDER_ID || '').trim()
    : 'RDGRD';

  const normalizedMobiles = recipients.map((num) => num.replace(/^\+/, ''));

  const payload = flowId
    ? {
        template_id: flowId,
        sender,
        short_url: '0',
        recipients: normalizedMobiles.map((mobiles) => ({
          mobiles,
          var: message,
        })),
      }
    : {
        sender,
        route: '4',
        country: '91',
        sms: [
          {
            message,
            to: normalizedMobiles,
          },
        ],
      };

  const url = flowId
    ? 'https://control.msg91.com/api/v5/flow/'
    : 'https://api.msg91.com/api/v2/sendsms';

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      authkey: authKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!resp.ok) {
    const err = new Error(`MSG91 API returned HTTP ${resp.status}`) as Error & { status?: number };
    err.status = resp.status;
    throw err;
  }
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const status = (err as { status?: number })?.status;
      if (typeof status === 'number' && status >= 400 && status < 500 && status !== 429) {
        throw err;
      }
      if (attempt < maxAttempts) {
        const delayMs = attempt === 1 ? 400 : 900;
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastErr;
}

export interface SosRouterOptions {
  env?: Record<string, string | undefined>;
  nowFn?: () => number;
  maxIpWindow?: number;
  maxDeviceWindow?: number;
  maxDailyPerIp?: number;
  maxDailyPerDevice?: number;
  maxDailyGlobal?: number;
}

export function createSosRouter(options: SosRouterOptions = {}): Router {
  const router = express.Router();
  const env = options.env ?? process.env;
  const nowFn = options.nowFn ?? Date.now;

  const maxIpWindow = options.maxIpWindow ?? MAX_REQUESTS_PER_IP_WINDOW;
  const maxDeviceWindow = options.maxDeviceWindow ?? MAX_REQUESTS_PER_DEVICE_WINDOW;
  const maxDailyPerIp = options.maxDailyPerIp ?? MAX_DAILY_CAP_PER_IP;
  const maxDailyPerDevice = options.maxDailyPerDevice ?? MAX_DAILY_CAP_PER_DEVICE;
  const maxDailyGlobal = options.maxDailyGlobal ?? MAX_DAILY_CAP_GLOBAL;

  // Ephemeral HMAC key if SOS_TOKEN_SECRET is unset (never hardcoded)
  const hmacSecret = isEnvConfigured(env.SOS_TOKEN_SECRET)
    ? (env.SOS_TOKEN_SECRET as string)
    : crypto.randomBytes(32).toString('hex');

  const ipWindowBuckets = new Map<string, number[]>();
  const deviceWindowBuckets = new Map<string, number[]>();
  const startWindowBuckets = new Map<string, number[]>();

  const ipDailyCounts = new Map<string, DailyCounter>();
  const deviceDailyCounts = new Map<string, DailyCounter>();
  let globalDailyCount: DailyCounter = { dayKey: currentUtcDayKey(nowFn()), count: 0 };

  const activeCountdowns = new Map<string, ActiveCountdownRecord>();

  function pruneExpiredCountdowns(now: number): void {
    for (const [id, rec] of activeCountdowns.entries()) {
      if (rec.expiresAt <= now) {
        activeCountdowns.delete(id);
      }
    }
  }

  function signDispatchPayload(payloadObj: {
    dispatchId: string;
    deviceId: string;
    issuedAt: number;
    expiresAt: number;
  }): string {
    const encoded = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', hmacSecret).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  function verifyDispatchToken(
    token: unknown
  ): { dispatchId: string; deviceId: string; issuedAt: number; expiresAt: number } | null {
    if (typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, providedSig] = parts;
    if (!encoded || !providedSig) return null;

    const expectedSig = crypto.createHmac('sha256', hmacSecret).update(encoded).digest('base64url');
    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    try {
      const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
        dispatchId?: unknown;
        deviceId?: unknown;
        issuedAt?: unknown;
        expiresAt?: unknown;
      };
      if (
        typeof decoded.dispatchId !== 'string' ||
        typeof decoded.deviceId !== 'string' ||
        typeof decoded.issuedAt !== 'number' ||
        typeof decoded.expiresAt !== 'number'
      ) {
        return null;
      }
      return {
        dispatchId: decoded.dispatchId,
        deviceId: decoded.deviceId,
        issuedAt: decoded.issuedAt,
        expiresAt: decoded.expiresAt,
      };
    } catch {
      return null;
    }
  }

  function checkSlidingWindow(
    store: Map<string, number[]>,
    key: string,
    maxRequests: number,
    now: number
  ): { allowed: boolean; retryAfterSec: number } {
    const windowStart = now - WINDOW_LIMIT_MS;
    const recent = (store.get(key) ?? []).filter((ts) => ts > windowStart);
    if (recent.length >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + WINDOW_LIMIT_MS - now) / 1000));
      store.set(key, recent);
      return { allowed: false, retryAfterSec };
    }
    recent.push(now);
    store.set(key, recent);
    return { allowed: true, retryAfterSec: 0 };
  }

  function checkAndIncrementDailyCap(
    store: Map<string, DailyCounter>,
    key: string,
    cap: number,
    dayKey: string
  ): boolean {
    const existing = store.get(key);
    const currentCount = existing && existing.dayKey === dayKey ? existing.count : 0;
    if (currentCount >= cap) {
      return false;
    }
    store.set(key, { dayKey, count: currentCount + 1 });
    return true;
  }

  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      smsProvider: getConfiguredSmsProvider(env),
      maxRecipients: MAX_SOS_RECIPIENTS,
    });
  });

  router.post('/sos/start-countdown', (req: Request, res: Response) => {
    const now = nowFn();
    pruneExpiredCountdowns(now);

    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ ok: false, error: 'Invalid JSON request body.' });
      return;
    }

    if (body.isTestMode === true) {
      res.status(400).json({
        ok: false,
        simulated: true,
        error: 'TEST MODE does not mint live SOS countdown tokens.',
      });
      return;
    }

    const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
    if (!DEVICE_ID_RE.test(deviceId)) {
      res.status(400).json({ ok: false, error: 'Valid deviceId is required.' });
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const startRateIp = checkSlidingWindow(startWindowBuckets, `ip:${clientIp}`, 15, now);
    const startRateDev = checkSlidingWindow(startWindowBuckets, `dev:${deviceId}`, 15, now);
    if (!startRateIp.allowed || !startRateDev.allowed) {
      res.setHeader(
        'Retry-After',
        String(Math.max(startRateIp.retryAfterSec, startRateDev.retryAfterSec))
      );
      res.status(429).json({
        ok: false,
        fallbackRequired: true,
        error: 'Too many countdown initializations. Use on-device sms: fallback.',
      });
      return;
    }

    const dispatchId = crypto.randomUUID();
    const expiresAt = now + COUNTDOWN_TOKEN_TTL_MS;

    activeCountdowns.set(dispatchId, {
      dispatchId,
      deviceId,
      issuedAt: now,
      expiresAt,
      sosUsed: false,
      imOkUsed: false,
    });

    const dispatchToken = signDispatchPayload({
      dispatchId,
      deviceId,
      issuedAt: now,
      expiresAt,
    });

    res.json({
      ok: true,
      dispatchId,
      dispatchToken,
      expiresAt,
      smsProvider: getConfiguredSmsProvider(env),
    });
  });

  router.post('/sos', async (req: Request, res: Response) => {
    const now = nowFn();
    pruneExpiredCountdowns(now);

    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ ok: false, fallbackRequired: true, error: 'Invalid JSON request body.' });
      return;
    }

    if (body.isTestMode === true) {
      res.status(400).json({
        ok: false,
        simulated: true,
        error: 'TEST MODE requests are blocked from sending real SMS alerts.',
      });
      return;
    }

    const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
    if (!DEVICE_ID_RE.test(deviceId)) {
      res.status(400).json({
        ok: false,
        fallbackRequired: true,
        error: 'Valid deviceId is required.',
      });
      return;
    }

    // 1. Enforce active countdown dispatch origin before anything else
    const tokenRaw =
      typeof body.dispatchToken === 'string'
        ? body.dispatchToken
        : req.header('x-sos-dispatch-token');

    const verified = verifyDispatchToken(tokenRaw);
    if (!verified || verified.expiresAt <= now || verified.deviceId !== deviceId) {
      res.status(403).json({
        ok: false,
        fallbackRequired: true,
        error: 'Forbidden: SOS request must originate from an active countdown dispatch.',
      });
      return;
    }

    const activeRecord = activeCountdowns.get(verified.dispatchId);
    if (!activeRecord || activeRecord.deviceId !== deviceId || activeRecord.expiresAt <= now) {
      res.status(403).json({
        ok: false,
        fallbackRequired: true,
        error: 'Forbidden: Countdown dispatch session not found or expired.',
      });
      return;
    }

    const kind = body.kind === 'im_ok' ? 'im_ok' : 'sos';
    if (kind === 'sos' && activeRecord.sosUsed) {
      res.status(403).json({
        ok: false,
        fallbackRequired: true,
        error: 'Forbidden: Countdown dispatch token has already been used.',
      });
      return;
    }
    if (kind === 'im_ok' && (!activeRecord.sosUsed || activeRecord.imOkUsed)) {
      res.status(403).json({
        ok: false,
        fallbackRequired: true,
        error: 'Forbidden: Follow-up update requires an already-dispatched countdown.',
      });
      return;
    }

    // 2. Enforce max 5 recipients per request
    if (!Array.isArray(body.recipients)) {
      res.status(400).json({
        ok: false,
        fallbackRequired: true,
        error: 'Recipients array is required.',
      });
      return;
    }
    if (body.recipients.length > MAX_SOS_RECIPIENTS) {
      res.status(400).json({
        ok: false,
        fallbackRequired: true,
        error: `At most ${MAX_SOS_RECIPIENTS} recipients are allowed per SOS request.`,
      });
      return;
    }

    const recipients = Array.from(
      new Set(
        body.recipients
          .map((item) => sanitizePhoneNumber(item))
          .filter((num) => num.length >= 7)
      )
    );
    if (recipients.length === 0) {
      res.status(400).json({
        ok: false,
        fallbackRequired: true,
        error: 'At least one valid emergency contact phone number is required.',
      });
      return;
    }
    if (recipients.length > MAX_SOS_RECIPIENTS) {
      res.status(400).json({
        ok: false,
        fallbackRequired: true,
        error: `At most ${MAX_SOS_RECIPIENTS} recipients are allowed per SOS request.`,
      });
      return;
    }

    const message = sanitizePlainText(body.message, 640);
    if (message.length < 10) {
      res.status(400).json({
        ok: false,
        fallbackRequired: true,
        error: 'Emergency message text is required.',
      });
      return;
    }

    // 3. Enforce per-IP and per-device sliding-window rate limits
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const ipRate = checkSlidingWindow(ipWindowBuckets, clientIp, maxIpWindow, now);
    if (!ipRate.allowed) {
      res.setHeader('Retry-After', String(ipRate.retryAfterSec));
      res.status(429).json({
        ok: false,
        fallbackRequired: true,
        error: 'Per-IP SOS rate limit exceeded. Using device sms: fallback.',
      });
      return;
    }

    const deviceRate = checkSlidingWindow(deviceWindowBuckets, deviceId, maxDeviceWindow, now);
    if (!deviceRate.allowed) {
      res.setHeader('Retry-After', String(deviceRate.retryAfterSec));
      res.status(429).json({
        ok: false,
        fallbackRequired: true,
        error: 'Per-device SOS rate limit exceeded. Using device sms: fallback.',
      });
      return;
    }

    // 4. Enforce daily cap (per IP, per device, and global)
    const dayKey = currentUtcDayKey(now);
    if (globalDailyCount.dayKey !== dayKey) {
      globalDailyCount = { dayKey, count: 0 };
    }
    if (globalDailyCount.count >= maxDailyGlobal) {
      res.setHeader('Retry-After', String(secondsUntilNextUtcDay(now)));
      res.status(429).json({
        ok: false,
        fallbackRequired: true,
        error: 'Daily server SMS quota reached. Using device sms: fallback.',
      });
      return;
    }

    if (!checkAndIncrementDailyCap(ipDailyCounts, clientIp, maxDailyPerIp, dayKey)) {
      res.setHeader('Retry-After', String(secondsUntilNextUtcDay(now)));
      res.status(429).json({
        ok: false,
        fallbackRequired: true,
        error: 'Daily per-IP SOS cap reached. Using device sms: fallback.',
      });
      return;
    }

    if (!checkAndIncrementDailyCap(deviceDailyCounts, deviceId, maxDailyPerDevice, dayKey)) {
      res.setHeader('Retry-After', String(secondsUntilNextUtcDay(now)));
      res.status(429).json({
        ok: false,
        fallbackRequired: true,
        error: 'Daily per-device SOS cap reached. Using device sms: fallback.',
      });
      return;
    }

    globalDailyCount.count += 1;

    // Mark dispatch token usage before outbound calls to prevent race-condition replay
    if (kind === 'sos') {
      activeRecord.sosUsed = true;
    } else {
      activeRecord.imOkUsed = true;
    }

    // 5. Check provider config; skip cleanly without errors if missing or "not-set"
    const provider = getConfiguredSmsProvider(env);
    if (provider === 'none') {
      res.status(200).json({
        ok: false,
        skipped: true,
        fallbackRequired: true,
        provider: 'none',
        kind,
        message: 'SMS provider env vars missing or "not-set"; using sms: link fallback.',
      });
      return;
    }

    try {
      await withRetry(async () => {
        if (provider === 'twilio') {
          await Promise.all(recipients.map((to) => sendTwilioSms(to, message, env)));
        } else {
          await sendMsg91Sms(recipients, message, env);
        }
      });

      res.json({
        ok: true,
        provider,
        kind,
        deliveredCount: recipients.length,
      });
    } catch {
      res.status(200).json({
        ok: false,
        fallbackRequired: true,
        provider,
        kind,
        message: 'Server SMS delivery unavailable; using sms: link fallback.',
      });
    }
  });

  return router;
}
