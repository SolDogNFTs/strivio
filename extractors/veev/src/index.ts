// Ported from Streamflix VeevExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { list, num, parseJson } from "../../../lib/json.ts";
import { isHttpUrl } from "../../../lib/page.ts";
import { toStream } from "../../../lib/streams.ts";

type Api = { file?: { file_status?: string; file_mime_type?: string; dv?: Array<{ s?: string }>; versions?: Array<{ vid_height?: unknown }> } };

const ITEM = /[.\s'](?:fc|_vvto\[[^\]]*)['\]]*\s*[:=]\s*['"]([^'"]+)/g;
const digit = (c?: string) => (c && c >= "0" && c <= "9" ? Number(c) : 0);

// LZW decode: code units ≥ 256 point to earlier dictionary entries.
function lzw(s: string): string {
  const dict = new Map<number, string>();
  let prev = s[0];
  let out = prev;
  for (let i = 1; i < s.length; i++) {
    const code = s.charCodeAt(i);
    const cur = code < 256 ? s[i] : (dict.get(code) ?? prev + prev[0]);
    out += cur;
    dict.set(256 + dict.size, prev + cur[0]);
    prev = cur;
  }
  return out;
}

// `ch` starts with a count n, then n op digits (applied last-first): 1 = reverse, each op then hex → utf8.
function decodeUrl(hex: string, ch: string): string {
  const ops = [...ch.slice(1, 1 + digit(ch[0]))].map(digit).reverse();
  return ops.reduce((s, op) => {
    const h = op === 1 ? [...s].reverse().join("") : s;
    return flow.base64.decode(flow.base64.encode(h, { inputEncoding: "hex" })).split("dXRmOA==").join("");
  }, hex);
}

export default {
  async extract(src) {
    const m = /^\/[ed]\/([0-9a-zA-Z]+)/.exec(new URL(src.url).pathname);
    if (!m) throw flow.error.notFound();
    const origin = new URL(src.url).origin;
    const referer = src.headers?.Referer ?? src.url;
    const embed = `${origin}/e/${m[1]}`;
    const page = await get(embed, { headers: { Referer: referer, Origin: embed } });
    const code = /\/[ed]\/([0-9a-zA-Z]+)/.exec(new URL(page.url).pathname)?.[1] ?? m[1];
    const ch = [...page.text.matchAll(ITEM)].map(([, f]) => [f, lzw(f)]).reverse().find(([f, d]) => f !== d)?.[1];
    if (!ch) throw flow.error.notFound();
    const query = new URLSearchParams({ op: "player_api", cmd: "gi", file_code: code, r: referer, ch, ie: "1" });
    const res = await get(`${origin}/dl?${query}`, { headers: { Referer: referer, Origin: origin } });
    const api = parseJson<Api>(res.text, "veev player_api");
    const dv = list(api.file?.dv).flatMap((d) => (typeof d?.s === "string" && d.s ? [d.s] : []));
    if (api.file?.file_status !== "OK" || !dv.length) throw flow.error.notFound();
    const mime = api.file.file_mime_type ?? "";
    const kind = mime ? (/mpegurl/i.test(mime) ? "hls" : "mp4") : undefined;
    // One `dv` entry per encoded version; `versions` lists their heights in the same order.
    const versions = list(api.file.versions);
    const headers = { Referer: referer, Origin: new URL(referer).origin };
    return dv.map((s, i) => {
      const url = decodeUrl(lzw(s), ch);
      if (!isHttpUrl(url)) throw flow.error.parse("veev url");
      return toStream(url, { label: src.label, kind, headers, height: versions.length === dv.length ? num(versions[i]?.vid_height) : undefined });
    });
  },
} satisfies Extractor;
