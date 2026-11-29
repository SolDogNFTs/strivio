// Ported from Streamflix KidrazProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { pickBest, searchTitles, titleYear } from "../../../lib/title.ts";

type Film = { title?: string; link?: string; vostfr?: boolean };

async function find(base: string, media: Media): Promise<Film | undefined> {
  const [folder, pr] = [flow.config("folder")!, flow.config("pr")!];
  const queries = searchTitles(media, "fr");
  for (const q of queries) {
    const res = await get(`${base}/${folder}/api_search.php?searchword=${encodeURIComponent(q)}&offset=0&limit=20&folder=${folder}&pr=${pr}`);
    const films = parseJson<{ films?: Film[] }>(res.text, "search").films ?? [];
    const hit = pickBest(media, films.flatMap((f) => (f.title && f.link ? [{ ...f, ...titleYear(f.title) }] : [])));
    if (hit) return hit;
  }
}

export default {
  async resolve(media) {
    if (media.kind !== "movie") throw flow.error.notFound();
    const base = flow.config("base_url")!;
    const film = await find(base, media);
    if (!film?.link) throw flow.error.notFound();
    const page = await get(new URL(film.link, base).href);
    const src = flow.html.select(page.text, "iframe[src]", { attr: "src" })[0];
    if (!src?.startsWith("http")) throw flow.error.notFound();
    return [{ url: src, label: new URL(src).hostname, headers: { Referer: `${base}/` }, ...(film.vostfr ? { subLangs: ["fr"] } : { audioLangs: ["fr"] }) }];
  },
} satisfies Provider;
