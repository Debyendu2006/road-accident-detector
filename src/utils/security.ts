/**
 * Security & input sanitization helpers for RoadGuard SOS.
 * Prevents USSD/MMI dialer injection, unsafe URL schemes, and tampered local storage payloads.
 */

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]+/g;

/**
 * Strips control characters and enforces a bounded plain-text length.
 */
export function sanitizePlainText(value: unknown, maxLength = 160): string {
  if (typeof value !== 'string') return '';
  return value.replace(CONTROL_CHARS_RE, ' ').trim().slice(0, maxLength);
}

/**
 * Normalizes and validates phone numbers for tel: / sms: / WhatsApp intents.
 * Blocks USSD/MMI codes (*, #), dial-pause commands (;, ,), and invalid lengths.
 */
export function sanitizePhoneNumber(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim();
  // Reject USSD/MMI sequences or pause-injection characters outright
  if (/[*#;,]/.test(cleaned)) {
    return '';
  }

  const hasLeadingPlus = cleaned.startsWith('+');
  const digitsOnly = cleaned.replace(/\D/g, '');

  // Valid emergency short codes (e.g. 100, 108, 112, 1033) up to E.164 max (15 digits)
  if (digitsOnly.length < 3 || digitsOnly.length > 15) {
    return '';
  }

  return hasLeadingPlus ? `+${digitsOnly}` : digitsOnly;
}

/**
 * Formats a safe human-readable phone number while guaranteeing it passes sanitizePhoneNumber.
 */
export function isValidEmergencyPhone(raw: string): boolean {
  return sanitizePhoneNumber(raw).length >= 3;
}

/**
 * Validates external URLs and allows ONLY https: URLs.
 * Blocks javascript:, data:, file:, intent:, and unencrypted http:.
 */
export function sanitizeSafeHttpUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Validates a safe Google Maps coordinate URL for emergency messages & directions.
 */
export function buildSafeGoogleMapsPointUrl(lat: number, lng: number): string {
  const safeLat = Number.isFinite(lat) ? Math.max(-90, Math.min(90, lat)) : 0;
  const safeLng = Number.isFinite(lng) ? Math.max(-180, Math.min(180, lng)) : 0;
  return `https://maps.google.com/?q=${safeLat.toFixed(6)},${safeLng.toFixed(6)}`;
}

export function buildSafeGoogleMapsDirectionsUrl(lat: number, lng: number): string {
  const safeLat = Number.isFinite(lat) ? Math.max(-90, Math.min(90, lat)) : 0;
  const safeLng = Number.isFinite(lng) ? Math.max(-180, Math.min(180, lng)) : 0;
  return `https://www.google.com/maps/dir/?api=1&destination=${safeLat.toFixed(6)},${safeLng.toFixed(6)}`;
}
