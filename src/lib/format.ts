export const APP_TIMEZONE = "Asia/Kolkata";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

const inrWholeFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export function formatPaise(paise: number): string {
  const rupees = paise / 100;
  return Number.isInteger(rupees)
    ? inrWholeFormatter.format(rupees)
    : inrFormatter.format(rupees);
}

/**
 * Formats an ISO timestamp strictly in Asia/Kolkata.
 * Always pass an explicit timestamp (e.g. settings.sim_now), never call Date.now().
 */
export function formatIstDateTime(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: APP_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

export function formatIstDate(dateOrIso: string): string {
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(dateOrIso)
    ? `${dateOrIso}T00:00:00+05:30`
    : dateOrIso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: APP_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(normalized));
}

export const LANGUAGE_LABELS = {
  en: "English",
  hi: "Hindi",
  mr: "Marathi",
  hinglish: "Hinglish",
} as const;

export function buildPayLink(payToken: string, baseUrlOverride?: string): string {
  const rawBase =
    baseUrlOverride ??
    process.env.APP_BASE_URL?.trim() ??
    "http://localhost:3000";
  const base = rawBase.replace(/\/+$/, "");
  return `${base}/pay/${payToken}`;
}
