// Ported from Streamflix HDFilmeProvider.kt and HDFilmeTodayAdapter.kt (Apache-2.0); see NOTICE.
import type { Provider, Source } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { uniqueBy } from "../../../lib/sources.ts";

// HDFilme's player backend is keyed by IMDb id, so the HDFilme site itself is never needed.
export default {
  async resolve(media) {
    if (!media.imdb) throw flow.error.notFound();
    const base = flow.config("base_url");
    const embed = media.kind === "movie" ? `${base}/custom/movie/${media.imdb}` : `${base}/custom/serial/${media.imdb}/${media.season}/${media.episode}`;
    const main = flow.html.selectAll((await get(embed)).text, "main[data-resolve-token][data-id]")[0]?.attrs;
    if (!main) throw flow.error.parse("devideosrc player");
    const body = Object.fromEntries(["type", "id", "season", "episode", "mode"].map((k) => [k, main[`data-${k}`]]));
    const res = await get(`${base}/api/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Referer: embed },
      body: JSON.stringify({ ...body, token: main["data-resolve-token"] }),
    });
    const sources = parseJson<{ sources?: Array<{ url?: string; name?: string }> }>(res.text, "devideosrc resolve").sources;
    const out = (sources ?? []).flatMap((s): Source[] =>
      s.url?.startsWith("https://") ? [{ url: s.url, label: `HDFilme ${s.name ?? new URL(s.url).hostname}`, audioLangs: ["de"] }] : [],
    );
    return uniqueBy(out, (s) => s.url);
  },
} satisfies Provider;
