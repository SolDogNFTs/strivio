import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, replay, testExtension } from "./shim/case.ts";

testExtension("providers/frenchstream");

// The anti-robot page isn't served to the recorder's fetch, so the cookie retry is pinned inline.
test("providers/frenchstream repeats a gated request with the script cookie", async () => {
  const gate = `<script>document.cookie="fsschal=k7x2m9q4v3b8; path=/";</script>`;
  const search = "https://fs012.lol/engine/ajax/search.php";
  const body = "query=Matrix&page=1";
  const api = "https://fs012.lol/engine/ajax/film_api.php?id=9841";
  const c = inlineCase(
    "provider",
    { kind: "movie", title: "Matrix", year: 1999 },
    [
      { method: "POST", url: search, body, status: 200, headers: {}, text: gate },
      { method: "POST", url: search, body, status: 200, headers: {}, text: `<div class='search-item' onclick="location.href='/9841-matrix.html'"><div class='search-title'>Matrix (1999)</div></div>` },
      { method: "GET", url: api, status: 200, headers: {}, text: gate },
      { method: "GET", url: api, status: 200, headers: {}, text: JSON.stringify({ players: { voe: { vostfr: "https://voe.sx/e/a", default: "netu-id" } } }) },
    ],
    { expect: [{ url: "https://voe.sx/e/a", label: "Voe (VOSTFR)", headers: { Referer: "https://fs012.lol/" }, subLangs: ["fr"] }] },
  );
  const dir = "providers/frenchstream";
  assert.deepEqual(await replay(await loadExtension(dir), readManifest(dir), c), c.expect);
});
