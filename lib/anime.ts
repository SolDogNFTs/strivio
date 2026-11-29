import type { Media } from "@flow-ext/types";
import { type Candidate, pickBest } from "./title.ts";

// `type` is the site's format (tv, ova, movie…): a TV show's sequels are TV entries too. `anilist` when the site exposes it.
export type Cour = Candidate & { type: string; anilist?: number };

// Romaji first (what anime sites index), then the TMDB title and the other Latin-script titles.
export function animeQueries(media: Media): string[] {
  const titles = media.titles ?? [];
  const romaji = titles.filter((t) => t.lang.endsWith("-Latn")).map((t) => t.title);
  return [...new Set([...romaji, media.title, ...titles.map((t) => t.title)])].filter((t) => /[a-z]/i.test(t));
}

// AnimeSaturn and AnimeWorld list the Italian dub as its own entry, "<title> (ITA)".
const ITA = /\s*\(ITA\)\s*$/i;
export const itaDub = (title: string) => ({ title: title.replace(ITA, ""), dub: ITA.test(title) });

const natural = (s: string) => s.toLowerCase().replace(/\d+/g, (d) => d.padStart(6, "0"));

// Cour-split sites list each cour as its own entry numbered from 1. The best match is season 1; its sequels are the
// same-type entries that still match with the year ignored, after it in natural title order ("X" < "X 2" < "X 3 Part 2" <
// "X: The Final Season"). TMDB's absolute episode walks through their episode counts; the last entry takes the rest.
export async function pickCour<T extends Cour>(
  media: Media,
  entries: T[],
  count: (e: T) => number | Promise<number>,
): Promise<{ entry: T; episode: number } | undefined> {
  const exact = media.anilist && entries.find((e) => e.anilist === media.anilist);
  if (exact) return { entry: exact, episode: media.anilistEpisode ?? media.episode ?? 1 };
  const base = pickBest(media, entries);
  if (!base || media.kind === "movie") return base && { entry: base, episode: 1 };
  const yearless = { ...media, year: undefined };
  const family = entries
    .filter((e) => e === base || (e.type === base.type && pickBest(yearless, [e])))
    .sort((a, b) => (natural(a.titles[0]) < natural(b.titles[0]) ? -1 : 1));
  const cours = family.slice(family.indexOf(base));
  let episode = media.absoluteEpisode ?? media.episode ?? 1;
  for (const entry of cours) {
    const n = await count(entry);
    if (episode <= n || entry === cours[cours.length - 1]) return { entry, episode };
    episode -= n;
  }
  return undefined;
}

// Sites that list each dub as its own entry: per query, the cour of every dub that matches; the first query with any wins.
export async function findDubs<D, T extends Cour & { dub: D }>(
  media: Media,
  search: (q: string) => Promise<T[]>,
  dubs: D[],
  count: (e: T) => number | Promise<number>,
): Promise<Array<{ entry: T; episode: number }>> {
  for (const q of animeQueries(media)) {
    const entries = await search(q);
    const found = [];
    for (const dub of dubs) {
      const hit = await pickCour(media, entries.filter((e) => e.dub === dub), count);
      if (hit) found.push(hit);
    }
    if (found.length) return found;
  }
  return [];
}

// One load per key; entry pages serve both the episode count and the episode link.
export function memo<T>(load: (key: string) => Promise<T>): (key: string) => Promise<T> {
  const cache = new Map<string, Promise<T>>();
  return (key) => cache.get(key) ?? cache.set(key, load(key)).get(key)!;
}
