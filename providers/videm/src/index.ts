// Ported from Streamflix VidemExtractor.kt (Apache-2.0); see NOTICE.
import type { Provider, Stream } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { tmdbPath } from "../../../lib/media.ts";
import { toStream } from "../../../lib/streams.ts";
import { toSubtitle } from "../../../lib/subs.ts";

type Server = { ref?: string; name?: string; lang?: string | null };
type Q = { type?: string; id?: string; s?: number; e?: number; t?: string; ssr?: { servers?: Server[] } };

const LANGS: Record<string, string> = { en: "english", es: "spanish", fr: "french" };

export default {
  async resolve(media) {
    if (!media.tmdb) throw flow.error.notFound();
    const base = flow.config("base_url")!;
    const lang = flow.config("lang")!;
    const path = tmdbPath(media);
    const headers = { Referer: `${base}/` };
    const page = await get(`${base}/embed/${path}`, { headers });
    const q = parseJson<Q>(/var Q = (\{.*\});/.exec(page.text)?.[1] ?? "{}", "videm player");
    // Servers without a language play the original audio, which the en list keeps.
    const servers = (q.ssr?.servers ?? []).filter((s) => s.ref && (s.lang ? s.lang.toLowerCase() === LANGS[lang] : lang === "en"));
    const t = q.t;
    if (!t || !servers.length) throw flow.error.notFound();
    const qs = new URLSearchParams({ type: q.type ?? "", id: q.id ?? "", s: String(q.s ?? 0), e: String(q.e ?? 0), t });
    const json = <T>(url: string) => get(url, { headers }).then((r) => parseJson<T>(r.text, "videm api")).catch(() => undefined);
    const [subs, ...plays] = await Promise.all([
      json<{ subs?: Array<{ label?: string; ref?: string }> }>(`${base}/api.php?a=subs&${qs}`),
      ...servers.map((s) => json<{ url?: unknown; type?: unknown }>(`${base}/api.php?${new URLSearchParams({ a: "play", ref: s.ref!, t })}`)),
    ]);
    const subtitles = (subs?.subs ?? []).flatMap((s) => (s.ref ? [toSubtitle(`${base}/api.php?a=sub&ref=${encodeURIComponent(s.ref)}`, s.label)] : []));
    const streams = plays.flatMap((play, i): Stream[] => {
      if (typeof play?.url !== "string") return [];
      const s = toStream(new URL(play.url, base).href, { label: servers[i].name ?? "Videm", kind: play.type === "mp4" ? "mp4" : "hls", headers, subtitles });
      return [servers[i].lang ? { ...s, audioLangs: [lang] } : s];
    });
    if (!streams.length) throw flow.error.notFound();
    return streams;
  },
} satisfies Provider;
