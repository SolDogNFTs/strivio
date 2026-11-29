import type { Variant } from "@flow-ext/types";

const attrs = (line: string) =>
  Object.fromEntries([...line.matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)].map((m) => [m[1], m[2].replace(/^"|"$/g, "")]));

export function variants(text: string, baseUrl: string): Variant[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const audio = new Map<string, string[]>();
  for (const l of lines) {
    if (!l.startsWith("#EXT-X-MEDIA:")) continue;
    const a = attrs(l);
    if (a.TYPE === "AUDIO" && a["GROUP-ID"] && a.LANGUAGE) audio.set(a["GROUP-ID"], [...(audio.get(a["GROUP-ID"]) ?? []), a.LANGUAGE]);
  }
  const out: Variant[] = [];
  lines.forEach((l, i) => {
    if (!l.startsWith("#EXT-X-STREAM-INF:")) return;
    const uri = lines.slice(i + 1).find((n) => n && !n.startsWith("#"));
    if (!uri) return;
    const a = attrs(l);
    const v: Variant = { url: new URL(uri, baseUrl).href, audioLangs: audio.get(a.AUDIO) ?? [] };
    const h = a.RESOLUTION?.split("x")[1];
    if (h) v.height = Number(h);
    if (a.BANDWIDTH) v.bandwidth = Number(a.BANDWIDTH);
    if (a.CODECS) v.codecs = a.CODECS;
    out.push(v);
  });
  return out;
}
