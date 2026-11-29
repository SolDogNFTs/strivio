// Ported from Streamflix FrenchMangaProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { animeQueries } from "../../../lib/anime.ts";
import { get, XHR } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { pickBest } from "../../../lib/title.ts";

type Servers = Record<string, Record<string, unknown>>;
type Episodes = { vf?: Servers; vostfr?: Servers; vo?: Servers };

const LANGS: Array<[keyof Episodes, Pick<Source, "audioLangs" | "subLangs">]> = [
  ["vf", { audioLangs: ["fr"] }],
  ["vostfr", { audioLangs: ["ja"], subLangs: ["fr"] }],
  ["vo", { audioLangs: ["ja"] }],
];

// Each TMDB season is its own entry, "<title> - Saison N (year)"; the year is that season's, so only season 1 compares it.
async function find(base: string, media: Media): Promise<string | undefined> {
  for (const q of animeQueries(media)) {
    const res = await get(`${base}/engine/ajax/search.php`, { method: "POST", body: { query: q, page: "1" } });
    const items = flow.html.selectAll(res.text, "div.search-item").flatMap((el) => {
      const id = /location\.href='\/(\d+)-/.exec(el.attrs.onclick ?? "")?.[1];
      const m = /^(.*) - Saison (\d+) \((\d{4})\)$/.exec(flow.html.select(el.html, ".search-title")[0]?.trim() ?? "");
      return id && m && Number(m[2]) === media.season ? [{ id, titles: [m[1]], year: media.season === 1 ? Number(m[3]) : undefined }] : [];
    });
    const hit = pickBest(media, items);
    if (hit) return hit.id;
  }
  return undefined;
}

export default {
  async resolve(media) {
    if (media.kind !== "episode") throw flow.error.notFound();
    const base = flow.config("base_url")!;
    const id = await find(base, media);
    if (!id) throw flow.error.notFound();
    const res = await get(`${base}/engine/ajax/manga_episodes_api.php?id=${id}`, { headers: XHR });
    const data = parseJson<Episodes>(res.text, "frenchmanga episodes");
    const out = LANGS.flatMap(([key, langs]) =>
      Object.entries(data[key]?.[String(media.episode)] ?? {}).flatMap(([host, url]): Source[] =>
        typeof url === "string" && url.startsWith("https://") ? [{ url, label: `${host} (${key.toUpperCase()})`, ...langs }] : [],
      ),
    );
    if (!out.length) throw flow.error.notFound();
    return out;
  },
} satisfies Provider;
