// Ported from Streamflix DoramasflixProvider.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Source } from "@flow-ext/types";
import { audioHints } from "../../../lib/audio.ts";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { base64Link, hostLabel, uniqueBy } from "../../../lib/sources.ts";
import { pickBest, searchTitles } from "../../../lib/title.ts";

type Item = { _id: string; name: string; name_es?: string; original_name?: string; first_air_date?: string; release_date?: string; tmdb_id?: number | string };
type Link = { lang?: unknown; link?: unknown; subtitles?: unknown };

const LANGS: Record<string, string> = {
  "36": "English", "37": "Castellano", "38": "Latino", "192": "Subtitulado", "1327": "Portugués", "13109": "Coreano",
  "13110": "Japonés", "13111": "Mandarín", "13112": "Tailandés", "13113": "Filipino", "13114": "Indonesio", "343422": "Vietnamita",
};

async function gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await get(flow.config("api_url")!, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables }) });
  const data = parseJson<{ data?: T }>(res.text, "doramasflix gql").data;
  if (!data) throw flow.error.parse("doramasflix gql");
  return data;
}

async function find(media: Media): Promise<string | undefined> {
  const [field, date] = media.kind === "movie" ? ["searchFullMovies", "release_date"] : ["searchFullDoramas", "first_air_date"];
  for (const input of searchTitles(media)) {
    const query = `query($input:String!){${field}(input:$input,perPage:32){items{_id name name_es original_name ${date} tmdb_id}}}`;
    const items = ((await gql<Record<string, { items?: Item[] }>>(query, { input }))[field]?.items ?? []).map((i) => ({
      ...i,
      titles: [i.name, i.name_es, i.original_name].filter((t): t is string => !!t),
      year: Number((i.first_air_date ?? i.release_date)?.slice(0, 4)) || undefined,
    }));
    const hit = items.find((i) => media.tmdb && Number(i.tmdb_id) === media.tmdb) ?? pickBest(media, items);
    if (hit) return hit._id;
  }
}

// Each link is a JWT whose payload `link` is the base64 embed URL; a malformed one is skipped.
function embedUrl(jwt: unknown): string | undefined {
  const payload = typeof jwt === "string" ? jwt.split("/").pop()?.split(".")[1] : undefined;
  try {
    const link: unknown = payload && JSON.parse(flow.base64.decode(payload))?.link;
    return typeof link === "string" ? base64Link(link) : undefined;
  } catch {
    return undefined;
  }
}

export default {
  async resolve(media) {
    let id = await find(media);
    if (id && media.kind === "episode") {
      const query = "query($s:ID!,$n:Int,$e:Int){listEpisodes(filter:{serie_id:$s,season_number:$n,episode_number:$e}){_id}}";
      id = (await gql<{ listEpisodes?: Array<{ _id: string }> }>(query, { s: id, n: media.season, e: media.episode })).listEpisodes?.[0]?._id;
    }
    if (!id) throw flow.error.notFound();
    const field = media.kind === "movie" ? "getMovieLinks" : "getEpisodeLinks";
    const query = `query($id:ID!){${field}(id:$id,app:"${flow.config("app")}"){links_online{lang link subtitles{language_code}}}}`;
    const links = (await gql<Record<string, { links_online?: unknown }>>(query, { id }))[field]?.links_online;
    const base = flow.config("base_url")!;
    const sources = (Array.isArray(links) ? (links as Link[]) : []).flatMap((l): Source[] => {
      const url = embedUrl(l?.link);
      if (!url) return [];
      const lang = LANGS[String(l.lang)] ?? "";
      const label = [hostLabel(url), lang].filter(Boolean).join(" | ");
      const subbed = Array.isArray(l.subtitles) && l.subtitles.some((s) => s?.language_code === "es");
      return [{ url, label, headers: { Referer: `${base}/` }, ...(subbed ? { subLangs: ["es"] } : audioHints(lang)) }];
    });
    return uniqueBy(sources, (s) => s.url);
  },
} satisfies Provider;
