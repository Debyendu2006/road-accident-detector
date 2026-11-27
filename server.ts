import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]+/g;

function sanitizePlainText(value: unknown, maxLength = 320): string {
  if (typeof value !== 'string') return '';
  return value.replace(CONTROL_CHARS_RE, ' ').trim().slice(0, maxLength);
}

function sanitizePhoneNumber(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim();
  if (/[*#;,]/.test(cleaned)) return '';
  const hasLeadingPlus = cleaned.startsWith('+');
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return '';
  return hasLeadingPlus ? `+${digits}` : digits;
}

// In-memory sliding-window rate limiter (max 5 SOS dispatches per IP per 10 minutes)
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 5;
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(clientIp: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const recent = (rateBuckets.get(clientIp) ?? []).filter((ts) => ts > windowStart);

  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = recent[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateBuckets.set(clientIp, recent);
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  rateBuckets.set(clientIp, recent);
  return { allowed: true, retryAfterSec: 0 };
}

function getConfiguredSmsProvider(): 'twilio' | 'msg91' | 'none' {
  if (
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_FROM_NUMBER
  ) {
    return 'twilio';
  }
  if (process.env.MSG91_AUTH_KEY && (process.env.MSG91_FLOW_ID || process.env.MSG91_SENDER_ID)) {
    return 'msg91';
  }
  return 'none';
}

async function sendTwilioSms(to: string, body: string): Promise<void> {
  const sid = process.env.TWILIO_ACCOUNT_SID || '';
  const token = process.env.TWILIO_AUTH_TOKEN || '';
  const from = process.env.TWILIO_FROM_NUMBER || '';

  const authHeader = Buffer.from(`${sid}:${token}`).toString('base64');
  const form = new URLSearchParams({ To: to, From: from, Body: body });

  const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  if (!resp.ok) {
    const err = new Error(`Twilio API returned HTTP ${resp.status}`) as Error & { status?: number };
    err.status = resp.status;
    throw err;
  }
}

async function sendMsg91Sms(recipients: string[], message: string): Promise<void> {
  const authKey = process.env.MSG91_AUTH_KEY || '';
  const flowId = process.env.MSG91_FLOW_ID || '';
  const sender = process.env.MSG91_SENDER_ID || 'RDGRD';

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
      // Do not retry non-transient 4xx validation/auth errors (except 429)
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

async function createAppServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      smsProvider: getConfiguredSmsProvider(),
    });
  });

  app.post('/api/sos', async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rate = checkRateLimit(clientIp);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        ok: false,
        fallbackRequired: true,
        error: 'Rate limit exceeded. Use on-device sms: composer fallback immediately.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ ok: false, error: 'Invalid JSON request body.' });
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

    const kind = body.kind === 'im_ok' ? 'im_ok' : 'sos';
    const rawRecipients = Array.isArray(body.recipients) ? body.recipients : [];
    const recipients = Array.from(
      new Set(
        rawRecipients
          .slice(0, 10)
          .map((item) => sanitizePhoneNumber(item))
          .filter((num) => num.length >= 7)
      )
    );

    if (recipients.length === 0) {
      res.status(400).json({
        ok: false,
        error: 'At least one valid emergency contact phone number is required.',
      });
      return;
    }

    const message = sanitizePlainText(body.message, 640);
    if (message.length < 10) {
      res.status(400).json({ ok: false, error: 'Emergency message text is required.' });
      return;
    }

    const provider = getConfiguredSmsProvider();
    if (provider === 'none') {
      res.status(503).json({
        ok: false,
        fallbackRequired: true,
        provider: 'none',
        error:
          'SMS provider credentials (Twilio or MSG91) are not configured on the server; use device sms: fallback.',
      });
      return;
    }

    try {
      await withRetry(async () => {
        if (provider === 'twilio') {
          await Promise.all(recipients.map((to) => sendTwilioSms(to, message)));
        } else {
          await sendMsg91Sms(recipients, message);
        }
      });

      res.json({
        ok: true,
        provider,
        kind,
        deliveredCount: recipients.length,
      });
    } catch {
      res.status(502).json({
        ok: false,
        fallbackRequired: true,
        provider,
        error: 'Server SMS delivery failed after retries; use device sms: fallback.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RoadGuard SOS server listening on http://0.0.0.0:${PORT}`);
  });
}

void createAppServer();
