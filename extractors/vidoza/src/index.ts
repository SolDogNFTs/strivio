// Ported from Streamflix VidozaExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { toStream } from "../../../lib/streams.ts";

export default {
  async extract(src) {
    const page = await get(src.url);
    const media = flow.html.select(page.text, "source", { attr: "src" })[0];
    if (!media) throw flow.error.notFound();
    return [toStream(new URL(media, page.url).href, { label: src.label, kind: "mp4" })];
  },
} satisfies Extractor;
