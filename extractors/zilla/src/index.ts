// Ported from Streamflix ZillaExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { toStream } from "../../../lib/streams.ts";

// No fetch: the /play/ page sits behind a Cloudflare block, but /m3u8/<id> serves the playlist directly.
export default {
  async extract(src) {
    const u = new URL(src.url);
    const id = u.pathname.split("/").filter(Boolean).pop();
    if (!id || !/^[a-f0-9]{16,}$/i.test(id)) throw flow.error.notFound();
    return [toStream(`${u.origin}/m3u8/${id}`, { label: src.label, kind: "hls", headers: { Referer: src.url, Origin: u.origin } })];
  },
} satisfies Extractor;
