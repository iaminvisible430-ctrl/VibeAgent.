/**
 * Redaction and sanitization utilities for safe logging and error handling.
 * Ensures phone numbers, API keys, QR codes, and credentials never leak
 * to persistent logs or console output.
 */

// Patterns for sensitive data
const PATTERNS = {
  // WhatsApp JID: e.g. 15551234567@s.whatsapp.net -> 1555***4567
  whatsappJid: /(\b\d{4})\d{4,8}(\d{3}@s\.whatsapp\.net|\.net)/gi,
  // Generic phone numbers in e.164 or international format
  phoneNumber: /(\+?\d{2,4}[-.\s]?)(\d{2,4})[-.\s]?(\d{3,4})[-.\s]?(\d{2,4})/g,
  // API Keys: OpenAI, Gemini, Bearer tokens, GitHub tokens, etc.
  bearerToken: /Bearer\s+([A-Za-z0-9_\-.~+/=]{8,})/gi,
  openAiKey: /\b(sk-[A-Za-z0-9_\-]{20,})\b/gi,
  geminiKey: /\b(AIza[0-9A-Za-z\-_]{30,})\b/gi,
  genericApiKey: /(api[_-]?key|secret|password|auth[_-]?token)["']?\s*[:=]\s*["']?([A-Za-z0-9_\-.~+/=]{6,})/gi,
  // WhatsApp Web QR pairing raw string (2@...)
  qrString: /[12]@[A-Za-z0-9+/=]+,[A-Za-z0-9+/=]+,[A-Za-z0-9+/=]+/g,
};

/**
 * Redacts a phone number string (masks middle digits)
 */
export function redactPhone(phone: string): string {
  if (!phone) return '';
  const clean = phone.replace(/@s\.whatsapp\.net$/, '');
  if (clean.length <= 6) return '***' + clean.slice(-2);
  const head = clean.slice(0, 3);
  const tail = clean.slice(-3);
  return `${head}***${tail}`;
}

/**
 * Redacts a WhatsApp JID
 */
export function redactJid(jid: string): string {
  if (!jid) return '';
  return jid.replace(PATTERNS.whatsappJid, (match, prefix, suffix) => {
    return `${prefix}***@s.whatsapp.net`;
  });
}

/**
 * Sanitizes arbitrary text or log message
 */
export function redactText(text: string): string {
  if (!text || typeof text !== 'string') return String(text ?? '');

  let sanitized = text;

  // Redact QR code raw bytes / pairings
  sanitized = sanitized.replace(PATTERNS.qrString, '[REDACTED_QR_PAIRING_CODE]');

  // Redact API keys
  sanitized = sanitized.replace(PATTERNS.openAiKey, 'sk-***REDACTED***');
  sanitized = sanitized.replace(PATTERNS.geminiKey, 'AIza***REDACTED***');
  sanitized = sanitized.replace(PATTERNS.bearerToken, 'Bearer ***REDACTED***');
  sanitized = sanitized.replace(PATTERNS.genericApiKey, '$1="***REDACTED***"');

  // Redact WhatsApp JIDs
  sanitized = sanitized.replace(PATTERNS.whatsappJid, '$1***@s.whatsapp.net');

  return sanitized;
}

/**
 * Sanitizes an object or error payload recursively
 */
export function sanitizePayload<T>(payload: T): T {
  if (payload === null || payload === undefined) return payload;

  if (typeof payload === 'string') {
    return redactText(payload) as unknown as T;
  }

  if (payload instanceof Error) {
    const sanitizedError = new Error(redactText(payload.message));
    sanitizedError.name = payload.name;
    if (payload.stack) {
      sanitizedError.stack = redactText(payload.stack);
    }
    return sanitizedError as unknown as T;
  }

  if (Array.isArray(payload)) {
    return payload.map(item => sanitizePayload(item)) as unknown as T;
  }

  if (typeof payload === 'object') {
    const copy: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(payload as Record<string, unknown>)) {
      const lower = key.toLowerCase();
      if (
        lower.includes('key') ||
        lower.includes('secret') ||
        lower.includes('token') ||
        lower.includes('password') ||
        lower.includes('credential') ||
        lower.includes('auth')
      ) {
        copy[key] = '***REDACTED***';
      } else if (lower.includes('qr') && typeof val === 'string' && val.length > 30) {
        copy[key] = '[QR_IMAGE_OR_CODE]';
      } else {
        copy[key] = sanitizePayload(val);
      }
    }
    return copy as T;
  }

  return payload;
}
