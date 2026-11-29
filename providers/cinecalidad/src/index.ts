// Ported from Streamflix CineCalidadProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { pickBest, searchTitles } from "../../../lib/title.ts";

async function find(base: string, media: Media): Promise<string | undefined> {
  const queries = searchTitles(media, "es");
  for (const q of queries) {
    const page = await get(`${base}/?s=${encodeURIComponent(q)}`);
    const items = flow.html.selectAll(page.text, "article.item[id^=post-]").flatMap((el) => {
      const href = flow.html.select(el.html, "a[href*='/ver-']", { attr: "href" })[0];
      const title = flow.html.select(el.html, "div.poster img", { attr: "alt" })[0];
      if (!href || !title) return [];
      const year = Number(/<p>((?:19|20)\d{2})<\/p>/.exec(el.html)?.[1]) || undefined;
      const kind: Media["kind"] = href.includes("/ver-serie/") ? "episode" : "movie";
      return [{ titles: [title], year, kind, href }];
    });
    const hit = pickBest(media, items);
    if (hit) return hit.href;
  }
}

export default {
  async resolve(media) {
    const base = flow.config("base_url")!;
    let url = await find(base, media);
    if (url && media.kind === "episode") {
      const show = await get(url);
      const mark = flow.html.selectAll(show.text, "li.mark-1").find((li) => flow.html.select(li.html, ".numerando")[0]?.trim() === `S${media.season}-E${media.episode}`);
      url = mark && flow.html.select(mark.html, ".episodiotitle a", { attr: "href" })[0];
    }
    if (!url) throw flow.error.notFound();
    const page = await get(url);
    return flow.html.selectAll(page.text, "#playeroptionsul li[data-option]").flatMap((li): Source[] => {
      const href = li.attrs["data-option"];
      if (!href?.startsWith("http") || /trailer/i.test(li.text) || /youtube\.com/.test(href) || (li.attrs.class ?? "").includes("trailer")) return [];
      return [{ url: href, label: li.text.trim() || new URL(href).hostname, headers: { Referer: `${base}/` }, audioLangs: ["es-419"] }];
    });
  },
} satisfies Provider;
