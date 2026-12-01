// Ported from Streamflix GuploadExtractor.kt (Apache-2.0); see NOTICE.
import type { AudioTrack, Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { list, parseJson, str } from "../../../lib/json.ts";
import { langCode } from "../../../lib/lang.ts";
import { unslash } from "../../../lib/page.ts";
import { toStream } from "../../../lib/streams.ts";
import { xorBase64 } from "../../../lib/xor.ts";

type Track = { language?: unknown; file?: unknown; is_default?: unknown };

// `_cfg = _dp("<tag>~<base64>")` is XORed with the joined `_p = [...]` strings.
function hiddenConfig(html: string): string {
  const key = (/_p\s*=\s*\[([^\]]+)\]/.exec(html)?.[1].match(/["'][^"']+["']/g) ?? []).map((s) => s.slice(1, -1)).join("");
  const data = /_cfg\s*=\s*_(?:dp|xd)\(["'][^"'~]*~([^"']+)["']\)/.exec(html)?.[1];
  if (!key || !data) return "";
  return xorBase64(unslash(data), key);
}

export default {
  async extract(src) {
    const page = await get(src.url);
    const cfg = hiddenConfig(page.text);
    // Older pages carry a plain `config = {...}` object instead.
    const raw = /"videoUrl"\s*:\s*"([^"]+)"/.exec(`${page.text}\n${cfg}`)?.[1];
    const url = raw && unslash(raw);
    if (!url?.startsWith("http")) throw flow.error.notFound();
    const stream = toStream(url, { label: src.label, headers: { Referer: `${new URL(page.url).origin}/` } });
    // The default track is muxed into the video; the others are separate files the site's player syncs.
    const tracks = cfg ? list(parseJson<{ audioTracks?: Track[] }>(cfg, "gupload config").audioTracks) : [];
    const muxed = langCode(str(tracks.find((t) => t.is_default === true)?.language));
    if (muxed) stream.audioLangs = [muxed];
    const extra = tracks.flatMap((t): AudioTrack[] => {
      if (t.is_default === true || !str(t.file)) return [];
      const lang = langCode(str(t.language));
      return [{ url: new URL(str(t.file), page.url).href, ...(lang && { lang }) }];
    });
    if (extra.length) stream.audioTracks = extra;
    return [stream];
  },
} satisfies Extractor;
