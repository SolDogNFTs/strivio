// Ported from Streamflix VidrockExtractor.kt (Apache-2.0); see NOTICE.
import type { Provider, Stream } from "@flow-ext/types";
import { gcmOpen } from "../../../lib/gcm.ts";
import { langCode } from "../../../lib/lang.ts";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { tmdbPath } from "../../../lib/media.ts";
import { toStream } from "../../../lib/streams.ts";

type Entry = { url?: unknown; type?: unknown; language?: unknown };

// Each url is base64url(iv12 ‖ ct ‖ tag16) under the player's static key.
function decrypt(b64: string): string | undefined {
  try {
    return gcmOpen(b64, flow.config("key")!);
  } catch {
    return undefined;
  }
}

export default {
  async resolve(media) {
    if (!media.tmdb) throw flow.error.notFound();
    const base = flow.config("base_url")!;
    const path = tmdbPath(media);
    const headers = { Referer: `${base}/`, Origin: base };
    const res = await get(`${base}/api/${path}`, { headers });
    const servers = parseJson<Record<string, Entry | null>>(res.text, "vidrock api");
    const streams = Object.entries(servers ?? {}).flatMap(([name, e]): Stream[] => {
      if (typeof e?.url !== "string" || !e.url) return [];
      const url = decrypt(e.url);
      if (!url) return [];
      const language = typeof e.language === "string" ? e.language : "";
      const lang = langCode(language);
      return [toStream(url, { label: language ? `${name} (${language})` : name, kind: e.type === "mp4" ? "mp4" : "hls", headers, audioLangs: lang ? [lang] : [] })];
    });
    if (!streams.length) throw flow.error.notFound();
    return streams;
  },
} satisfies Provider;
