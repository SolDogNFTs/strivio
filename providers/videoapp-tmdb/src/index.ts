// Ported from Streamflix VideoappExtractor.kt (Apache-2.0); see NOTICE.
import type { Provider } from "@flow-ext/types";
import { tmdbPath } from "../../../lib/media.ts";

// Keyed by TMDB id; the videoapp extractor unwraps the page.
export default {
  async resolve(media) {
    if (!media.tmdb) throw flow.error.notFound();
    const base = flow.config("base_url")!;
    return [{ url: `${base}/e/${tmdbPath(media)}`, label: "Videoapp", headers: { Referer: `${base}/` }, audioLangs: ["es-419"] }];
  },
} satisfies Provider;
