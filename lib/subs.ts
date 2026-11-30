import type { Subtitle } from "@flow-ext/types";
import { langCode } from "./lang.ts";

export function toSubtitle(url: string, label?: string, isDefault?: boolean): Subtitle {
  const ext = url.split(/[?#]/)[0].split(".").pop()?.toLowerCase();
  const sub: Subtitle = { url, format: ext === "srt" ? "srt" : ext === "ass" || ext === "ssa" ? "ass" : "vtt" };
  if (isDefault) sub.default = true;
  if (!label) return sub;
  sub.label = label;
  const lang = langCode(label);
  if (lang) sub.lang = lang;
  if (/\bforced\b|\bforzat[oi]\b/i.test(label)) sub.forced = true;
  return sub;
}
