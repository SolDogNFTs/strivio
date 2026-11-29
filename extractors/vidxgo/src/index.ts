// Ported from Streamflix VidxGoExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { originHeaders, unslash } from "../../../lib/page.ts";
import { toStream } from "../../../lib/streams.ts";
import { xorBase64 } from "../../../lib/xor.ts";

const SCRIPT = /var\s+k\s*=\s*['"]([^'"]+)['"][\s\S]*?atob\(['"]([^'"]+)['"]\)/g;

// Films hide the player vars in scripts: base64 XORed with `k`.
function filmVars(html: string): string {
  for (const [, k, data] of html.matchAll(SCRIPT)) {
    const text = xorBase64(data, k);
    if (/currentSrc\s*=/.test(text)) return text;
  }
  return "";
}

export default {
  async extract(src) {
    const u = new URL(src.url);
    const episode = u.pathname.startsWith("/t/");
    const page = await get(src.url, { headers: { Referer: `${u.origin}/`, ...(!episode && { "sec-fetch-dest": "iframe" }) } });
    // Episodes answer with JSON-ish {"url","expire"}; films set currentSrc/currentExpire.
    const text = episode ? page.text : filmVars(page.text);
    const url = /(?:"url"\s*:\s*"|currentSrc\s*=\s*['"])([^'"]+)['"]/.exec(text)?.[1];
    const expire = /(?:"expire"\s*:\s*|currentExpire\s*=\s*)(\d+)/.exec(text)?.[1];
    if (!url) throw flow.error.notFound();
    // The signed query rotates; on expiry the host re-resolves instead of Streamflix's refresh loop.
    const s = toStream(unslash(url), { label: src.label, headers: originHeaders(src.url) });
    if (expire) s.expiresAtMs = Number(expire);
    return [s];
  },
} satisfies Extractor;
