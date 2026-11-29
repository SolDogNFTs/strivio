// Ported from Streamflix PDrainExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { toStream } from "../../../lib/streams.ts";

// No fetch: /u/<id> is a share page and /api/file/<id> serves the file itself.
export default {
  async extract(src) {
    const u = new URL(src.url);
    const id = /^\/u\/([\w-]+)/.exec(u.pathname)?.[1];
    if (!id) throw flow.error.notFound();
    return [toStream(`${u.origin}/api/file/${id}`, { label: src.label, kind: "mp4", headers: { Referer: src.url, Origin: u.origin } })];
  },
} satisfies Extractor;
