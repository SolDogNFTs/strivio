// Ported from Streamflix FrenchStreamProvider.kt (Apache-2.0); see NOTICE.
import type { FetchInit, Media, Provider, Source } from "@flow-ext/types";
import { get, XHR } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { capitalize, uniqueBy } from "../../../lib/sources.ts";
import { type Candidate, pickBest, searchTitles, titleYear } from "../../../lib/title.ts";

type Links = Record<string, Record<string, string> | null | undefined>;

// Player version keys → label and G11 hints. VFQ is the Québec dub.
const VERSIONS: Record<string, Pick<Source, "label" | "audioLangs" | "subLangs">> = {
  vff: { label: "TrueFrench", audioLangs: ["fr"] },
  vf: { label: "VF", audioLangs: ["fr"] },
  vfq: { label: "French", audioLangs: ["fr-CA"] },
  vostfr: { label: "VOSTFR", subLangs: ["fr"] },
  vo: { label: "VO" },
  default: { label: "" },
};
const SEASON = /\s*-\s*(?:Saison\s*(\d+)|série)\s*$/i;
const newsId = (path = "") => /\/(\d+)-/.exec(path)?.[1];

// The anti-robot page only sets a fixed cookie in script; repeat the request with it.
async function fetchGated(url: string, init: FetchInit = {}): Promise<string> {
  const res = await get(url, init);
  const gate = /fsschal=(\w+)/.exec(res.text)?.[1];
  return gate ? (await get(url, { ...init, headers: { ...init.headers, Cookie: `fsschal=${gate}` } })).text : res.text;
}

async function find(base: string, media: Media): Promise<string | undefined> {
  const queries = searchTitles(media, "fr");
  for (const q of queries) {
    const html = await fetchGated(`${base}/engine/ajax/search.php`, { method: "POST", body: { query: q, page: "1" } });
    const items = flow.html.selectAll(html, "div.search-item").flatMap((el): Array<Candidate & { id?: string }> => {
      const raw = flow.html.select(el.html, "div.search-title")[0]?.replace(/\\'/g, "'").trim();
      if (!raw) return [];
      const path = /location\.href='([^']+)'/.exec(el.attrs.onclick ?? "")?.[1];
      const season = SEASON.exec(raw);
      if (!season) return [{ ...titleYear(raw), kind: "movie", id: newsId(path) }];
      const seasons: unknown = el.attrs["data-seasons"] ? parseJson(el.attrs["data-seasons"], "seasons") : [{ n: Number(season[1]), l: path }];
      const hit = Array.isArray(seasons) ? seasons.find((s) => s?.n === media.season) : undefined;
      return [{ titles: [raw.replace(SEASON, "")], kind: "episode", id: newsId(typeof hit?.l === "string" ? hit.l : undefined) }];
    });
    const hit = pickBest(media, items.filter((i) => i.id));
    if (hit) return hit.id;
  }
}

// Movies: {players: {host: {version: url}}}. Episodes: {version: {episode: {host: url}}}.
function sources(base: string, rows: Array<[string, string, string]>): Source[] {
  const out = rows.flatMap(([host, version, url]): Source[] => {
    // The reference skips dead Dood mirrors under /bigwar5/.
    if (typeof url !== "string" || !url.startsWith("http") || url.includes("/bigwar5/") || !VERSIONS[version]) return [];
    const { label, ...langs } = VERSIONS[version];
    const name = capitalize(host);
    return [{ url, label: label ? `${name} (${label})` : name, headers: { Referer: `${base}/` }, ...langs }];
  });
  return uniqueBy(out, (s) => s.url);
}

export default {
  async resolve(media) {
    const base = flow.config("base_url")!;
    const id = await find(base, media);
    if (!id) throw flow.error.notFound();
    const ajax = { headers: XHR };
    if (media.kind === "movie") {
      const { players } = parseJson<{ players?: Links }>(await fetchGated(`${base}/engine/ajax/film_api.php?id=${id}`, ajax), "film_api");
      // Explicit versions first, then the host's default if it's a different file.
      const rows = Object.entries(players ?? {}).flatMap(([host, v]) => Object.entries(v ?? {}).sort(([a], [b]) => Number(a === "default") - Number(b === "default")).map(([k, url]): [string, string, string] => [host, k, url]));
      return sources(base, rows);
    }
    const data = parseJson<Record<string, Links>>(await fetchGated(`${base}/engine/ajax/sx.php?id=${id}`, ajax), "sx");
    const rows = ["vf", "vostfr", "vo"].flatMap((v) => Object.entries(data[v]?.[String(media.episode)] ?? {}).map(([host, url]): [string, string, string] => [host, v, url]));
    return sources(base, rows);
  },
} satisfies Provider;
