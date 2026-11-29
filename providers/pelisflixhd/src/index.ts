// Ported from Streamflix PelisflixHdProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { audioHints } from "../../../lib/audio.ts";
import { get } from "../../../lib/http.ts";
import { base64Link, uniqueBy } from "../../../lib/sources.ts";
import { bothTitles, pickBest, searchTitles } from "../../../lib/title.ts";

async function find(base: string, media: Media): Promise<string | undefined> {
  for (const q of searchTitles(media)) {
    const page = await get(`${base}/busqueda/${encodeURIComponent(q)}`);
    const items = flow.html.selectAll(page.text, "a[href*='/pelicula/'], a[href*='/serie/']").flatMap((a) => {
      const label = flow.html.select(a.html, ".item-detail p")[0]?.trim();
      if (!label) return [];
      const kind: Media["kind"] = a.attrs.href.includes("/serie/") ? "episode" : "movie";
      return [{ titles: bothTitles(label), kind, href: new URL(a.attrs.href, base).href }];
    });
    const hit = pickBest(media, items);
    if (hit) return hit.href;
  }
}

async function episodeUrl(base: string, show: string, media: Media): Promise<string | undefined> {
  const page = await get(show);
  const season = flow.html.select(page.text, "a[href*='/temporada/']", { attr: "href" }).find((h) => new RegExp(`-${media.season}/?$`).test(h));
  if (!season) return;
  const list = await get(new URL(season, base).href);
  const ep = flow.html.selectAll(list.text, "a[href*='/episodio/']").find((a) => {
    const code = flow.html.select(a.html, "span")[1] ?? "";
    return Number(/x(\d+)/i.exec(code)?.[1]) === media.episode;
  });
  return ep && new URL(ep.attrs.href, base).href;
}

export default {
  async resolve(media) {
    const base = flow.config("base_url")!;
    let url = await find(base, media);
    if (url && media.kind === "episode") url = await episodeUrl(base, url, media);
    if (!url) throw flow.error.notFound();
    const page = await get(url);
    const sources = flow.html.selectAll(page.text, "#player li[data-server]").flatMap((li, i): Source[] => {
      const url = base64Link(li.attrs["data-server"]);
      const label = flow.html.select(li.html, "span")[0]?.trim() || `Opción ${i + 1}`;
      return url ? [{ url, label, headers: { Referer: `${base}/` }, ...audioHints(label) }] : [];
    });
    return uniqueBy(sources, (s) => s.url);
  },
} satisfies Provider;
