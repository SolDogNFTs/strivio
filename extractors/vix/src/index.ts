// Ported from Streamflix VixSrcExtractor.kt and VixcloudExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get, XHR } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { langCode } from "../../../lib/lang.ts";
import { toStream } from "../../../lib/streams.ts";

// vixsrc.to/movie/<tmdb> and /tv/<tmdb>/<s>/<e> resolve to a signed /embed/ URL through /api/; vixcloud links are already embeds.
async function embedUrl(url: URL): Promise<string> {
  if (url.pathname.startsWith("/embed/")) return url.href;
  const api = `${url.origin}/api${url.pathname.replace(/^\/api/, "")}${url.search}`;
  const res = await get(api, { headers: { Referer: `${url.origin}/`, ...XHR } });
  const src = parseJson<{ src?: unknown }>(res.text, "vixsrc api").src;
  if (typeof src !== "string") throw flow.error.notFound();
  return new URL(src, url.origin).href;
}

export default {
  async extract(src) {
    const embed = new URL(await embedUrl(new URL(src.url)));
    const page = await get(embed.href, { headers: { Referer: src.headers?.Referer ?? `${embed.origin}/` } });
    const master = page.text.split("window.masterPlaylist")[1] ?? "";
    const param = (k: string) => new RegExp(String.raw`\b${k}['"]?\s*:\s*['"]([^'"]*)['"]`).exec(master)?.[1];
    const base = param("url");
    const token = param("token");
    if (!base || !token) throw flow.error.notFound();
    const playlist = new URL(base, embed.origin);
    playlist.searchParams.set("token", token);
    playlist.searchParams.set("expires", param("expires") ?? "");
    // h=1 unlocks the 1080p variant in the master playlist.
    if (/window\.canPlayFHD\s*=\s*true/.test(page.text) || embed.searchParams.has("canPlayFHD")) playlist.searchParams.set("h", "1");
    const lang = embed.searchParams.get("lang");
    if (lang) playlist.searchParams.set("lang", lang);
    const headers = { Referer: `${embed.origin}/` };
    // The master lists every dub as an audio rendition, labelled with ISO 639-2 codes ("ita", "eng").
    const res = await get(playlist.href, { headers });
    const audio = flow.m3u8.variants(res.text, playlist.href).flatMap((v) => v.audioLangs.flatMap((l) => langCode(l) ?? []));
    return [toStream(playlist.href, { label: src.label, headers, audioLangs: [...new Set(audio)] })];
  },
} satisfies Extractor;
