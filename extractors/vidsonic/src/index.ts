// Ported from Streamflix VidsonicExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { originHeaders } from "../../../lib/page.ts";
import { toStream } from "../../../lib/streams.ts";

export default {
  async extract(src) {
    const page = await get(src.url);
    // The URL is hex in `|`-separated chunks, reversed.
    const hex = /const\s+\w+\s*=\s*'([a-fA-F0-9|]{50,})';/.exec(page.text)?.[1];
    if (!hex) throw flow.error.notFound();
    const url = [...hex.replace(/\|/g, "").replace(/../g, (h) => String.fromCharCode(parseInt(h, 16)))].reverse().join("");
    if (!url.startsWith("https://")) throw flow.error.parse("vidsonic url");
    return [toStream(url, { label: src.label, headers: originHeaders(page.url) })];
  },
} satisfies Extractor;
