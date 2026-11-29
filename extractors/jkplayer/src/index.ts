// Ported from Streamflix JKPlayerExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { unslash } from "../../../lib/page.ts";
import { toStream } from "../../../lib/streams.ts";

const ORIGIN = "https://jkanime.net";
const ATOB_URL = /url\s*:\s*atob\(\s*['"]([^'"]+)['"]\s*\)/i;
const RAW_HLS = /(?:url\s*:\s*|loadSource\(\s*)['"](https?:\/\/[^'"]+\.m3u8[^'"]*)['"]/i;

function decoded(b64: string | undefined): string | undefined {
  if (!b64) return undefined;
  const url = flow.base64.decode(b64).trim();
  return url.startsWith("http") ? url : undefined;
}

export default {
  async extract(src) {
    const page = await get(src.url, { headers: { Referer: `${ORIGIN}/` } });
    const text = unslash(page.text);
    const url = decoded(ATOB_URL.exec(text)?.[1]) ?? RAW_HLS.exec(text)?.[1];
    if (!url) throw flow.error.notFound();
    return [toStream(url, { label: src.label, headers: { Origin: ORIGIN, Referer: `${ORIGIN}/` } })];
  },
} satisfies Extractor;
