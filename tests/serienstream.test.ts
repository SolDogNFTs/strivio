import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, replay, testExtension } from "./shim/case.ts";

testExtension("providers/serienstream");

// The Turnstile-only gate tier isn't live right now, so it's pinned inline.
test("providers/serienstream reports a Turnstile-only gate as blocked", async () => {
  const page = (text: string) => ({ status: 200, headers: { "content-type": "text/html" }, text });
  const c = inlineCase(
    "provider",
    { kind: "episode", title: "Game of Thrones", season: 1, episode: 1 },
    [
      { method: "GET", url: "https://serienstream.to/suche?term=Game%20of%20Thrones&tab=shows", ...page(`<div class="search-results-list"><div class="card cover-card"><a href="/serie/game-of-thrones"></a><h6 class="show-title">Game of Thrones</h6></div></div>`) },
      { method: "GET", url: "https://serienstream.to/serie/game-of-thrones/staffel-1/episode-1", ...page(`<meta name="csrf-token" content="x"><div id="episode-redirect-gate-root" data-redirect-gate-tier="turnstile"></div><button class="link-box" data-play-url="/r?t=a"></button>`) },
    ],
    { expect: { error: "blocked" } },
  );
  const dir = "providers/serienstream";
  assert.deepEqual(await replay(await loadExtension(dir), readManifest(dir), c), c.expect);
});
