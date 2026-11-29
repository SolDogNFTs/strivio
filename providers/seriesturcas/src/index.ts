// Ported from Streamflix SeriesTurcasProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { bothTitles, foldQuery, pickBest, searchTitles } from "../../../lib/title.ts";

// The site search misses accented or punctuated queries ("Kuruluş: Osman").
async function find(base: string, media: Media) {
  for (const q of [...new Set(searchTitles(media).map(foldQuery))]) {
    const page = await get(`${base}/?s=${encodeURIComponent(q)}`);
    const items = flow.html.selectAll(page.text, ".filmlist > .item").flatMap((el) => {
      const a = flow.html.selectAll(el.html, "h3 a.title")[0]?.attrs;
      if (!a?.href || !a.title) return [];
      return [{ titles: bothTitles(a.title), href: a.href, sub: el.html.includes('class="subtyp"') }];
    });
    // Dubbed ("Audio") versions are re-cut and don't follow TMDB numbering, so subtitled ones win ties.
    const hit = pickBest(media, items.sort((a, b) => Number(b.sub) - Number(a.sub)));
    if (hit) return hit;
  }
}

// Episodes are numbered across the show; a "Temporada N" tag marks each season's first one.
function episodeUrl(html: string, season: number, episode: number): string | undefined {
  let current = 1;
  let n = 0;
  for (const a of flow.html.selectAll(html, "#episodes a.episod[href]")) {
    const tag = Number(/Temporada\s+(\d+)/i.exec(a.text)?.[1]);
    if (tag && tag !== current) [current, n] = [tag, 0];
    n++;
    if (current === season && n === episode) return a.attrs.href;
  }
}

export default {
  async resolve(media) {
    if (media.kind === "movie") throw flow.error.notFound();
    const base = flow.config("base_url")!;
    const show = await find(base, media);
    const url = show && episodeUrl((await get(show.href)).text, media.season ?? 1, media.episode ?? 1);
    if (!show || !url) throw flow.error.notFound();
    const page = await get(url);
    const hints = show.sub ? { subLangs: ["es"] } : { audioLangs: ["es"] };
    return flow.html.select(page.text, ".dltabsi .dl-contenti a[href]", { attr: "href" }).flatMap((href): Source[] => {
      if (!href.startsWith("http")) return [];
      const u = new URL(href);
      // esprinahy (XFileSharing) download pages /d/<id>.html play at /e/<id>.
      if (u.pathname.startsWith("/d/")) u.pathname = u.pathname.replace(/^\/d\/([^/.]+).*$/, "/e/$1");
      return [{ url: u.href, label: u.hostname, headers: { Referer: `${base}/` }, ...hints }];
    });
  },
} satisfies Provider;
