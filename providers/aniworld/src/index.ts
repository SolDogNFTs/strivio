// Ported from Streamflix AniWorldProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { animeQueries } from "../../../lib/anime.ts";
import { toItem, toSections } from "../../../lib/catalog.ts";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { fulfilled } from "../../../lib/media.ts";
import { pickBest } from "../../../lib/title.ts";

type Hit = { name?: string; link?: string; productionYear?: string };

// data-lang-key: 1 German dub, 2 English subs, 3 German subs.
const LANGS: Record<string, Pick<Source, "audioLangs" | "subLangs">> = {
  "1": { audioLangs: ["de"] },
  "2": { audioLangs: ["ja"], subLangs: ["en"] },
  "3": { audioLangs: ["ja"], subLangs: ["de"] },
};

async function find(base: string, media: Media): Promise<string | undefined> {
  for (const q of animeQueries(media)) {
    const hits = parseJson<Hit[]>((await get(`${base}/ajax/seriesSearch?keyword=${encodeURIComponent(q)}`)).text, "aniworld search");
    const items = (Array.isArray(hits) ? hits : []).flatMap((h) =>
      h.name && h.link ? [{ link: h.link, titles: [flow.html.select(h.name, "body")[0] ?? h.name], year: Number(/\d{4}/.exec(h.productionYear ?? "")?.[0]) || undefined }] : [],
    );
    const hit = pickBest(media, items);
    if (hit) return hit.link;
  }
  return undefined;
}

// Home rows by their heading: [id, heading].
const ROWS: Array<[string, string]> = [["popular", "Beliebt bei AniWorld"], ["new", "Neue Animes"], ["trending", "Derzeit beliebt"]];

export default {
  async sections() {
    const base = flow.config("base_url")!;
    const home = (await get(`${base}/`)).text;
    return toSections(
      ROWS.map(([id, heading]) => {
        const row = home.split(`<h2>${heading}</h2>`)[1]?.split("<h2")[0] ?? "";
        const items = flow.html.selectAll(row, ".coverListItem").map((card) => {
          const poster = flow.html.select(card.html, "img[data-src]", { attr: "data-src" })[0];
          return toItem(flow.html.select(card.html, "h3")[0] ?? "", "show", { poster: poster && new URL(poster, base).href });
        });
        return { id, title: heading, items: items.filter((i) => i.title) };
      }),
    );
  },

  async resolve(media) {
    if (media.kind !== "episode") throw flow.error.notFound();
    const base = flow.config("base_url")!;
    const link = await find(base, media);
    if (!link) throw flow.error.notFound();
    // Real seasons; TMDB season 0 is the "Filme" tab.
    const path = media.season === 0 ? `filme/film-${media.episode}` : `staffel-${media.season}/episode-${media.episode}`;
    const page = await get(`${base}/anime/stream/${encodeURIComponent(link)}/${path}`);
    const hosters = flow.html.selectAll(page.text, "div.hosterSiteVideo li[data-lang-key][data-link-target^='/redirect/']");
    if (!hosters.length) throw flow.error.notFound();
    return fulfilled(
      hosters.map(async (li): Promise<Source> => {
        const res = await get(new URL(li.attrs["data-link-target"], base).href, { redirect: "manual" });
        const to = res.headers.location;
        if (!to?.startsWith("https://")) throw flow.error.parse("aniworld redirect");
        return { url: to, label: flow.html.select(li.html, "h4")[0]?.trim() || "AniWorld", ...LANGS[li.attrs["data-lang-key"]] };
      }),
    );
  },
} satisfies Provider;
