// Ported from Streamflix VidloveExtractor.kt (Apache-2.0); see NOTICE.
import type { Media, Provider, Stream, Subtitle } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { fulfilled, tmdbPath } from "../../../lib/media.ts";
import { toStream } from "../../../lib/streams.ts";
import { toSubtitle } from "../../../lib/subs.ts";

type Dark = { stream?: { hls?: unknown; original?: unknown }; subtitles?: Array<{ url?: unknown; language?: unknown; lang?: unknown; title?: unknown }> };
type Api = { source?: { url?: unknown } | null; subtitles?: Array<{ label?: unknown; file?: unknown }> };

// Name, `sources` key and the non-HEVC flags the site player sends.
const SERVERS: Array<[string, string, string]> = [
  ["Pythagoras", "s1", ""], ["Blackhole", "s8", ""], ["Fermat", "s2", "&vh=1"], ["Euler", "s3", "&vh=1"],
  ["Gauss", "s4", "&sw=1"], ["Riemann", "s5", ""], ["Hilbert", "s7", ""], ["Fibonacci", "s6", ""],
];

const str = (v: unknown) => (typeof v === "string" ? v : "");

async function darkmatter(media: Media, headers: Record<string, string>): Promise<Stream> {
  const path = tmdbPath(media);
  const res = await get(`${flow.config("darkmatter_url")}/${path}.json`, { headers });
  const data = parseJson<Dark>(res.text, "vidlove darkmatter");
  const url = str(data.stream?.hls) || str(data.stream?.original);
  if (!url) throw flow.error.notFound();
  const subtitles = (data.subtitles ?? []).flatMap((s): Subtitle[] => {
    const lang = str(s.language) || str(s.lang) || "Subtitle";
    const title = str(s.title).trim();
    return str(s.url) ? [toSubtitle(str(s.url), title && title.toLowerCase() !== lang.toLowerCase() ? `${lang} (${title})` : lang)] : [];
  });
  return toStream(url, { label: "Vidlove Darkmatter", kind: "hls", headers, subtitles });
}

// The API only answers fetches made from the player origin, so the page itself runs them (G16c).
async function viaPlayer(media: Media, [name, key, flags]: [string, string, string], headers: Record<string, string>): Promise<Stream> {
  const query = media.kind === "movie" ? `movie?id=${media.tmdb}` : `tv?id=${media.tmdb}&season=${media.season}&episode=${media.episode}`;
  const page = await flow.browser.load(`${flow.config("player_url")}/`, { fetch: { url: `${flow.config("base_url")}/${query}&mode=json&sources=${key}${flags}` } });
  const data = parseJson<Api>(page.fetched?.text ?? "", "vidlove api");
  const url = str(data.source?.url);
  if (!url) throw flow.error.notFound();
  const subtitles = (data.subtitles ?? []).flatMap((s) => (str(s.file) ? [toSubtitle(str(s.file), str(s.label) || undefined)] : []));
  return toStream(url, { label: `Vidlove ${name}`, kind: "hls", headers, subtitles });
}

export default {
  async resolve(media) {
    if (!media.tmdb) throw flow.error.notFound();
    const player = flow.config("player_url")!;
    const headers = { Referer: `${player}/`, Origin: player };
    return fulfilled([darkmatter(media, headers), ...SERVERS.map((s) => viaPlayer(media, s, headers))]);
  },
} satisfies Provider;
