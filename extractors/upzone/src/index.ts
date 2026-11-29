// Ported from Streamflix UpzoneExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { KEYED_MEDIA, originHeaders, withUnpacked } from "../../../lib/page.ts";
import { toStream } from "../../../lib/streams.ts";

const BARE = /https?:\/\/[^"'\\\s<]+\.m3u8[^"'\\\s<]*/;

export default {
  async extract(src) {
    const u = new URL(src.url);
    // Links may carry the embedding site as ?reff=host or ?reff=url.
    const reff = u.searchParams.get("reff");
    const referer = reff ? (reff.startsWith("http") ? reff : `https://${reff}/`) : `${u.origin}/`;
    const page = await get(src.url, { headers: { Referer: referer } });
    const text = withUnpacked(page.text);
    const hit = KEYED_MEDIA.exec(text)?.[1] ?? BARE.exec(text)?.[0];
    if (hit) return [toStream(new URL(hit, page.url).href, { label: src.label, headers: originHeaders(page.url) })];
    // No player here: the page hands off to another host.
    const doc = flow.html.parse(page.text);
    const next = doc.select("a.buttonprch[href]", { attr: "href" })[0] ?? doc.select("iframe[src]", { attr: "src" })[0] ?? doc.select("source[src]", { attr: "src" })[0];
    if (!next) throw flow.error.notFound();
    return [{ url: new URL(next, page.url).href, label: src.label }];
  },
} satisfies Extractor;
