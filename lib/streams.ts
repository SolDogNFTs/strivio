import type { Stream, Subtitle } from "@flow-ext/types";

// The master playlist isn't fetched here: CDN hosts are unknown to permissions.hosts, and the host reads variants itself.
type Opts = { label: string; kind?: Stream["kind"]; headers?: Record<string, string>; subtitles?: Subtitle[]; audioLangs?: string[] };

// `kind` overrides the guess for hosts whose file URLs have no extension.
export function toStream(url: string, o: Opts): Stream {
  const path = url.split(/[?#]/)[0].toLowerCase();
  const kind = o.kind ?? (path.endsWith(".mpd") ? "dash" : /\.(mp4|mkv|avi|webm)$/.test(path) ? "mp4" : "hls");
  const s: Stream = { url, kind, label: o.label };
  if (o.headers) s.headers = o.headers;
  if (o.subtitles?.length) s.subtitles = o.subtitles;
  if (o.audioLangs?.length) s.audioLangs = o.audioLangs;
  return s;
}
