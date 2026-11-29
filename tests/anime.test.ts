import type { Media } from "@flow-ext/types";
import assert from "node:assert/strict";
import { test } from "node:test";
import { animeQueries, findDubs, itaDub, memo, pickCour } from "../lib/anime.ts";

const aot = (absoluteEpisode: number): Media => ({
  kind: "episode",
  title: "Attack on Titan",
  year: 2013,
  season: 2,
  episode: 1,
  absoluteEpisode,
  titles: [{ lang: "ja-Latn", title: "Shingeki no Kyojin" }],
});
const tv = (title: string, year: number, episodes: number) => ({ titles: [title], year, type: "tv", kind: "episode" as const, episodes });
// Site order, as AnimeUnity returns it.
const entries = [
  tv("Attack on Titan: The Final Season", 2020, 16),
  tv("Attack on Titan 3 Part 2", 2019, 10),
  tv("Attack on Titan", 2013, 25),
  { ...tv("Attack on Titan OVA", 2013, 3), type: "ova" },
  tv("Attack on Titan 2", 2017, 12),
  tv("Attack on Titan 3", 2018, 12),
  tv("Fullmetal Alchemist", 2009, 64),
];
const pick = async (abs: number) => {
  const r = await pickCour(aot(abs), entries, (e) => e.episodes);
  return r && [r.entry.titles[0], r.episode];
};

test("anime.animeQueries puts romaji first and skips non-Latin titles", () => {
  const m: Media = { kind: "episode", title: "Frieren: Beyond Journey's End", titles: [{ lang: "ja", title: "葬送のフリーレン" }, { lang: "ja-Latn", title: "Sousou no Frieren" }, { lang: "it", title: "Frieren: Beyond Journey's End" }] };
  assert.deepEqual(animeQueries(m), ["Sousou no Frieren", "Frieren: Beyond Journey's End"]);
});

test("anime.itaDub splits the Italian dub suffix", () => {
  assert.deepEqual(itaDub("L'attacco dei Giganti 2 (ITA)"), { title: "L'attacco dei Giganti 2", dub: true });
  assert.deepEqual(itaDub("L'attacco dei Giganti 2"), { title: "L'attacco dei Giganti 2", dub: false });
});

test("anime.pickCour walks the absolute episode through the cours in natural title order", async () => {
  assert.deepEqual(await pick(1), ["Attack on Titan", 1]);
  assert.deepEqual(await pick(26), ["Attack on Titan 2", 1]);
  assert.deepEqual(await pick(50), ["Attack on Titan 3 Part 2", 1]);
  assert.deepEqual(await pick(60), ["Attack on Titan: The Final Season", 1]);
  // The last cour takes the rest (still airing, or the site's count is behind).
  assert.deepEqual(await pick(100), ["Attack on Titan: The Final Season", 41]);
});

test("anime.pickCour starts at the best match and gives movies episode 1", async () => {
  const sequel = { ...aot(1), title: "Attack on Titan 2", year: 2017, titles: [] };
  assert.deepEqual((await pickCour(sequel, entries, (e) => e.episodes))?.entry.titles[0], "Attack on Titan 2");
  const movie: Media = { kind: "movie", title: "Attack on Titan: Wings of Freedom", year: 2015 };
  const films = [{ titles: ["Attack on Titan: Wings of Freedom"], year: 2015, type: "movie", kind: "movie" as const }];
  assert.deepEqual(await pickCour(movie, films, () => assert.fail()), { entry: films[0], episode: 1 });
  assert.equal(await pickCour(aot(1), [entries[6]], (e) => e.episodes), undefined);
});

test("anime: pickCour takes the exact AniList entry and episode when the host knows them", async () => {
  const entries = [
    { titles: ["Shingeki no Kyojin"], type: "tv", year: 2013, anilist: 16498 },
    { titles: ["Shingeki no Kyojin: Junior High"], type: "tv", year: 2015, anilist: 21281 },
    { titles: ["Shingeki no Kyojin: The Final Season"], type: "tv", year: 2020, anilist: 110277 },
  ];
  const media = { kind: "episode" as const, title: "Attack on Titan", year: 2013, season: 4, episode: 1, absoluteEpisode: 60, anilist: 110277, anilistEpisode: 1 };
  assert.deepEqual(await pickCour(media, entries, () => 25), { entry: entries[2], episode: 1 });
});

test("anime.findDubs keeps each dub's cour from the first query that matches any", async () => {
  const queries: string[] = [];
  const search = async (q: string) => {
    queries.push(q);
    return q === "Attack on Titan" ? [{ ...entries[2], dub: false }, { ...entries[2], dub: true }, { ...entries[4], dub: true }] : [];
  };
  const found = await findDubs(aot(26), search, [false, true], (e) => e.episodes);
  assert.deepEqual(queries, ["Shingeki no Kyojin", "Attack on Titan"]);
  assert.deepEqual(found.map((f) => [f.entry.titles[0], f.entry.dub, f.episode]), [["Attack on Titan", false, 26], ["Attack on Titan 2", true, 1]]);
  assert.deepEqual(await findDubs(aot(1), async () => [], [false], () => 1), []);
});

test("anime.memo loads each key once", async () => {
  let loads = 0;
  const page = memo(async (k) => `${k}${++loads}`);
  assert.deepEqual([await page("a"), await page("a"), await page("b")], ["a1", "a1", "b2"]);
});
