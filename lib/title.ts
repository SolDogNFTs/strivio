// Ported from Streamflix TmdbUtils.kt scoreCandidate and the de/es TmdbProvider matchers (Apache-2.0); see NOTICE.
import type { Media } from "@flow-ext/types";

export type Candidate = { titles: string[]; year?: number; kind?: Media["kind"] };

const MIN_SCORE = 60;

// Two folds of umlauts (ä→ae as in de, ä→a as in TmdbUtils); the better one wins.
const normalize = (s: string, umlautsAsE: boolean) =>
  (umlautsAsE ? s.replace(/[äöü]/gi, (c) => `${c}e`) : s)
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/\p{Mn}+/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function forms(title: string): string[] {
  const noYear = title.trim().replace(/\s*[([](19|20)\d{2}[)\]]\s*$/, "");
  const noTag = noYear.replace(/\s*[-–:]\s*(sub|dub|ita|ger|de|eng|en)\s*$/i, "");
  return [...new Set([title, noYear, noTag].flatMap((t) => [normalize(t, true), normalize(t, false)]).filter(Boolean))];
}

const words = (s: string) => new Set(s.split(" "));

function pairScore(a: string, b: string): number {
  if (a === b) return 120;
  if (a.replace(/ /g, "") === b.replace(/ /g, "")) return 110;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  const at = ` ${long} `.indexOf(` ${short} `);
  if (at >= 0) {
    // A lone short word ("It" in "It Chapter Two") is weak evidence; the year has to carry it.
    const strong = long.length - short.length <= 5 || short.split(" ").filter((w) => w.length > 2).length >= 2;
    return strong ? (at === 0 ? 85 : 70) : 50;
  }
  const [wa, wb] = [words(a), words(b)];
  const shared = [...wa].filter((w) => wb.has(w)).length;
  return shared / Math.max(wa.size, wb.size) >= 0.8 ? 55 : 0;
}

export function score(media: Media, c: Candidate): number {
  if (c.kind && c.kind !== media.kind) return 0;
  const query = [media.title, ...(media.titles ?? []).map((t) => t.title)].flatMap(forms);
  const best = Math.max(0, ...c.titles.flatMap(forms).flatMap((a) => query.map((b) => pairScore(a, b))));
  if (!best || media.year === undefined || c.year === undefined) return best;
  const gap = Math.abs(media.year - c.year);
  // A partial title match years apart is a sequel or a namesake ("AoT" 2013 vs "AoT: The Final Season" 2020).
  if (best <= 85 && gap >= 3) return 0;
  return best + (gap === 0 ? 20 : gap === 1 ? 5 : -25);
}

// Search queries: the localized titles (for `lang`, as a BCP-47 prefix; all when omitted), then the main title.
export const searchTitles = (media: Media, lang?: string): string[] => [
  ...new Set([...(media.titles ?? []).filter((t) => !lang || t.lang.startsWith(lang)).map((t) => t.title), media.title]),
];

// Cards that read "Original (Translated title)".
export function bothTitles(label: string): string[] {
  const [, first, second] = /^(.*?)\s*(?:\((.*)\))?$/.exec(label) ?? [];
  return [first, second].filter(Boolean);
}

const YEAR = /\s*\(((?:19|20)\d{2})\)\s*$/;
// "Title (2019)" → a candidate with that title and year.
export const titleYear = (s: string): Candidate => ({ titles: [s.replace(YEAR, "")], year: Number(YEAR.exec(s)?.[1]) || undefined });

// Some site searches fail on accents or punctuation.
export const foldQuery = (q: string): string => q.normalize("NFD").replace(/\p{Mn}+/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// The first highest-scoring candidate at or above the threshold, in site order.
export function pickBest<T extends Candidate>(media: Media, items: T[]): T | undefined {
  let best: T | undefined;
  let top = MIN_SCORE - 1;
  for (const item of items) {
    const s = score(media, item);
    if (s > top) [best, top] = [item, s];
  }
  return best;
}
