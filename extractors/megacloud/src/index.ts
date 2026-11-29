// Ported from Streamflix RabbitstreamExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { decryptJson } from "../../../lib/decrypt.ts";
import { get, XHR } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { toStream } from "../../../lib/streams.ts";
import { toSubtitle } from "../../../lib/subs.ts";

type Sources = {
  sources?: unknown;
  tracks?: Array<{ file?: string; label?: string; kind?: string }>;
};

const TOKEN = [
  /\w+\s*=\s*\{[^}]*?\w+:\s*"([^"]+)",\s*\w+:\s*"([^"]+)"(?:,\s*\w+:\s*"([^"]+)")?/,
  /"([A-Za-z0-9+/=]{10,})",\s*"([A-Za-z0-9+/=]{10,})"(?:,\s*"([A-Za-z0-9+/=]{10,})")?/,
];

// The `_k` token is split over two or three page strings; else it's the longest base64-looking run.
function token(html: string): string | undefined {
  const m = TOKEN.map((r) => r.exec(html)).find(Boolean);
  if (m) return m.slice(1).join("");
  return html.match(/[A-Za-z0-9+/=]{30,}/g)?.reduce((a, b) => (b.length > a.length ? b : a));
}

// The player JS's switch has `case 0x…: x=a, y=b;` whose variables hold (start, length) pairs of the key hidden in the ciphertext.
function keyPairs(js: string): number[][] {
  const value = (name: string) => {
    const v = new RegExp(`,${name}=((?:0x)?[0-9a-fA-F]+)`).exec(js)?.[1];
    if (!v) throw flow.error.parse("megacloud key index");
    return parseInt(v, 16);
  };
  return [...js.matchAll(/case\s*0x[0-9a-f]+:(?![^;]*=partKey)\s*\w+\s*=\s*(\w+)\s*,\s*\w+\s*=\s*(\w+);/g)].map((m) => [value(m[1]), value(m[2])]);
}

function splice(cipher: string, pairs: number[][]): { pass: string; data: string } {
  const chars = [...cipher];
  let pass = "";
  let offset = 0;
  for (const [start, len] of pairs) {
    if (start + offset + len > chars.length) throw flow.error.parse("megacloud key index");
    for (let i = start + offset; i < start + offset + len; i++) {
      pass += chars[i];
      chars[i] = "";
    }
    offset += len;
  }
  return { pass, data: chars.join("") };
}

export default {
  async extract(src) {
    const u = new URL(src.url);
    const dirs = u.pathname.split("/").filter(Boolean);
    const id = dirs.pop() ?? "";
    const html = (await get(src.url, { headers: { Referer: `${u.origin}/` } })).text;
    const q = new URLSearchParams({ id });
    const k = token(html);
    if (k) q.set("_k", k);
    const api = `${u.origin}/${dirs.join("/")}/getSources?${q}`;
    const res = parseJson<Sources>((await get(api, { headers: { ...XHR, Referer: src.url } })).text, "megacloud sources");
    let list = res.sources;
    if (typeof list === "string") {
      const js = (await get(`${u.origin}/js/player/a/prod/e1-player.min.js`, { headers: { Referer: src.url } })).text;
      const { pass, data } = splice(list, keyPairs(js));
      list = decryptJson(() => flow.crypto.aesDecrypt({ mode: "cbc", key: "", data, kdf: { evpMd5: { pass } } }), "megacloud key rejected");
    }
    const file = (Array.isArray(list) ? list : []).map((s: { file?: unknown } | null) => s?.file).find((f): f is string => typeof f === "string" && f !== "");
    if (!file) throw flow.error.notFound();
    const subtitles = (Array.isArray(res.tracks) ? res.tracks : []).flatMap((t) => (t?.kind === "captions" && t.file ? [toSubtitle(t.file, t.label)] : []));
    return [toStream(file, { label: src.label, headers: { Referer: `${u.origin}/` }, subtitles })];
  },
} satisfies Extractor;
