// Ported from Streamflix VideoappExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { webUrl } from "../../../lib/sources.ts";

// The page only wraps a third-party embed (vimeos.net today), which the host routes on.
export default {
  async extract(src) {
    const page = await get(src.url, { headers: { Referer: src.headers?.Referer ?? `${new URL(src.url).origin}/` } });
    const url = webUrl(flow.html.select(page.text, "#frame", { attr: "src" })[0]);
    if (!url) throw flow.error.notFound();
    return [{ url, label: src.label, headers: { Referer: `${new URL(page.url).origin}/` }, audioLangs: ["es-419"] }];
  },
} satisfies Extractor;
