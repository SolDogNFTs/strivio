import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, replay, testExtension } from "./shim/case.ts";

testExtension("providers/vidlove");

// s1–s8 run in the player page (G16c), which the Node recorder can't drive; this pins that path with one server answering.
test("providers/vidlove reads in-page API fetches next to Darkmatter", async () => {
  const api = { source: { url: "https://cdn.tld/p/master.m3u8" }, subtitles: [{ label: "English", file: "https://cdn.tld/en.vtt" }] };
  const c = inlineCase(
    "provider",
    { kind: "episode", tmdb: 1399, title: "Game of Thrones", season: 1, episode: 1 },
    [{ method: "GET", url: "https://punkflix.net/tv/1399/1/1.json", status: 200, headers: {}, text: JSON.stringify({ stream: { hls: "https://media.tld/a/index.m3u8" } }) }],
    {
      browser: [
        {
          url: "https://player.vidmario.net/",
          fetch: { url: "https://m.vidgold.vip/tv?id=1399&season=1&episode=1&mode=json&sources=s2&vh=1" },
          finalUrl: "https://player.vidmario.net/",
          html: "",
          cookies: [],
          fetched: { status: 200, text: JSON.stringify(api) },
        },
      ],
    },
  );
  const headers = { Referer: "https://player.vidmario.net/", Origin: "https://player.vidmario.net" };
  assert.deepEqual(await replay(await loadExtension("providers/vidlove"), readManifest("providers/vidlove"), c), [
    { url: "https://media.tld/a/index.m3u8", kind: "hls", label: "Vidlove Darkmatter", headers },
    {
      url: "https://cdn.tld/p/master.m3u8",
      kind: "hls",
      label: "Vidlove Fermat",
      headers,
      subtitles: [{ url: "https://cdn.tld/en.vtt", format: "vtt", label: "English", lang: "en" }],
    },
  ]);
});
