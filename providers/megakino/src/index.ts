// Ported from Streamflix MEGAKinoProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { dleSearch } from "../../../lib/dle.ts";
import { get } from "../../../lib/http.ts";
import { pickBest, searchTitles } from "../../../lib/title.ts";

// Each season is its own entry: "Game of Thrones - Staffel 1" or "… - 1 Staffel".
const SEASON = /\s*-\s*(?:Staffel\s*(\d+)|(\d+)\s*Staffel)\s*$/i;

async function find(base: string, media: Media): Promise<string | undefined> {
  const queries = searchTitles(media, "de");
  for (const q of queries) {
    const items = flow.html.selectAll(await dleSearch(base, q), "#dle-content a.poster.grid-item").flatMap((a) => {
      const title = flow.html.select(a.html, "h3.poster__title")[0]?.trim();
      if (!title || !a.attrs.href) return [];
      const kind: Media["kind"] = a.attrs.href.includes("/serials/") ? "episode" : "movie";
      const season = SEASON.exec(title);
      if (kind === "episode" && Number(season?.[1] ?? season?.[2]) !== media.season) return [];
      // A season entry carries that season's year, not the show's.
      const year = kind === "movie" ? Number(/\b(?:19|20)\d{2}\b/.exec(flow.html.select(a.html, ".poster__subtitle li")[0] ?? "")?.[0]) || undefined : undefined;
      return [{ titles: [title.replace(SEASON, "")], year, kind, href: a.attrs.href }];
    });
    const hit = pickBest(media, items);
    if (hit) return new URL(hit.href, base).href;
  }
}

function servers(html: string, media: Media): Array<{ url?: string; label: string }> {
  if (media.kind === "movie") {
    const names = flow.html.select(html, ".tabs-block__select span").map((s) => s.trim());
    return flow.html.selectAll(html, ".tabs-block__content iframe").map((f, i) => ({ url: f.attrs["data-src"] || f.attrs.src, label: names[i] || `Server ${i + 1}` }));
  }
  const id = flow.html.selectAll(html, "select.se-select option").find((o) => o.text.trim() === `Episode ${media.episode}`)?.attrs.value;
  return id ? flow.html.selectAll(html, `select#${id} option`).map((o) => ({ url: o.attrs.value, label: o.text.trim() })) : [];
}

export default {
  async resolve(media) {
    const base = flow.config("base_url")!;
    // Sets the yg_token cookie that the detail pages require.
    await get(`${base}/index.php?yg=token`);
    const url = await find(base, media);
    if (!url) throw flow.error.notFound();
    const page = await get(url);
    return servers(page.text, media).flatMap(({ url, label }): Source[] =>
      url?.startsWith("http") ? [{ url, label: label || new URL(url).hostname, headers: { Referer: `${base}/` }, audioLangs: ["de"] }] : [],
    );
  },
} satisfies Provider;
