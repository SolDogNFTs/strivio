// Ported from Streamflix VidemExtractor.kt (Apache-2.0); see NOTICE.
import type { Provider, Stream } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { langCode } from "../../../lib/lang.ts";
import { parseJson } from "../../../lib/json.ts";
import { fulfilled, tmdbPath } from "../../../lib/media.ts";
import { toStream } from "../../../lib/streams.ts";
import { toSubtitle } from "../../../lib/subs.ts";

type Server = { ref?: string; name?: string; lang?: string | null };
type Q = { type?: string; id?: string; s?: number; e?: number; t?: string; ssr?: { servers?: Server[] } };

export default {
  async resolve(media) {
    if (!media.tmdb) throw flow.error.notFound();
    const base = flow.config("base_url")!;
    const path = tmdbPath(media);
    const headers = { Referer: `${base}/` };
    const page = await get(`${base}/embed/${path}`, { headers });
    const q = parseJson<Q>(/var Q = (\{.*\});/.exec(page.text)?.[1] ?? "{}", "videm player");
    // Servers without a language play the original audio, so they stay untagged.
    const servers = (q.ssr?.servers ?? []).filter((s) => s.ref);
    const t = q.t;
    if (!t || !servers.length) throw flow.error.notFound();
    const qs = new URLSearchParams({ type: q.type ?? "", id: q.id ?? "", s: String(q.s ?? 0), e: String(q.e ?? 0), t });
    const json = <T>(url: string) => get(url, { headers }).then((r) => parseJson<T>(r.text, "videm api"));
    const [subs, plays] = await Promise.all([
      json<{ subs?: Array<{ label?: string; ref?: string }> }>(`${base}/api.php?a=subs&${qs}`).catch(() => undefined),
      fulfilled(
        servers.map(async (server) => {
          const play = await json<{ url?: unknown; type?: unknown }>(`${base}/api.php?${new URLSearchParams({ a: "play", ref: server.ref!, t })}`);
          if (typeof play.url !== "string") throw flow.error.notFound();
          return { server, url: play.url, kind: play.type === "mp4" ? ("mp4" as const) : ("hls" as const) };
        }),
      ),
    ]);
    const subtitles = (subs?.subs ?? []).flatMap((s) => (s.ref ? [toSubtitle(`${base}/api.php?a=sub&ref=${encodeURIComponent(s.ref)}`, s.label)] : []));
    return plays.map(({ server, url, kind }): Stream => {
      const lang = typeof server.lang === "string" ? langCode(server.lang) : undefined;
      return toStream(new URL(url, base).href, { label: server.name ?? "Videm", kind, headers, subtitles, audioLangs: lang ? [lang] : [] });
    });
  },
} satisfies Provider;
