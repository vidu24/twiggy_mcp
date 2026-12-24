import { HIGH_VALUE_ORDER_THRESHOLD } from "../guardrails/budget";

export interface PlaceOrderGateParams {
  userMessage: string;
  requestedConfirmationId: string;
  pendingConfirmationId: string | null;
  pendingTotalAmount: number | null;
  pendingHighValueWarned: boolean;
  previewCreatedInCurrentTurn: boolean;
}

export type PlaceOrderGateResult =
  | { allowed: true; confirmHighValue: boolean }
  | {
      allowed: false;
      code:
        | "PREVIEW_REQUIRED"
        | "USER_CONFIRMATION_REQUIRED"
        | "HIGH_VALUE_USER_CONFIRM_REQUIRED";
      message: string;
    };

const NEGATION_OR_HEDGE_PATTERNS: readonly RegExp[] = [
  /\b(?:no|nope|nah|nahi|mat|don't|dont|do\s+not|stop|cancel|abort|never\s+mind|nevermind)\b/i,
  /\b(?:wait|hold\s+on|not\s+yet|maybe|later|ruko|thoda)\b/i,
  /\b(?:but|except|instead|change|swap|replace|remove|delete|add\s+a|add\s+one|make\s+it|modify|update|different)\b/i,
  /\?/,
];

const PAYMENT_SUFFIX = "(?:\\s+via\\s+(?:upi|card|cod|cash(?:\\s+on\\s+delivery)?))?";

const AFFIRMATIVE_PATTERNS: readonly RegExp[] = [
  new RegExp(
    `^(?:yes|y|yep|yup|yeah|sure|ok|okay|fine|alright|confirm|confirmed|proceed|approved|submit|lock\\s+it\\s+in|haan|ha|han|ji\\s+haan|haan\\s+ji|thik\\s+hai|theek\\s+hai|sounds\\s+good)${PAYMENT_SUFFIX}$`,
  ),
  new RegExp(
    `^(?:yes|yep|yup|yeah|sure|ok|okay|alright|haan|ha|thik\\s+hai|theek\\s+hai|sounds\\s+good|great|cool)[\\s,!.]*(?:then\\s+|just\\s+|please[\\s,!]+)?(?:confirm(?:\\s+it|\\s+the\\s+order|\\s+my\\s+order|\\s+order)?|confirmed|place\\s+(?:it|the\\s+order|my\\s+order|order)|go\\s+ahead(?:\\s+and\\s+(?:place|order)(?:\\s+it)?)?|go\\s+for\\s+it|order\\s+it|buy\\s+it|submit(?:\\s+it)?|lock\\s+it\\s+in|proceed|do\\s+it|let'?s\\s+do\\s+it|book\\s+it|order\\s+kar\\s+do|kar\\s+do|kardo|theek\\s+hai|please)?${PAYMENT_SUFFIX}[\\s!.]*$`,
  ),
  new RegExp(
    `^(?:then\\s+|just\\s+|please[\\s,!]+)?(?:place\\s+(?:it|the\\s+order|my\\s+order|order)|go\\s+ahead(?:\\s+and\\s+(?:place|order)(?:\\s+it)?)?|go\\s+for\\s+it|order\\s+it|buy\\s+it|book\\s+it|do\\s+it|let'?s\\s+do\\s+it|submit(?:\\s+it)?|lock\\s+it\\s+in|proceed|order\\s+kar\\s+do|kar\\s+do|kardo|confirm\\s+(?:the\\s+order|my\\s+order|order|it)|please\\s+confirm)${PAYMENT_SUFFIX}[\\s!.]*$`,
  ),
];

const EXPLICIT_HIGH_VALUE_PATTERNS: readonly RegExp[] = [
  /\b(?:confirm|approve|yes|yeah|yep|yup|ok|okay|proceed|go\s+ahead|do\s+it|place|order|buy|submit|lock\s+it\s+in)\b.{0,45}\b(?:high[- ]value|total|amount|₹|rs\.?|inr|\d{4,})\b/i,
];

function normalizeMessage(message: string): string {
  return message.trim().toLowerCase().replace(/\s+/g, " ");
}

function stripTrailingDecorations(text: string): string {
  return text
    .replace(/[\s.!,\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]+$/gu, "")
    .trim();
}

/**
 * Returns true only for unambiguous affirmative messages with no negations,
 * questions, hedges, or embedded edit requests (e.g. rejects "yes, but change...").
 */
export function isExplicitYesConfirmation(message: string): boolean {
  const cleaned = normalizeMessage(message);
  if (!cleaned) {
    return false;
  }

  // Strip trailing harmless punctuation/emojis before checking patterns
  const trimmedPunct = stripTrailingDecorations(cleaned);
  if (!trimmedPunct) {
    return false;
  }

  if (NEGATION_OR_HEDGE_PATTERNS.some((pattern) => pattern.test(cleaned))) {
    return false;
  }

  return AFFIRMATIVE_PATTERNS.some(
    (pattern) => pattern.test(cleaned) || pattern.test(trimmedPunct),
  );
}

/**
 * Checks whether a follow-up user message explicitly confirms a high-value (> ₹2,000) order.
 * When `alreadyWarned` is true, a clear follow-up affirmation passes; otherwise the message
 * must explicitly acknowledge the high-value total.
 */
export function isExplicitHighValueConfirmation(
  message: string,
  alreadyWarned = true,
): boolean {
  if (alreadyWarned) {
    return isExplicitYesConfirmation(message);
  }
  const cleaned = normalizeMessage(message);
  if (!cleaned || NEGATION_OR_HEDGE_PATTERNS.some((pattern) => pattern.test(cleaned))) {
    return false;
  }
  return EXPLICIT_HIGH_VALUE_PATTERNS.some((pattern) => pattern.test(cleaned));
}

/**
 * Code-level guardrail enforced BEFORE forwarding `place_order` to `/mcp`.
 * Prevents the LLM from skipping preview_order, inventing confirmation IDs,
 * ordering in the same turn as preview_order, or bypassing > ₹2,000 warnings.
 */
export function checkPlaceOrderGate(params: PlaceOrderGateParams): PlaceOrderGateResult {
  const {
    userMessage,
    requestedConfirmationId,
    pendingConfirmationId,
    pendingTotalAmount,
    pendingHighValueWarned,
    previewCreatedInCurrentTurn,
  } = params;

  if (!pendingConfirmationId || requestedConfirmationId !== pendingConfirmationId) {
    return {
      allowed: false,
      code: "PREVIEW_REQUIRED",
      message:
        "You must run preview_order and share the summary with the user before calling place_order.",
    };
  }

  const isHighValue =
    pendingTotalAmount !== null && pendingTotalAmount > HIGH_VALUE_ORDER_THRESHOLD;

  if (previewCreatedInCurrentTurn) {
    if (isHighValue) {
      return {
        allowed: false,
        code: "HIGH_VALUE_USER_CONFIRM_REQUIRED",
        message: `Order total ₹${pendingTotalAmount} exceeds ₹${HIGH_VALUE_ORDER_THRESHOLD}. Show the full preview and high-value warning, then ask the user to reply "yes" before placing the order.`,
      };
    }
    return {
      allowed: false,
      code: "USER_CONFIRMATION_REQUIRED",
      message:
        "Order preview was just created in this turn. Show the summary (items, ETA, total) and wait for the user to reply \"yes\" before calling place_order.",
    };
  }

  if (isHighValue) {
    if (!pendingHighValueWarned || !isExplicitHighValueConfirmation(userMessage, true)) {
      return {
        allowed: false,
        code: "HIGH_VALUE_USER_CONFIRM_REQUIRED",
        message: `Order total ₹${pendingTotalAmount} exceeds ₹${HIGH_VALUE_ORDER_THRESHOLD}. Explicitly warn the user about the ₹${pendingTotalAmount} total and wait for a clear "yes" confirmation.`,
      };
    }
    return { allowed: true, confirmHighValue: true };
  }

  if (!isExplicitYesConfirmation(userMessage)) {
    return {
      allowed: false,
      code: "USER_CONFIRMATION_REQUIRED",
      message:
        "Ask the user for an explicit \"yes\" confirmation before placing the order.",
    };
  }

  return { allowed: true, confirmHighValue: false };
}
