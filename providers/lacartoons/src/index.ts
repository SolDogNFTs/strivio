// Ported from Streamflix LaCartoonsProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { foldQuery, pickBest, searchTitles } from "../../../lib/title.ts";

// The site search misses punctuated queries ("Coraje, el perro cobarde").
async function find(base: string, media: Media): Promise<string | undefined> {
  for (const q of [...new Set(searchTitles(media).map(foldQuery))]) {
    const page = await get(`${base}/?Titulo=${encodeURIComponent(q)}`);
    const items = flow.html.selectAll(page.text, ".conjuntos-series a[href^='/serie/']").flatMap((a) => {
      const title = flow.html.select(a.html, "p.nombre-serie")[0]?.trim();
      const year = Number(flow.html.select(a.html, ".marcador-ano")[0]) || undefined;
      return title ? [{ titles: [title], year, href: a.attrs.href }] : [];
    });
    const hit = pickBest(media, items);
    if (hit) return new URL(hit.href, base).href;
  }
}

export default {
  async resolve(media) {
    if (media.kind === "movie") throw flow.error.notFound();
    const base = flow.config("base_url")!;
    const show = await find(base, media);
    const ep = show && flow.html.selectAll((await get(show)).text, "ul.listas-de-episodion a[href]").find(
      (a) => a.attrs.href.endsWith(`?t=${media.season}`) && Number(/Capitulo\s+(\d+)/i.exec(a.text)?.[1]) === media.episode,
    );
    if (!ep) throw flow.error.notFound();
    const src = flow.html.select((await get(new URL(ep.attrs.href, base).href)).text, "iframe[src]", { attr: "src" })[0] ?? "";
    if (!src.startsWith("http")) return [];
    // The site carries Latin American dubs.
    return [{ url: src, label: new URL(src).hostname, headers: { Referer: `${base}/` }, audioLangs: ["es-419"] }];
  },
} satisfies Provider;
