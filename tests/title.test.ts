import type { Media } from "@flow-ext/types";
import assert from "node:assert/strict";
import { test } from "node:test";
import { bothTitles, foldQuery, pickBest, score, searchTitles, titleYear } from "../lib/title.ts";

const movie = (title: string, year?: number, titles: string[] = []): Media => ({
  kind: "movie",
  title,
  year,
  titles: titles.map((t) => ({ lang: "xx", title: t })),
});

const cases: Array<[string, Media, string, number | undefined, boolean]> = [
  ["umlaut as ae", movie("Die Ärzte"), "Die Aerzte", undefined, true],
  ["umlaut as a", movie("Die Ärzte"), "Die Arzte", undefined, true],
  ["sharp s", movie("Straße der Wölfe"), "Strasse der Woelfe", undefined, true],
  ["prefix", movie("Avatar", 2009), "Avatar: Aufbruch nach Pandora", 2009, true],
  ["contains", movie("Matrix", 1999), "The Matrix", 1999, true],
  // de matched this; partial matches now need whole words.
  ["Up is not Upgrade", movie("Up", 2009), "Upgrade", 2018, false],
  ["accents", movie("Amélie", 2001), "Amelie", 2001, true],
  ["hyphen", movie("Spider-Man", 2002), "Spider Man", 2002, true],
  ["trailing year", movie("Coco", 2017), "Coco (2017)", 2017, true],
  ["subtitle colon", movie("El Padrino: Parte II", 1974), "El padrino parte II", 1974, true],
  ["sequel is a different film", movie("It", 2017), "It Chapter Two", 2019, false],
  ["pair stays apart by year", movie("Harry Potter y la piedra filosofal", 2001), "Harry Potter y la cámara secreta", 2002, false],
  ["ampersand", movie("Fast & Furious", 2009), "Fast and Furious", 2009, true],
  ["remake year", movie("Dune", 2021), "Dune", 1984, true],
  ["remake loses to exact year", movie("Dune", 2021), "Dune", 2021, true],
  ["dub tag", movie("Naruto"), "Naruto - Sub", undefined, true],
  ["original title", movie("Der Herr der Ringe", 2001, ["The Lord of the Rings: The Fellowship of the Ring"]), "The Lord of the Rings: The Fellowship of the Ring", 2001, true],
  // TmdbUtils read 2049 as the year; the year now only comes from Media.year.
  ["digits in title", movie("Blade Runner 2049", 2017), "Blade Runner 2049", 2017, true],
  ["lone word without year", movie("Avatar"), "Avatar: Aufbruch nach Pandora", undefined, false],
  ["prefix years apart is a sequel", movie("Shingeki no Kyojin", 2013), "Shingeki no Kyojin: The Final Season", 2020, false],
  ["unrelated", movie("Inception", 2010), "Interstellar", 2014, false],
  ["word order", movie("Lord of the Rings Return of the King", 2003), "Return of the King Lord of the Rings", 2003, true],
  ["year off by one still ok", movie("Oppenheimer", 2023), "Oppenheimer", 2022, true],
];

for (const [name, media, candidate, year, ok] of cases) {
  test(`title: ${name}`, () => assert.equal(pickBest(media, [{ titles: [candidate], year }]) !== undefined, ok, `score ${score(media, { titles: [candidate], year })}`));
}

test("title: type mismatch is rejected and ties keep site order", () => {
  assert.equal(pickBest(movie("Dark"), [{ titles: ["Dark"], kind: "episode" }]), undefined);
  const a = { titles: ["Dune"], year: 2021, id: 1 };
  const b = { titles: ["Dune"], year: 2021, id: 2 };
  assert.equal(pickBest(movie("Dune", 2021), [a, b])?.id, 1);
  assert.equal(pickBest(movie("Dune", 2021), [{ titles: ["Dune"], year: 1984, id: 3 }, a])?.id, 1);
});

test("title: searchTitles orders localized titles first; foldQuery strips accents and punctuation", () => {
  const m: Media = { kind: "movie", title: "The Matrix", titles: [{ lang: "de", title: "Matrix" }, { lang: "es-MX", title: "Matrix" }, { lang: "it", title: "The Matrix" }] };
  assert.deepEqual(searchTitles(m, "de"), ["Matrix", "The Matrix"]);
  assert.deepEqual(searchTitles(m, "fr"), ["The Matrix"]);
  assert.deepEqual(searchTitles(m), ["Matrix", "The Matrix"]);
  assert.equal(foldQuery("Kuruluş: Osman"), "Kurulus Osman");
});

test("title: bothTitles splits a parenthesised second title; titleYear splits a trailing year", () => {
  assert.deepEqual(bothTitles("Kuruluş Osman (Establecimiento: Osman)"), ["Kuruluş Osman", "Establecimiento: Osman"]);
  assert.deepEqual(bothTitles("Matrix"), ["Matrix"]);
  assert.deepEqual(titleYear("Matrix (1999)"), { titles: ["Matrix"], year: 1999 });
  assert.deepEqual(titleYear("Blade Runner 2049"), { titles: ["Blade Runner 2049"], year: undefined });
});
