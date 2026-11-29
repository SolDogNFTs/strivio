// Ported from Streamflix MixDropExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { originHeaders, withUnpacked } from "../../../lib/page.ts";
import { toStream } from "../../../lib/streams.ts";

export default {
  async extract(src) {
    // Retired domains: mixdrop.vip/.si now serve from mxdrop.click, .club from .ag.
    const url = src.url
      .replace(/mixdrop\.(vip|si)\//, "mxdrop.click/")
      .replace(".club/", ".ag/")
      .replace(/\/(f|emb)\//, "/e/")
      .replace(/^(https?:\/\/[^/]+\/e\/[^/?#]+).*$/, "$1");
    const page = await get(url, { headers: { Referer: src.headers?.Referer ?? `${new URL(url).origin}/` } });
    const wurl = /wurl\s*=\s*"([^"]+)"/.exec(withUnpacked(page.text))?.[1];
    if (!wurl) throw flow.error.notFound();
    const media = wurl.startsWith("//") ? `https:${wurl}` : wurl.startsWith("http") ? wurl : `https://${wurl}`;
    return [toStream(media, { label: src.label, headers: originHeaders(page.url) })];
  },
} satisfies Extractor;
