// Ported from Streamflix SeriesFlixProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { audioHints } from "../../../lib/audio.ts";
import { get } from "../../../lib/http.ts";
import { base64Link, hostLabel, uniqueBy, webUrl } from "../../../lib/sources.ts";
import { pickBest, searchTitles } from "../../../lib/title.ts";

async function findSlug(base: string, media: Media): Promise<string | undefined> {
  for (const q of searchTitles(media)) {
    const page = await get(`${base}/?s=${encodeURIComponent(q)}`);
    const items = flow.html.selectAll(page.text, "article.TPost.B").flatMap((el) => {
      const slug = /\/serie\/([^/"]+)/.exec(flow.html.select(el.html, "a[href*='/serie/']", { attr: "href" })[0] ?? "")?.[1];
      const title = flow.html.select(el.html, "h2.Title")[0]?.trim();
      return slug && title ? [{ titles: [title], slug }] : [];
    });
    const hit = pickBest(media, items);
    if (hit) return hit.slug;
  }
}

export default {
  async resolve(media) {
    if (media.kind === "movie") throw flow.error.notFound();
    const base = flow.config("base_url")!;
    const slug = await findSlug(base, media);
    if (!slug) throw flow.error.notFound();
    const page = await get(`${base}/episodio/${slug}-${media.season}x${media.episode}/`);
    const sources = flow.html.selectAll(page.text, ".Button.sgty[data-url]").flatMap((el): Source[] => {
      const decoded = base64Link(el.attrs["data-url"]);
      // nupload.my/iframe/?url=<inner> wraps another host.
      const url = decoded && webUrl(new URL(decoded).searchParams.get("url") ?? decoded);
      if (!url) return [];
      const lang = /<span>([^<]+)<span>/.exec(el.html)?.[1]?.trim() ?? "";
      return [{ url, label: [hostLabel(url), lang].filter(Boolean).join(" | "), headers: { Referer: `${base}/` }, ...audioHints(lang) }];
    });
    return uniqueBy(sources, (s) => s.url);
  },
} satisfies Provider;
