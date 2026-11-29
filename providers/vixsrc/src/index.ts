// Ported from Streamflix VixSrcExtractor.kt (Apache-2.0); see NOTICE.
import type { Provider } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { tmdbPath } from "../../../lib/media.ts";

// The API answers with a signed /embed/ path, which the vix extractor plays directly.
export default {
  async resolve(media) {
    if (!media.tmdb) throw flow.error.notFound();
    const base = flow.config("base_url")!;
    const path = tmdbPath(media);
    const res = await get(`${base}/api/${path}?lang=${flow.config("lang")}`, { headers: { Referer: `${base}/` } });
    const { src } = parseJson<{ src?: unknown }>(res.text, "vixsrc api");
    if (typeof src !== "string" || !src.startsWith("/embed/")) throw flow.error.notFound();
    return [{ url: base + src, label: "VixSrc", headers: { Referer: `${base}/` } }];
  },
} satisfies Provider;
