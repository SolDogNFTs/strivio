// Ported from Streamflix UpZurExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { toStream } from "../../../lib/streams.ts";

export default {
  async extract(src) {
    const page = await get(src.url);
    // The player tag is split into escaped string chunks stored in reverse order.
    const chunks = /var uHo4sc = \[(.*?)\]/.exec(page.text)?.[1];
    if (!chunks) throw flow.error.notFound();
    const html = chunks
      .split(",")
      .map((s) => s.trim().replace(/^["']|["']$/g, ""))
      .reverse()
      .join("")
      .replace(/\\x([0-9a-f]{2})|\\u([0-9a-f]{4})/gi, (_, x, u) => String.fromCharCode(parseInt(x ?? u, 16)));
    const url = /src\s*=\s*["']([^"']+)["']/.exec(html)?.[1];
    if (!url?.startsWith("http")) throw flow.error.notFound();
    return [toStream(url, { label: src.label })];
  },
} satisfies Extractor;
