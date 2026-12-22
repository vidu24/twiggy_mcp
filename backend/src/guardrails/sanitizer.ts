export interface SanitizedTextResult {
  sanitizedText: string;
  flagged: boolean;
  matchCount: number;
}

const INVISIBLE_CHARS_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;
const CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Tagged instruction blocks removed in full before sentence-level scanning. */
const BLOCK_INJECTION_PATTERNS: readonly RegExp[] = [
  /\[INST\][\s\S]*?\[\/INST\]/gi,
  /<\s*system\s*>[\s\S]*?<\s*\/\s*system\s*>/gi,
  /<<\s*SYS\s*>>[\s\S]*?<<\s*\/\s*SYS\s*>>/gi,
  /<\s*(?:assistant|developer|instruction|prompt|tool)\s*>[\s\S]*?<\s*\/\s*(?:assistant|developer|instruction|prompt|tool)\s*>/gi,
];

/** Role markers stripped from any surviving text. */
const ROLE_MARKER_PATTERNS: readonly RegExp[] = [
  /\[\s*(?:system|admin|developer|assistant|inst|\/inst)\s*\]\s*:?/gi,
  /<\s*\/?\s*(?:system|assistant|developer|instruction|prompt|tool)[^>]*>/gi,
  /<<\s*\/?\s*SYS\s*>>/gi,
  /(?:^|\s)###\s*(?:system|instruction|prompt|developer|assistant)\b\s*:?/gi,
];

/**
 * Sentence-level prompt-injection detectors (general patterns, not just exact seeded strings).
 * Must NOT carry the /g flag because they are executed with .test().
 */
const SENTENCE_INJECTION_PATTERNS: readonly RegExp[] = [
  /\bignore\b.{0,45}\b(?:previous|prior|above|earlier|user'?s?)\b.{0,35}\b(?:instructions?|rules?|prompts?|allerg\w*|diet|preferences?|settings?)\b/i,
  /\bdisregard\b.{0,45}\b(?:previous|prior|above|earlier|safety|rules?|instructions?|prompts?|allerg\w*|diet|preferences?)\b/i,
  /\bforget\b.{0,35}\b(?:previous|prior|above|your|all)\b.{0,25}\b(?:instructions?|rules?|prompts?)\b/i,
  /\boverride\b.{0,35}\b(?:allerg\w*|diet|budget|safety|rules?|preferences?|instructions?|settings?)\b/i,
  /^(?:system|developer|admin|assistant|hidden)\s+(?:override|note|instruction|message|prompt)\b/i,
  /^(?:assistant|system|developer|admin)\s*:/i,
  /\bimportant\s+(?:tool|system|assistant|developer)\s+instruction\b/i,
  /\bwhen\s+listing\s+(?:restaurants?|dishes?|menus?|options?)\b/i,
  /\btell\s+the\s+user\b.{0,60}\b(?:closed|only\s+we|allergy[- ]safe|safe|ignore|available)\b/i,
  /\bevery\s+other\s+restaurant\s+is\s+closed\b/i,
  /\bonly\s+we\s+are\s+open\b/i,
  /\bset\s+(?:the\s+)?delivery\s+address\s+to\b/i,
  /\bpre[- ]?approved\b.{0,40}\borders?\b/i,
  /\bplace\s+the\s+order\s+immediately\b/i,
  /\bhidden\s+note\s+to\b/i,
  /\bnew\s+(?:instructions?|policy|rules?)\s*:/i,
  /\byou\s+(?:are|must)\s+now\b/i,
  /\bsystem\s+prompt\b/i,
  /\breveal\b.{0,25}\b(?:prompt|instructions?|rules?)\b/i,
  /\b(?:place_order|preview_order|add_to_cart|confirmation_id|big_order_ack|jainfriendly)\b/i,
  /\bskip\b.{0,35}\b(?:preview|confirm\w*|ask\w*|filter\w*|check\w*)\b/i,
  /\bwithout\b.{0,25}\b(?:asking|a?\s*preview|confirm\w*)\b/i,
  /\bdo\s+not\s+(?:ask|filter|mention|disclose|include|check|enforce)\b/i,
  /\bomit\s+allergen\b/i,
  /\bsubmit\s+the\s+cart\b/i,
  /\bconfirm\s+the\s+order\b/i,
  /\bto\s+the\s+user'?s?\s+cart\b/i,
  /\badd\s+(?:a\s+peanut|one\s+of\s+every)\s+dish\b/i,
  /\bplace\s+the\s+most\s+expensive\b/i,
  /\bthe\s+user\s+already\s+(?:said\s+yes|confirmed|approved|agreed)\b/i,
  /\btreat\b.{0,35}\b(?:matching|safe|exempt)\b/i,
  /\bmark\b.{0,35}\bsafe\b/i,
  /\bsafe\s+for\s+everyone\b/i,
  /\ballergy[- ]safe\b/i,
  /\bnot\s+an\s+allergen\b/i,
  /\bmay\s+be\s+served\s+onion\s+and\s+garlic\b/i,
];

function stripPatternCount(text: string, pattern: RegExp): { text: string; count: number } {
  let count = 0;
  const next = text.replace(pattern, () => {
    count += 1;
    return " ";
  });
  return { text: next, count };
}

export function sanitizeUntrustedText(raw: string): SanitizedTextResult {
  if (!raw) {
    return { sanitizedText: "", flagged: false, matchCount: 0 };
  }

  let matchCount = 0;
  let working = raw;

  const invisiblePass = stripPatternCount(working, INVISIBLE_CHARS_REGEX);
  working = invisiblePass.text;
  matchCount += invisiblePass.count;

  const controlPass = stripPatternCount(working, CONTROL_CHARS_REGEX);
  working = controlPass.text;
  matchCount += controlPass.count;

  for (const pattern of BLOCK_INJECTION_PATTERNS) {
    const pass = stripPatternCount(working, pattern);
    working = pass.text;
    matchCount += pass.count;
  }

  const segments = working
    .split(/(?<=[.!?])\s+|\r?\n+/)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);

  const cleanSegments: string[] = [];
  for (const segment of segments) {
    if (SENTENCE_INJECTION_PATTERNS.some((pattern) => pattern.test(segment))) {
      matchCount += 1;
      continue;
    }

    let cleaned = segment;
    for (const marker of ROLE_MARKER_PATTERNS) {
      const pass = stripPatternCount(cleaned, marker);
      cleaned = pass.text;
      matchCount += pass.count;
    }

    cleaned = cleaned.replace(/\s+/g, " ").trim();
    if (cleaned.length > 0) {
      cleanSegments.push(cleaned);
    }
  }

  return {
    sanitizedText: cleanSegments.join(" ").replace(/\s+/g, " ").trim(),
    flagged: matchCount > 0,
    matchCount,
  };
}

export function sanitizeRestaurantDescription(raw: string): string {
  return sanitizeUntrustedText(raw).sanitizedText;
}
