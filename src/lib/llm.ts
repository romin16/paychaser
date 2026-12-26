import crypto from "node:crypto";
import {
  agentDecisionOutputSchema,
  buildDecisionSystemPrompt,
  buildReplySystemPrompt,
  buildReplyUserMessage,
  replyParseOutputSchema,
  validateTemplateSafety,
  type AgentAction,
  type AgentDecisionOutput,
  type ReplyParseOutput,
} from "./llm-guardrails.ts";
import type { ClientLanguage, InvoiceStatus, MessageDirection, MessageStatus } from "./types.ts";

export type LlmProviderName = "sarvam" | "openai" | "template" | "cache";

export interface SanitizedDecisionContext {
  client_name: string;
  language: ClientLanguage;
  invoice_status: InvoiceStatus;
  amount_rupees: number;
  outstanding_rupees: number;
  due_date: string;
  days_overdue: number;
  broken_promises: number;
  past_invoices: number;
  past_late: number;
  allowed_actions: AgentAction[];
  recent_messages: Array<{
    direction: MessageDirection;
    status: MessageStatus;
    body: string;
    created_at: string;
  }>;
}

export interface LlmUsageLog {
  purpose: "agent_decision" | "reply_parse";
  provider: "sarvam" | "openai";
  inputTokens: number;
  outputTokens: number;
  ok: boolean;
}

export interface AdapterResult<T> {
  output: T;
  provider: LlmProviderName;
  fallbackReason: string | null;
}

export interface LlmAdapterOptions {
  fetchImpl?: typeof fetch;
  env?: Record<string, string | undefined>;
  recordCall?: (entry: LlmUsageLog) => Promise<void>;
  countCallsToday?: () => Promise<number>;
  cache?: Map<string, string>;
  timeoutMs?: number;
  /** Optional hook for capturing failure diagnostics in tests without spamming stderr. */
  onFailure?: (info: {
    purpose: "agent_decision" | "reply_parse";
    provider: "sarvam" | "openai";
    attempt: number;
    error: string;
    rawOutput: string | null;
    finishReason: string | null;
    completionTokens: number | null;
  }) => void;
}

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v2/chat/completions";
const OPENAI_ENDPOINT = "https://api.openai.com/v1/chat/completions";
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_TOKENS = 1024;
const MAX_CACHE_ENTRIES = 200;

const defaultCache = new Map<string, string>();

/**
 * Builds sanitized LLM context using the full client name as plain text.
 * Phone numbers and pay tokens are NEVER included in LLM context.
 */
export function buildSanitizedDecisionContext(input: {
  clientName: string;
  language: ClientLanguage;
  status: InvoiceStatus;
  amountPaise: number;
  paidPaise: number;
  dueDate: string;
  daysOverdue: number;
  brokenPromises: number;
  pastInvoices: number;
  pastLate: number;
  allowedActions: AgentAction[];
  messages: Array<{
    direction: MessageDirection;
    status: MessageStatus;
    body: string;
    created_at: string;
  }>;
}): SanitizedDecisionContext {
  const fullName = input.clientName.trim() || "Client";
  const last6 = [...input.messages]
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    .slice(-6)
    .map((m) => ({
      direction: m.direction,
      status: m.status,
      body: m.body.slice(0, 400),
      created_at: m.created_at,
    }));

  return {
    client_name: fullName,
    language: input.language,
    invoice_status: input.status,
    amount_rupees: Math.round(input.amountPaise / 100),
    outstanding_rupees: Math.max(0, Math.round((input.amountPaise - input.paidPaise) / 100)),
    due_date: input.dueDate,
    days_overdue: input.daysOverdue,
    broken_promises: input.brokenPromises,
    past_invoices: input.pastInvoices,
    past_late: input.pastLate,
    allowed_actions: input.allowedActions,
    recent_messages: last6,
  };
}

/**
 * Deterministic fallback action selector used when no LLM keys exist,
 * the daily call limit is hit, or both providers fail validation.
 */
export function pickFallbackAction(allowedActions: AgentAction[]): AgentAction {
  const priority: AgentAction[] = [
    "ESCALATE",
    "OFFER_INSTALMENT",
    "REMIND_FIRM",
    "REMIND_GENTLE",
    "WAIT",
  ];
  for (const action of priority) {
    if (allowedActions.includes(action)) return action;
  }
  return "WAIT";
}

function buildPlainFallbackReason(
  action: AgentAction,
  context: SanitizedDecisionContext
): string {
  switch (action) {
    case "WAIT":
      return "No reminder action is allowed right now, so waiting is the safest step.";
    case "REMIND_GENTLE":
      return `Invoice is ${context.days_overdue} day(s) overdue with no broken promises, so a gentle reminder is recommended.`;
    case "REMIND_FIRM":
      return context.broken_promises > 0
        ? `Invoice is ${context.days_overdue} day(s) overdue after ${context.broken_promises} broken promise(s), so a firm reminder is recommended.`
        : `Invoice is ${context.days_overdue} day(s) overdue with no open promise, so a firm reminder is recommended.`;
    case "OFFER_INSTALMENT":
      return context.broken_promises > 0
        ? "A payment promise was broken, so offering an instalment plan may help recover the balance."
        : "The client reported payment difficulty, so offering an instalment plan is recommended.";
    case "ESCALATE":
      if (context.invoice_status === "DISPUTED") {
        return "The client disputed this invoice, so reminders are paused and owner review is recommended.";
      }
      if (context.broken_promises >= 2) {
        return `${context.broken_promises} payment promises were broken, so internal owner escalation is recommended.`;
      }
      return "Unanswered follow-ups have reached the limit, so internal owner escalation is recommended.";
  }
}

function buildFixedTemplate(
  language: ClientLanguage,
  action: Exclude<AgentAction, "WAIT" | "ESCALATE">,
  clientName: string
): string {
  const templates: Record<
    ClientLanguage,
    Record<Exclude<AgentAction, "WAIT" | "ESCALATE">, string>
  > = {
    en: {
      REMIND_GENTLE: `Hello ${clientName}, a gentle reminder that {amount} has been overdue since {due_date}. You can complete the payment here: {pay_link}. Thank you.`,
      REMIND_FIRM: `Hello ${clientName}, your payment of {amount} has been pending since {due_date}. Please settle it at the earliest using {pay_link}. Thank you.`,
      OFFER_INSTALMENT: `Hello ${clientName}, {amount} has been pending since {due_date}. If paying in one go is difficult, reply to discuss an instalment plan, or pay here: {pay_link}.`,
    },
    hi: {
      REMIND_GENTLE: `नमस्ते ${clientName}, विनम्र याद दिलाना चाहते हैं कि {amount} का भुगतान {due_date} से लंबित है। कृपया यहाँ भुगतान करें: {pay_link}। धन्यवाद।`,
      REMIND_FIRM: `नमस्ते ${clientName}, {amount} का भुगतान {due_date} से बकाया है। कृपया जल्द से जल्द यहाँ भुगतान पूरा करें: {pay_link}। धन्यवाद।`,
      OFFER_INSTALMENT: `नमस्ते ${clientName}, {amount} का भुगतान {due_date} से लंबित है। यदि एक साथ भुगतान करना कठिन हो, तो किस्तों के विकल्प के लिए उत्तर दें या यहाँ भुगतान करें: {pay_link}।`,
    },
    mr: {
      REMIND_GENTLE: `नमस्कार ${clientName}, नम्र स्मरणपत्र: {amount} चे पेमेंट {due_date} पासून थकीत आहे. कृपया येथे भरा: {pay_link}. धन्यवाद.`,
      REMIND_FIRM: `नमस्कार ${clientName}, {amount} चे पेमेंट {due_date} पासून प्रलंबित आहे. कृपया लवकरात लवकर येथे पेमेंट पूर्ण करा: {pay_link}. धन्यवाद.`,
      OFFER_INSTALMENT: `नमस्कार ${clientName}, {amount} चे पेमेंट {due_date} पासून थकीत आहे. एकरकमी भरणे कठीण असल्यास हप्त्यांबद्दल उत्तर द्या किंवा येथे भरा: {pay_link}.`,
    },
    hinglish: {
      REMIND_GENTLE: `Namaste ${clientName}, ek gentle reminder hai ki aapka {amount} payment {due_date} se pending hai. Kripya yahan complete karein: {pay_link}. Dhanyavaad.`,
      REMIND_FIRM: `Namaste ${clientName}, aapka {amount} payment {due_date} se overdue hai. Kripya jald se jald yahan payment complete karein: {pay_link}. Dhanyavaad.`,
      OFFER_INSTALMENT: `Namaste ${clientName}, aapka {amount} payment {due_date} se pending hai. Agar ek saath payment mushkil ho toh instalment ke liye reply karein, ya yahan pay karein: {pay_link}.`,
    },
  };
  return (templates[language] ?? templates.hinglish)[action];
}

/**
 * Returns a plain-language owner-facing reason and safe template (never embeds raw provider errors).
 */
export function buildFallbackDecision(
  context: SanitizedDecisionContext
): AgentDecisionOutput {
  const action = pickFallbackAction(context.allowed_actions);
  const reason = buildPlainFallbackReason(action, context);
  if (action === "WAIT" || action === "ESCALATE") {
    return { action, reason, message_template: "" };
  }
  return {
    action,
    reason,
    message_template: buildFixedTemplate(context.language, action, context.client_name),
  };
}

function addDaysIsoDate(yyyyMmDd: string, days: number): string {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/**
 * Deterministic reply parser used when LLM keys are missing, daily limit is hit,
 * or providers fail. Handles English, Hindi, Marathi, and Hinglish keywords cleanly.
 */
export function buildFallbackReplyParse(
  replyText: string,
  simulatedDate: string
): ReplyParseOutput {
  const text = replyText.trim();
  const lower = text.toLowerCase();

  if (
    /\b(already paid|paid already|sent payment|payment done|kar diya|bhej diya|bhej chuka|transfer kar diya)\b/i.test(
      lower
    ) ||
    /(भेज दिए|भुगतान कर दिया|पाठवले आहेत)/.test(text)
  ) {
    return {
      intent: "CLAIMS_PAID",
      promised_date: null,
      promised_amount: null,
      confidence: 0.85,
      summary: "Client claims payment has already been sent.",
    };
  }

  if (
    /\b(dispute|wrong|galat|incorrect|discrepancy|mismatch|overcharged|issue with bill)\b/i.test(
      lower
    ) ||
    /(गलत|चुकीचे|तफावत)/.test(text)
  ) {
    return {
      intent: "DISPUTE",
      promised_date: null,
      promised_amount: null,
      confidence: 0.85,
      summary: "Client disputed the invoice details.",
    };
  }

  const promisesTomorrow =
    /\b(kal|tomorrow)\b/i.test(lower) &&
    /\b(pakka|bhej|pay|send|clear|transfer|de dunga|dunga|dungi|kar dunga)\b/i.test(lower);
  const promisesTomorrowIndic =
    /(कल|उद्या)/.test(text) && /(देंगे|दूंगा|पाठवतो|पाठवते|भेज)/.test(text);
  const explicitDateMatch = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text);

  if (promisesTomorrow || promisesTomorrowIndic || explicitDateMatch) {
    const promisedDate = explicitDateMatch
      ? explicitDateMatch[1]
      : addDaysIsoDate(simulatedDate, 1);
    return {
      intent: "PROMISE",
      promised_date: promisedDate,
      promised_amount: null,
      confidence: 0.88,
      summary: `Client promised to pay on ${promisedDate}.`,
    };
  }

  if (
    /\b(hardship|tight|cash\s*flow|difficult|mushkil|paise nahi|no money|financial|instalment|installment)\b/i.test(
      lower
    ) ||
    /(मुश्किल|अडचण|पैसे नहीं|पैसे नाहीत)/.test(text)
  ) {
    return {
      intent: "HARDSHIP",
      promised_date: null,
      promised_amount: null,
      confidence: 0.8,
      summary: "Client reported financial difficulty without a committed date.",
    };
  }

  return {
    intent: "OTHER",
    promised_date: null,
    promised_amount: null,
    confidence: 0.55,
    summary: "Unclear reply — flagged for owner review.",
  };
}

function cacheKey(purpose: string, payload: unknown): string {
  return crypto
    .createHash("sha256")
    .update(`${purpose}:${JSON.stringify(payload)}`)
    .digest("hex");
}

function setBoundedCache(cache: Map<string, string>, key: string, value: string): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) cache.delete(firstKey);
  }
  cache.set(key, value);
}

interface ChatCompletionResult {
  rawText: string;
  finishReason: string | null;
  inputTokens: number;
  outputTokens: number;
}

async function callJsonChatCompletion(params: {
  provider: "sarvam" | "openai";
  apiKey: string;
  model: string;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  fetchImpl: typeof fetch;
  timeoutMs: number;
}): Promise<ChatCompletionResult> {
  const endpoint = params.provider === "sarvam" ? SARVAM_ENDPOINT : OPENAI_ENDPOINT;
  const headers: Record<string, string> =
    params.provider === "sarvam"
      ? {
          "Content-Type": "application/json",
          "api-subscription-key": params.apiKey,
        }
      : {
          "Content-Type": "application/json",
          Authorization: `Bearer ${params.apiKey}`,
        };

  const res = await params.fetchImpl(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: params.model,
      messages: params.messages,
      temperature: 0.1,
      max_tokens: DEFAULT_MAX_TOKENS,
      response_format: { type: "json_object" },
    }),
    signal: AbortSignal.timeout(params.timeoutMs),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${params.provider} HTTP ${res.status}: ${text.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: unknown }; finish_reason?: string | null }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const content = data?.choices?.[0]?.message?.content;
  const finishReason = data?.choices?.[0]?.finish_reason ?? null;
  const inputTokens = Number(data?.usage?.prompt_tokens ?? 0);
  const outputTokens = Number(data?.usage?.completion_tokens ?? 0);

  if (typeof content !== "string") {
    throw new Error(
      `${params.provider} missing choices[0].message.content (finish_reason=${finishReason})`
    );
  }

  return { rawText: content, finishReason, inputTokens, outputTokens };
}

function getDailyLimit(env: Record<string, string | undefined>): number {
  const raw = env.LLM_DAILY_CALL_LIMIT;
  const parsed = raw ? Number(raw) : 50;
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 50;
}

function getProviderOrder(env: Record<string, string | undefined>): Array<"sarvam" | "openai"> {
  const preferred = (env.LLM_PROVIDER || "sarvam").toLowerCase();
  if (preferred === "none") return [];
  const order: Array<"sarvam" | "openai"> =
    preferred === "openai" ? ["openai", "sarvam"] : ["sarvam", "openai"];
  return order.filter((p) =>
    p === "sarvam" ? Boolean(env.SARVAM_API_KEY?.trim()) : Boolean(env.OPENAI_API_KEY?.trim())
  );
}

function defaultLogFailure(info: {
  purpose: "agent_decision" | "reply_parse";
  provider: "sarvam" | "openai";
  attempt: number;
  error: string;
  rawOutput: string | null;
  finishReason: string | null;
  completionTokens: number | null;
}): void {
  console.warn("[llm-failure]", {
    purpose: info.purpose,
    provider: info.provider,
    attempt: info.attempt,
    finishReason: info.finishReason,
    completionTokens: info.completionTokens,
    error: info.error,
    rawOutput: info.rawOutput ? info.rawOutput.slice(0, 1000) : null,
  });
}

async function runWithProviderFallback<T>(params: {
  purpose: "agent_decision" | "reply_parse";
  cachePayload: unknown;
  systemPrompt: string;
  userPrompt: string;
  validate: (raw: unknown) => { ok: true; value: T } | { ok: false; error: string };
  fallback: () => T;
  options?: LlmAdapterOptions;
}): Promise<AdapterResult<T>> {
  const env = params.options?.env ?? process.env;
  const fetchImpl = params.options?.fetchImpl ?? fetch;
  const cache = params.options?.cache ?? defaultCache;
  const timeoutMs = params.options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const logFailure = params.options?.onFailure ?? defaultLogFailure;
  const key = cacheKey(params.purpose, params.cachePayload);

  const cached = cache.get(key);
  if (cached) {
    const rechecked = params.validate(JSON.parse(cached));
    if (rechecked.ok) {
      return { output: rechecked.value, provider: "cache", fallbackReason: null };
    }
  }

  const providers = getProviderOrder(env);
  if (providers.length === 0) {
    return {
      output: params.fallback(),
      provider: "template",
      fallbackReason: "No LLM API key configured",
    };
  }

  const limit = getDailyLimit(env);
  if (params.options?.countCallsToday) {
    const usedToday = await params.options.countCallsToday();
    if (usedToday >= limit) {
      return {
        output: params.fallback(),
        provider: "template",
        fallbackReason: `Daily LLM call limit reached (${usedToday}/${limit})`,
      };
    }
  }

  let lastError = "LLM validation failed";

  for (const provider of providers) {
    const apiKey =
      provider === "sarvam"
        ? (env.SARVAM_API_KEY?.trim() ?? "")
        : (env.OPENAI_API_KEY?.trim() ?? "");
    const model =
      provider === "sarvam"
        ? env.SARVAM_MODEL || "sarvam-105b"
        : env.OPENAI_MODEL || "gpt-4o-mini";

    // Spec: retry once on invalid output / error, including the exact validation error on retry.
    const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
      { role: "system", content: params.systemPrompt },
      { role: "user", content: params.userPrompt },
    ];

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      let rawText: string | null = null;
      let finishReason: string | null = null;
      let completionTokens: number | null = null;

      try {
        const res = await callJsonChatCompletion({
          provider,
          apiKey,
          model,
          messages,
          fetchImpl,
          timeoutMs,
        });
        rawText = res.rawText;
        finishReason = res.finishReason;
        completionTokens = res.outputTokens;

        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(rawText);
        } catch (parseErr) {
          const jsonErr = `Invalid JSON (finish_reason=${finishReason}): ${
            parseErr instanceof Error ? parseErr.message : String(parseErr)
          }`;
          await params.options?.recordCall?.({
            purpose: params.purpose,
            provider,
            inputTokens: res.inputTokens,
            outputTokens: res.outputTokens,
            ok: false,
          });
          lastError = `${provider} attempt ${attempt}: ${jsonErr}`;
          logFailure({
            purpose: params.purpose,
            provider,
            attempt,
            error: jsonErr,
            rawOutput: rawText,
            finishReason,
            completionTokens,
          });
          if (attempt === 1) {
            messages.push({
              role: "user",
              content: `Your previous response failed validation: ${jsonErr}. Return valid JSON only matching the required schema.`,
            });
          }
          continue;
        }

        const checked = params.validate(parsedJson);
        await params.options?.recordCall?.({
          purpose: params.purpose,
          provider,
          inputTokens: res.inputTokens,
          outputTokens: res.outputTokens,
          ok: checked.ok,
        });

        if (checked.ok) {
          setBoundedCache(cache, key, JSON.stringify(checked.value));
          return {
            output: checked.value,
            provider,
            fallbackReason: null,
          };
        }

        lastError = `${provider} attempt ${attempt}: ${checked.error}`;
        logFailure({
          purpose: params.purpose,
          provider,
          attempt,
          error: checked.error,
          rawOutput: rawText,
          finishReason,
          completionTokens,
        });

        if (attempt === 1) {
          messages.push({ role: "assistant", content: rawText });
          messages.push({
            role: "user",
            content: `Your previous JSON failed validation: ${checked.error}. Use the exact literal tokens {amount}, {due_date}, and {pay_link} instead of any real rupee amount, calendar date, or URL. Fix this error and return valid JSON only.`,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        lastError = `${provider} attempt ${attempt}: ${msg}`;
        await params.options?.recordCall?.({
          purpose: params.purpose,
          provider,
          inputTokens: 0,
          outputTokens: 0,
          ok: false,
        });
        logFailure({
          purpose: params.purpose,
          provider,
          attempt,
          error: msg,
          rawOutput: rawText,
          finishReason,
          completionTokens,
        });
        if (attempt === 1) {
          messages.push({
            role: "user",
            content: `Previous attempt failed (${msg}). Please return valid JSON only matching the schema.`,
          });
        }
      }
    }
  }

  return {
    output: params.fallback(),
    provider: "template",
    fallbackReason: lastError,
  };
}

/**
 * Renders sanitized context as plain labeled text (NOT raw JSON) so models in
 * json_object mode never echo back the input JSON object instead of answering.
 */
function formatDecisionUserPrompt(context: SanitizedDecisionContext): string {
  const historyLines =
    context.recent_messages.length === 0
      ? ["(none)"]
      : context.recent_messages.map(
          (m) => `- [${m.direction} ${m.status} ${m.created_at}] ${m.body}`
        );

  return [
    "Choose the next action and draft the reminder message (or leave message_template empty for WAIT/ESCALATE).",
    `Client Name (use verbatim in greeting): ${context.client_name}`,
    `Language: ${context.language}`,
    `Invoice Status: ${context.invoice_status}`,
    `Invoice Amount (INR): ${context.amount_rupees} (do NOT write this number in message_template; use {amount})`,
    `Outstanding Amount (INR): ${context.outstanding_rupees} (do NOT write this number in message_template; use {amount})`,
    `Due Date (already passed): ${context.due_date} (do NOT write this date in message_template; use {due_date})`,
    `Days Overdue: ${context.days_overdue}`,
    `Broken Promises: ${context.broken_promises}`,
    `Past Invoices: ${context.past_invoices} (Late: ${context.past_late})`,
    `Allowed Actions (MUST pick one of these): ${context.allowed_actions.join(", ")}`,
    "Recent Messages (last 6):",
    ...historyLines,
    'Return ONLY a JSON object starting with {"action": ..., "reason": ..., "message_template": ...}.',
  ].join("\n");
}

export async function generateAgentDecision(
  context: SanitizedDecisionContext,
  options?: LlmAdapterOptions
): Promise<AdapterResult<AgentDecisionOutput>> {
  const systemPrompt = buildDecisionSystemPrompt(context.language);
  const userPrompt = formatDecisionUserPrompt(context);

  return runWithProviderFallback<AgentDecisionOutput>({
    purpose: "agent_decision",
    cachePayload: { systemPrompt, context },
    systemPrompt,
    userPrompt,
    validate: (raw) => {
      const parsed = agentDecisionOutputSchema.safeParse(raw);
      if (!parsed.success) {
        return {
          ok: false,
          error: parsed.error.issues.map((i) => i.message).join("; "),
        };
      }
      if (!context.allowed_actions.includes(parsed.data.action)) {
        return {
          ok: false,
          error: `Action ${parsed.data.action} is not in allowed_actions (${context.allowed_actions.join(", ")})`,
        };
      }
      const safety = validateTemplateSafety(
        parsed.data.action,
        parsed.data.message_template
      );
      if (!safety.ok) {
        return { ok: false, error: safety.error };
      }
      return { ok: true, value: parsed.data };
    },
    fallback: () => buildFallbackDecision(context),
    options,
  });
}

export async function parseClientReply(
  replyText: string,
  simulatedDate: string,
  options?: LlmAdapterOptions
): Promise<AdapterResult<ReplyParseOutput>> {
  const systemPrompt = buildReplySystemPrompt(simulatedDate);
  const userPrompt = buildReplyUserMessage(replyText);

  return runWithProviderFallback<ReplyParseOutput>({
    purpose: "reply_parse",
    cachePayload: { simulatedDate, replyText: replyText.trim() },
    systemPrompt,
    userPrompt,
    validate: (raw) => {
      const parsed = replyParseOutputSchema.safeParse(raw);
      if (!parsed.success) {
        return {
          ok: false,
          error: parsed.error.issues.map((i) => i.message).join("; "),
        };
      }
      return { ok: true, value: parsed.data };
    },
    fallback: () => buildFallbackReplyParse(replyText, simulatedDate),
    options,
  });
}

/**
 * Runs async tasks with a strict maximum concurrency cap (used to keep Run agent <= 3 parallel LLM calls).
 */
export async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const safeLimit = Math.max(1, Math.floor(limit));
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function consume() {
    while (nextIndex < items.length) {
      const idx = nextIndex;
      nextIndex += 1;
      results[idx] = await worker(items[idx]);
    }
  }

  const workers = Array.from(
    { length: Math.min(safeLimit, items.length) },
    () => consume()
  );
  await Promise.all(workers);
  return results;
}
