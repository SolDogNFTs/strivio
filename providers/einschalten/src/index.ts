// Ported from Streamflix EinschaltenProvider.kt (Apache-2.0); see NOTICE.
import type { Provider } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";

// Site movie ids are TMDB ids; the site has no series.
export default {
  async resolve(media) {
    if (media.kind !== "movie" || !media.tmdb) throw flow.error.notFound();
    const res = await get(`${flow.config("base_url")}/api/movies/${media.tmdb}/watch`);
    const url = parseJson<{ streamUrl?: unknown }>(res.text, "einschalten watch").streamUrl;
    if (typeof url !== "string" || !url.startsWith("https://")) throw flow.error.notFound();
    return [{ url, label: "Einschalten", audioLangs: ["de"] }];
  },
} satisfies Provider;
