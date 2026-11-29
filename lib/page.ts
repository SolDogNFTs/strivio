// Player-page helpers shared by the extractors.
import type { Subtitle } from "@flow-ext/types";
import { toSubtitle } from "./subs.ts";

// Referer + Origin of the page's origin, as most CDNs check.
export const originHeaders = (url: string): Record<string, string> => {
  const origin = new URL(url).origin;
  return { Referer: `${origin}/`, Origin: origin };
};

// The page plus its unpacked P.A.C.K.E.R. scripts.
export const withUnpacked = (text: string): string => `${text}\n${flow.unpack(text)}`;

// JS-escaped slashes ("https:\/\/…") back to plain ones.
export const unslash = (s: string): string => s.replace(/\\\//g, "/");

export const rot = (s: string, n: number): string =>
  s.replace(/[a-z]/gi, (c) => {
    const a = c <= "Z" ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - a + n) % 26) + a);
  });

// A player's keyed media URL: file/src/source/hlsN = "<absolute or /path>.m3u8|.mp4…".
export const KEYED_MEDIA = /["']?(?:file|src|source|hls\d*)["']?\s*[:=]\s*["']((?:https?:\/\/|\/)[^"']+\.(?:m3u8|mp4)(?:\?[^"']*)?)["']/i;

export const isHttpUrl = (s: unknown): s is string => typeof s === "string" && /^https?:\/\//i.test(s);

// [url, label] tracks; the first label containing `def` is the default one.
export function withDefault(tracks: Array<[string, string | undefined]>, def?: string): Subtitle[] {
  const first = def ? tracks.findIndex(([, label]) => label?.includes(def)) : -1;
  return tracks.map(([url, label], i) => toSubtitle(url, label, i === first));
}
