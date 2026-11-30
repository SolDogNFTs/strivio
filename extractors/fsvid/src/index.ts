// Ported from Streamflix FsvidExtractor.kt, VidzyExtractor.kt and VidzySourceParser.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { unslash, withUnpacked } from "../../../lib/page.ts";
import { toStream } from "../../../lib/streams.ts";
import { toSubtitle } from "../../../lib/subs.ts";

const DIRECT = /\bsources\s*:\s*\[\s*\{[^{}]*?\bsrc\s*:\s*(["'])(.*?)\1/g;
const CIPHER = /src\s*:\s*\(function\([a-z]\)\{([\s\S]*?)\}\)\s*\(\s*["']([A-Za-z0-9+/=]+)["']\s*\)/i;

// The page's browser-fingerprint probe; the key server scores it, these desktop Chrome values pass.
const PROBE = "v=p1&cw=146.25&cw2=151.73&wg=1&ca=5f1c2a9e83d04b67&cl=7714&dpr=1&sw=1920&hw=8&ft=TOP&rf=";

// http(s) with a host and no userinfo.
const isWebUrl = (s: string) => /^https?:\/\/[^/?#@\s]+(?:[/?#]|$)/i.test(s);

// base64 → reverse → XOR each byte with (base + i·step + Σhost + bc), bc from the page's CSS calc(1in + Npx) × width%.
function decipher(text: string, fn: string, payload: string, host: string): string {
  const kk = /kk\s*=\s*\(\s*(0x[0-9a-f]+|\d+)\s*\+\s*i\s*\*\s*(\d+)/i.exec(fn);
  const base = kk ? Number(kk[1]) : 0x3d;
  const step = kk ? Number(kk[2]) : 89;
  const px = Number(/calc\(1in\s*\+\s*(\d+)px\)/.exec(text)?.[1] ?? 136);
  const pct = Number(/width:(\d+)%/.exec(fn)?.[1] ?? 50) / 100;
  const sum = [...host].reduce((h, c) => (h + c.charCodeAt(0)) & 0xff, 0);
  const bytes = [...flow.base64.decode(payload, { outputEncoding: "latin1" })].reverse();
  return bytes.map((c, i) => String.fromCharCode(c.charCodeAt(0) ^ ((base + i * step + sum + Math.floor((96 + px) * pct)) & 0xff))).join("");
}

// Segments past ~3 min answer 403 without the page's `gk` key; the CDN copies it from the master URL into every playlist line.
async function withKey(url: string, pageUrl: string): Promise<string> {
  // Vidzy mints it on its *.vidzy.org CDN host, FsVid on the embed page's host.
  const keyBase = /\.vidzy\.org$/.test(new URL(url).hostname) ? url : pageUrl;
  const res = await get(new URL(`/hls2/key?${PROBE}`, keyBase).href);
  const { gk } = parseJson<{ gk?: unknown }>(res.text, "fsvid key");
  return typeof gk === "string" && gk ? `${url}${url.includes("?") ? "&" : "?"}gk=${encodeURIComponent(gk)}` : url;
}

export default {
  async extract(src) {
    const u = new URL(src.url);
    const page = await get(src.url, { headers: { Referer: src.headers?.Referer ?? `${u.origin}/` } });
    const text = withUnpacked(page.text);
    const cipher = CIPHER.exec(text);
    const url =
      [...text.matchAll(DIRECT)].map((m) => unslash(m[2])).find(isWebUrl) ??
      (cipher ? decipher(text, cipher[1], cipher[2], u.hostname) : "");
    if (!isWebUrl(url)) throw flow.error.notFound();
    const tracks = /loadTracks\s*\(\s*\[([\s\S]*?)\]\s*\)\s*;/.exec(text)?.[1] ?? "";
    const subtitles = [...tracks.matchAll(/label\s*:\s*'([^']*)'\s*,\s*src\s*:[\s\S]*?'(https?:\/\/[^']+)'/g)].map(([, label, file]) => toSubtitle(file, label));
    return [toStream(await withKey(url, page.url), { label: src.label, headers: { Referer: page.url }, subtitles })];
  },
} satisfies Extractor;
