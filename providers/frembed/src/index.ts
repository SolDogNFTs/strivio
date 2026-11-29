// Ported from Streamflix FrembedExtractor.kt (Apache-2.0); see NOTICE.
import type { Provider, Source } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { fulfilled } from "../../../lib/media.ts";
import { capitalize, hostLabel } from "../../../lib/sources.ts";

type Link = { url?: string | null; lang?: string; label?: string; host?: { name?: string } | null };
type Links = Record<string, unknown> & { links?: Link[] };

const LANGS: Record<string, Pick<Source, "audioLangs" | "subLangs">> = { vf: { audioLangs: ["fr"] }, vostfr: { subLangs: ["fr"] }, vo: {} };

// Older titles only carry the fixed slots link1..7, link1vostfr..7vostfr and link1vo..7vo.
const legacy = (d: Links): Link[] =>
  ["", "vostfr", "vo"].flatMap((suffix) =>
    [1, 2, 3, 4, 5, 6, 7].map((n) => ({ url: d[`link${n}${suffix}`] as string | null, lang: suffix || "vf" })),
  );

export default {
  async resolve(media) {
    if (!media.tmdb) throw flow.error.notFound();
    const base = flow.config("base_url")!;
    const headers = { Referer: `${base}/` };
    const api = media.kind === "movie"
      ? `${base}/api/films?id=${media.tmdb}&idType=tmdb`
      : `${base}/api/series?id=${media.tmdb}&sa=${media.season}&epi=${media.episode}&idType=tmdb`;
    const res = await get(api, { headers });
    const data = parseJson<Links>(res.text, "frembed links");
    const links = (data.links?.length ? data.links : legacy(data)).filter((l) => typeof l.url === "string" && l.url);
    // Each /api/stream link answers with a redirect to the embed host.
    return fulfilled(
      links.map(async (l): Promise<Source> => {
        const loc = (await get(new URL(l.url!, base).href, { headers, redirect: "manual" })).headers.location;
        if (!loc) throw flow.error.notFound();
        const url = new URL(loc, base).href;
        const name = l.host?.name ?? l.label ?? capitalize(hostLabel(url).split(".")[0]);
        return { url, label: l.lang ? `${name} (${l.lang.toUpperCase()})` : name, ...LANGS[l.lang ?? ""] };
      }),
    );
  },
} satisfies Provider;
