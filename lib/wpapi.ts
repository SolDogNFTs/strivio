// The JSON post/player API shared by Cuevana and Fanpelis (same WordPress theme, different paths).
import type { Media, Source } from "@flow-ext/types";
import { audioHints } from "./audio.ts";
import { pickBest, searchTitles } from "./title.ts";

export type Post = { _id: number; title: string; original_title?: string; type: string; release_date?: string; season_number?: number; episode_number?: number };
export type Embed = { url: string; server?: string; language?: string; lang?: string; quality?: string; subtitle?: boolean };

// Search each title, match, then (episodes) pick the episode post from the show's season list.
export async function findPostId(
  media: Media,
  search: (q: string) => Promise<Post[]>,
  season: (showId: number) => Promise<Post[]>,
): Promise<number | undefined> {
  for (const q of searchTitles(media)) {
    const hit = pickBest(
      media,
      (await search(q)).map((p) => ({
        ...p,
        titles: [p.title, p.original_title ?? ""].filter(Boolean),
        year: Number(p.release_date?.slice(0, 4)) || undefined,
        kind: (p.type === "movies" ? "movie" : "episode") as Media["kind"],
      })),
    );
    if (!hit) continue;
    if (media.kind === "movie") return hit._id;
    return (await season(hit._id)).find((p) => p.season_number === media.season && p.episode_number === media.episode)?._id;
  }
}

export function embedSource(e: Embed, url: string, base: string): Source {
  const language = e.language ?? e.lang ?? "";
  const label = [e.server ?? new URL(url).hostname, language, e.quality].filter(Boolean).join(" | ");
  return { url, label, headers: { Referer: `${base}/` }, ...(e.subtitle ? { subLangs: ["es"] } : audioHints(language)) };
}
