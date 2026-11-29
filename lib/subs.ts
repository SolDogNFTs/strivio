import type { Subtitle } from "@flow-ext/types";

const LANGS: Record<string, string> = {
  english: "en", italian: "it", italiano: "it", spanish: "es", "español": "es", espanol: "es", castellano: "es",
  latino: "es-419", french: "fr", "français": "fr", francais: "fr", german: "de", deutsch: "de", portuguese: "pt",
  "português": "pt", polish: "pl", polski: "pl", turkish: "tr", "türkçe": "tr", arabic: "ar", russian: "ru",
  japanese: "ja", korean: "ko", chinese: "zh", dutch: "nl", romanian: "ro", greek: "el", hindi: "hi",
};

export function toSubtitle(url: string, label?: string, isDefault?: boolean): Subtitle {
  const ext = url.split(/[?#]/)[0].split(".").pop()?.toLowerCase();
  const sub: Subtitle = { url, format: ext === "srt" ? "srt" : ext === "ass" || ext === "ssa" ? "ass" : "vtt" };
  if (isDefault) sub.default = true;
  if (!label) return sub;
  sub.label = label;
  const words = label.toLowerCase().split(/[^\p{L}]+/u);
  const lang = (words.includes("latino") ? "es-419" : words.map((w) => LANGS[w]).find(Boolean)) ?? (/^[a-z]{2,3}$/.test(words[0] ?? "") ? words[0] : undefined);
  if (lang) sub.lang = lang;
  if (/\bforced\b|\bforzat[oi]\b/i.test(label)) sub.forced = true;
  return sub;
}
