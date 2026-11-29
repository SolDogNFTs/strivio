// Ported from Streamflix GuardaFlixProvider.kt (Apache-2.0); see NOTICE.
import type { Provider, Source } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { fulfilled } from "../../../lib/media.ts";
import { hostLabel, webUrl } from "../../../lib/sources.ts";
import { pickBest, searchTitles } from "../../../lib/title.ts";

export default {
  async resolve(media) {
    if (media.kind !== "movie") throw flow.error.notFound();
    const base = flow.config("base_url")!;
    let url: string | undefined;
    for (const q of searchTitles(media, "it")) {
      const page = await get(`${base}/?s=${encodeURIComponent(q)}`);
      const items = flow.html.selectAll(page.text, "article.post.movies").flatMap((a) => {
        const href = flow.html.select(a.html, "a.lnk-blk", { attr: "href" })[0];
        const title = flow.html.select(a.html, "h2.entry-title")[0]?.trim();
        const year = Number(flow.html.select(a.html, "span.year")[0]) || undefined;
        return href && title ? [{ titles: [title], year, href }] : [];
      });
      url = pickBest(media, items)?.href;
      if (url) break;
    }
    if (!url) throw flow.error.notFound();
    const page = await get(url);
    // Each option is a site-local iframe whose page holds the real embed.
    const frames = flow.html.selectAll(page.text, "#aa-options div[id^=options-] iframe").map((f) => f.attrs["data-src"] ?? f.attrs.src).filter(Boolean);
    const referer = url;
    const inner = await fulfilled(
      frames.map(async (f, i) => {
        const res = await get(new URL(f, base).href, { headers: { Referer: referer } });
        return { i, src: webUrl(flow.html.select(res.text, ".Video iframe[src]", { attr: "src" })[0]?.trim()) };
      }),
    );
    return inner.flatMap(({ i, src }): Source[] =>
      src ? [{ url: src, label: `Opzione ${i + 1} - ${hostLabel(src)}`, headers: { Referer: `${base}/` }, audioLangs: ["it"] }] : [],
    );
  },
} satisfies Provider;
