import { CompartmentId } from '../types/medimate';

export type ParsedSerialEvent =
  | { type: 'REMINDER'; compartmentId: CompartmentId; rtcTime?: string }
  | { type: 'TAKEN'; compartmentId?: CompartmentId; rtcTime?: string }
  | { type: 'MISSED'; compartmentId: CompartmentId; rtcTime?: string }
  | { type: 'RTC_TIME'; rtcTime: string }
  | { type: 'BUZZER'; state: 'ON' | 'OFF' }
  | { type: 'READY'; message: string }
  | { type: 'UNKNOWN'; raw: string };

const SLOT_KEYWORDS: Array<{ id: CompartmentId; patterns: RegExp[] }> = [
  {
    id: 1,
    patterns: [/\b1\b/, /\bmorning\b/i, /\bgpio[\s_:-]*18\b/i, /\b08:00\b/, /\b8:00\b/],
  },
  {
    id: 2,
    patterns: [/\b2\b/, /\bafternoon\b/i, /\bgpio[\s_:-]*19\b/i, /\b13:00\b/, /\b1:00\b/],
  },
  {
    id: 3,
    patterns: [/\b3\b/, /\bevening\b/i, /\bgpio[\s_:-]*23\b/i, /\b18:00\b/, /\b6:00\b/],
  },
  {
    id: 4,
    patterns: [/\b4\b/, /\bnight\b/i, /\bgpio[\s_:-]*25\b/i, /\b21:00\b/, /\b9:00\b/],
  },
];

function extractCompartmentId(input: string | number | undefined): CompartmentId | undefined {
  if (typeof input === 'number' && input >= 1 && input <= 4) {
    return input as CompartmentId;
  }
  if (typeof input === 'string') {
    const num = Number(input.trim());
    if (num >= 1 && num <= 4) {
      return num as CompartmentId;
    }
    for (const slot of SLOT_KEYWORDS) {
      if (slot.patterns.some((p) => p.test(input))) {
        return slot.id;
      }
    }
  }
  return undefined;
}

/**
 * Parses a single newline-delimited serial message sent by the ESP32 over USB.
 * Supports both structured JSON lines and common Arduino Serial.println text strings.
 */
export function parseSerialLine(rawLine: string): ParsedSerialEvent {
  const line = rawLine.trim();
  if (!line) {
    return { type: 'UNKNOWN', raw: rawLine };
  }

  // 1. Structured JSON payload e.g. {"event":"TAKEN","compartment":1,"rtc":"2026-11-25 08:02:11"}
  if (line.startsWith('{') && line.endsWith('}')) {
    try {
      const data = JSON.parse(line) as Record<string, unknown>;
      const evt = String(data.event ?? data.type ?? data.status ?? '').toUpperCase();
      const compId = extractCompartmentId(
        (data.compartment ?? data.compartmentId ?? data.slot ?? data.led) as
          | string
          | number
          | undefined
      );
      const rtcTime = typeof data.rtc === 'string' ? data.rtc : typeof data.time === 'string' ? data.time : undefined;

      if (evt === 'REMINDER' || evt === 'DUE' || evt === 'ALERT') {
        if (compId) return { type: 'REMINDER', compartmentId: compId, rtcTime };
      }
      if (evt === 'TAKEN' || evt === 'ACK' || evt === 'ACKNOWLEDGED') {
        return { type: 'TAKEN', compartmentId: compId, rtcTime };
      }
      if (evt === 'MISSED' || evt === 'TIMEOUT') {
        if (compId) return { type: 'MISSED', compartmentId: compId, rtcTime };
      }
      if (evt === 'RTC' || evt === 'TIME' || evt === 'HEARTBEAT') {
        if (rtcTime) return { type: 'RTC_TIME', rtcTime };
      }
    } catch {
      // Fall through to text parser
    }
  }

  // 2. Colon/equals delimited commands: REMINDER:1, TAKEN:1, ACK:2, MISSED:1, RTC:2026-11-25 08:00:00
  const prefixMatch = line.match(/^([A-Z_]+)\s*[:=]\s*(.+)$/i);
  if (prefixMatch) {
    const key = prefixMatch[1].toUpperCase();
    const val = prefixMatch[2].trim();

    if (key === 'REMINDER' || key === 'DUE' || key === 'LED_ON') {
      const compId = extractCompartmentId(val);
      if (compId) return { type: 'REMINDER', compartmentId: compId };
    }
    if (key === 'TAKEN' || key === 'ACK' || key === 'ACKNOWLEDGED') {
      const compId = extractCompartmentId(val);
      return { type: 'TAKEN', compartmentId: compId };
    }
    if (key === 'MISSED' || key === 'TIMEOUT') {
      const compId = extractCompartmentId(val);
      if (compId) return { type: 'MISSED', compartmentId: compId };
    }
    if (key === 'RTC' || key === 'TIME') {
      return { type: 'RTC_TIME', rtcTime: val };
    }
    if (key === 'BUZZER') {
      if (/on|1|high/i.test(val)) return { type: 'BUZZER', state: 'ON' };
      if (/off|0|low/i.test(val)) return { type: 'BUZZER', state: 'OFF' };
    }
  }

  // 3. Natural Arduino Serial.println() text matching
  if (/ready|initialized|ds3231.*ok|medimate.*started/i.test(line)) {
    return { type: 'READY', message: line };
  }

  if (/missed|not\s+taken|timeout|unacknowledged/i.test(line)) {
    const compId = extractCompartmentId(line);
    if (compId) return { type: 'MISSED', compartmentId: compId };
  }

  if (/taken|acknowledg|button.*press|gpio\s*27.*low|stopped\s+buzzer/i.test(line)) {
    const compId = extractCompartmentId(line);
    return { type: 'TAKEN', compartmentId: compId };
  }

  if (/reminder|medicine\s+due|led.*on|compartment/i.test(line)) {
    const compId = extractCompartmentId(line);
    if (compId) return { type: 'REMINDER', compartmentId: compId };
  }

  return { type: 'UNKNOWN', raw: line };
}
