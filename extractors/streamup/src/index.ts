// Ported from Streamflix StreamUpExtractor.kt, VidaraExtractor.kt and StreamixExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor, FetchInit } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { withDefault } from "../../../lib/page.ts";
import { toStream } from "../../../lib/streams.ts";

type Payload = { streaming_url?: string; default_sub_lang?: string; subtitles?: Array<{ language?: string; file_path?: string }> };

const VIDARA = /^(vidara\.(to|so)|vidaraa\.cc|odysseusa\.cc|ano\.cx|bufsao\.com)$/;

// Vidara clones take a JSON POST; StreamUp and Streamix a GET with the file code.
function apiRequest(u: URL, code: string): [string, FetchInit] {
  if (VIDARA.test(u.hostname)) {
    return [`${u.origin}/api/stream`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ filecode: code, device: "web" }) }];
  }
  return [`${u.origin}/ajax/stream?filecode=${encodeURIComponent(code)}`, { headers: { Referer: `${u.origin}/v/${code}` } }];
}

export default {
  async extract(src) {
    const u = new URL(src.url);
    const code = u.pathname.split("/").filter(Boolean).pop();
    if (!code) throw flow.error.notFound();
    const res = await get(...apiRequest(u, code));
    let data: Payload;
    try {
      data = JSON.parse(res.text);
    } catch {
      // strmup.to answers bot-looking clients with a JS redirect page instead of JSON.
      throw flow.error.blocked("no JSON from stream API");
    }
    const url = data?.streaming_url;
    if (typeof url !== "string" || !url) throw flow.error.notFound();
    const tracks = (Array.isArray(data.subtitles) ? data.subtitles : []).flatMap((s): Array<[string, string | undefined]> => (s?.file_path ? [[s.file_path, s.language]] : []));
    const subtitles = withDefault(tracks, data.default_sub_lang);
    return [toStream(url, { label: src.label, subtitles })];
  },
} satisfies Extractor;
