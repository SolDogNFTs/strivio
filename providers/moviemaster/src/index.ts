// Ported from Streamflix CineHaxProvider.kt and MovieMasterExtractor.kt (Apache-2.0); see NOTICE.
import type { Provider, Stream } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { fulfilled, tmdbPath } from "../../../lib/media.ts";
import { uniqueBy } from "../../../lib/sources.ts";
import { toStream } from "../../../lib/streams.ts";

type Server = { id?: string; lang?: string; site?: string };

// The host runs this many requests at once; asking more servers only queues them toward the deadline.
const MAX_SERVERS = 6;

const LANGS: Record<string, { name: string } & Pick<Stream, "audioLangs">> = {
  LAT: { name: "Latino", audioLangs: ["es-419"] },
  ESP: { name: "Castellano", audioLangs: ["es"] },
  SUB: { name: "Subtitulado" },
};

export default {
  async resolve(media) {
    if (!media.tmdb) throw flow.error.notFound();
    const base = flow.config("base_url");
    const tv = media.kind === "episode";
    const embed = await get(`${base}/e/${tmdbPath(media)}`, {
      headers: { Referer: `${base}/`, "Sec-Fetch-Dest": "iframe", "Sec-Fetch-Mode": "navigate" },
    });
    // The embed page hands out a per-view token that /servers requires.
    const ui = /window\.PM_UI\s*=\s*["']([^"']+)["']/.exec(embed.text)?.[1];
    if (!ui) throw flow.error.parse("moviemaster PM_UI");
    const params = tv ? `tmdb=${media.tmdb}&type=tv&season=${media.season}&episode=${media.episode}` : `tmdb=${media.tmdb}&type=movie`;
    const { servers } = parseJson<{ servers?: Server[] }>((await get(`${base}/servers?${params}&ui=${ui}`)).text, "moviemaster servers");
    // Servers of one source site in one language are mirrors: keep one each, alternate the languages.
    const rank = new Map<string, number>();
    const list = uniqueBy(
      (servers ?? []).map((s, i) => ({ ...s, i })).filter((s) => s.id),
      (s) => `${s.site}|${s.lang}`,
    )
      .map((s) => {
        const r = rank.get(s.lang ?? "") ?? 0;
        rank.set(s.lang ?? "", r + 1);
        return { ...s, r };
      })
      .sort((a, b) => a.r - b.r || a.i - b.i)
      .slice(0, MAX_SERVERS);
    if (!list.length) throw flow.error.notFound();
    return fulfilled(
      list.map(async (s): Promise<Stream> => {
        const res = await get(`${base}/video?${params}&embed=${encodeURIComponent(s.id!)}&noiframe=1&r=1`);
        const { url } = parseJson<{ url?: unknown }>(res.text, "moviemaster video");
        if (typeof url !== "string" || !url.startsWith("https://")) throw flow.error.notFound();
        const lang = LANGS[s.lang?.toUpperCase() ?? ""];
        const stream = toStream(url, { label: `Moviemaster ${s.i + 1} · ${lang?.name ?? s.lang ?? "?"}`, kind: "hls", headers: { Referer: `${base}/` } });
        return lang?.audioLangs ? { ...stream, audioLangs: lang.audioLangs } : stream;
      }),
    );
  },
} satisfies Provider;
