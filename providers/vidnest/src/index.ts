// Ported from Streamflix VidnestTmdbResolver.kt (Apache-2.0); see NOTICE.
import type { Provider, Stream } from "@flow-ext/types";
import { gcmOpen } from "../../../lib/gcm.ts";
import { get } from "../../../lib/http.ts";
import { parseJson } from "../../../lib/json.ts";
import { fulfilled, stringHeaders, tmdbPath } from "../../../lib/media.ts";
import { toStream } from "../../../lib/streams.ts";
import { toSubtitle } from "../../../lib/subs.ts";

type Item = { url?: unknown; type?: unknown; language?: unknown; headers?: Record<string, unknown> };
type Body = Item & { hls?: unknown; streams?: unknown; sources?: unknown; all_urls?: unknown; subtitles?: unknown };

const SERVERS: Array<[string, string]> = [
  ["Filxer", "rogflix"], ["Catflix", "yflix"], ["Prime", "rpmvid"], ["Gama", "vidzee"], ["Alfa", "onehd"],
  ["Beta", "flixhq"], ["Sigma", "hollymoviehd"], ["Zeta", "nextgencloudfabric"],
];

// The API wants a fresh 16-byte `_n` per request and echoes it as `n`; the reply key is sha256(n|secret).
const nonce = () =>
  flow.base64.encode(Array.from({ length: 16 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, "0")).join(""), {
    inputEncoding: "hex",
    urlSafe: true,
    pad: false,
  });

function decode(text: string): Body {
  const env = parseJson<{ v?: unknown; d?: unknown; n?: unknown } & Body>(text, "vidnest api");
  if (env.v !== 2 || typeof env.d !== "string" || typeof env.n !== "string") return env;
  const plain = gcmOpen(env.d, flow.crypto.sha256(`${env.n}|${flow.config("secret")}`));
  return parseJson<Body>(plain, "vidnest payload");
}

const lang = (i: Item | null, l: string) => typeof i?.language === "string" && i.language.toLowerCase() === l.toLowerCase();
const list = <T>(v: unknown): Array<T | null> => (Array.isArray(v) ? v : []);

// Sigma lists LS-25 and GS-25 and the site plays GS-25; Alfa plays only Original or Multi; others prefer English, then Original.
const PREFS: Record<string, string[]> = { Sigma: ["GS-25", "English", "EN", "Original"], Alfa: ["Original", "Multi"] };

function pick(server: string, b: Body): Item | undefined {
  if (typeof b.url === "string") return b;
  const streams = list<Item>(b.streams);
  for (const p of PREFS[server] ?? ["English", "EN", "Original"]) {
    const hit = streams.find((s) => lang(s, p));
    if (hit) return hit;
  }
  const [source] = list<Item>(b.sources);
  if (source) return { url: source.url, type: source.type };
  const first = list(b.all_urls).find((u) => typeof u === "string" && u);
  return first ? { url: first, type: "hls", headers: b.headers } : undefined;
}

export default {
  async resolve(media) {
    if (!media.tmdb) throw flow.error.notFound();
    const site = flow.config("site_url")!;
    const path = tmdbPath(media);
    return fulfilled(
      SERVERS.map(async ([name, endpoint]): Promise<Stream> => {
        const res = await get(`${flow.config("base_url")}/${endpoint}/${path}?_n=${nonce()}`, { headers: { Referer: `${site}/`, Origin: site } });
        const body = decode(res.text);
        const item = pick(name, body);
        // Alfa answers with paths that the site's player serves from its proxies, picking them in turn.
        const proxies = flow.config("alfa_proxies")!.split(",");
        let proxy = 0;
        const absolute = (u: string) => (/^https?:\/\//.test(u) ? u : name === "Alfa" && u.startsWith("/") ? `${proxies[proxy++ % proxies.length]}${u}` : undefined);
        const url = typeof item?.url === "string" && absolute(item.url);
        if (!item || !url) throw flow.error.notFound();
        // Connection is hop-by-hop, not a header the player can forward per request.
        const headers = stringHeaders(item.headers, ["Connection"]);
        const subtitles = list<{ url?: unknown; lang?: unknown }>(body.subtitles).flatMap((s) => {
          const sub = typeof s?.url === "string" && absolute(s.url);
          return sub ? [toSubtitle(sub, typeof s?.lang === "string" ? s.lang : undefined)] : [];
        });
        const hls = body.hls === true || item.type === "hls";
        return toStream(url, {
          label: `Vidnest ${name}`,
          kind: hls ? "hls" : item.type === "mp4" ? "mp4" : undefined,
          headers: Object.keys(headers).length ? headers : undefined,
          subtitles,
        });
      }),
    );
  },
} satisfies Provider;
