import type { Language } from "./types";

const MONTHS: Record<Language, string[]> = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  de: ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"],
  fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
  it: ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"],
};
const EN = MONTHS.en;

/** Local calendar date as YYYY-MM-DD (no time zone drift). */
export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function fromISODate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

export function addDays(iso: string, days: number): string {
  const d = fromISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function addMonths(iso: string, months: number): string {
  const d = fromISODate(iso);
  d.setMonth(d.getMonth() + months);
  return toISODate(d);
}

export function daysBetween(fromIso: string, toIso: string): number {
  const ms = fromISODate(toIso).getTime() - fromISODate(fromIso).getTime();
  return Math.round(ms / 86_400_000);
}

/** Date as written inside a document: "23 December 2026", "23. Dezember 2026", "23 décembre 2026", "23 dicembre 2026". */
export function formatLong(iso: string, lang: Language = "en"): string {
  const d = fromISODate(iso);
  return `${d.getDate()}${lang === "de" ? "." : ""} ${MONTHS[lang][d.getMonth()]} ${d.getFullYear()}`;
}

/** "23.12.2026": numeric format used in statements and registers. */
export function formatNumeric(iso: string): string {
  const d = fromISODate(iso);
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
}

/** "23 Dec 2026": compact format for the interface. */
export function formatShort(iso: string): string {
  const d = fromISODate(iso);
  return `${d.getDate()} ${EN[d.getMonth()]!.slice(0, 3)} ${d.getFullYear()}`;
}

/** Parses a written date in any of the four languages, or dd.mm.yyyy. Returns null otherwise. */
export function parseLong(text: string): string | null {
  const t = text.trim();
  const numeric = t.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (numeric) return toISODate(new Date(Number(numeric[3]), Number(numeric[2]) - 1, Number(numeric[1])));
  const m = t.match(/^(\d{1,2})\.? ([\p{L}]+) (\d{4})$/u);
  if (!m) return null;
  const name = m[2]!.toLowerCase();
  for (const months of Object.values(MONTHS)) {
    const month = months.findIndex((n) => n.toLowerCase() === name);
    if (month >= 0) return toISODate(new Date(Number(m[3]), month, Number(m[1])));
  }
  return null;
}

export function todayISO(): string {
  return toISODate(new Date());
}
