import assert from "node:assert/strict";
import { test } from "node:test";
import { dleSearch } from "../lib/dle.ts";
import { testManifest } from "./shim/case.ts";
import { createFlow, type Req } from "./shim/flow.ts";

const manifest = testManifest(["a.tld"], { kind: "provider" });

test("dle.dleSearch posts the DLE search form and returns the page", async () => {
  const seen: Req[] = [];
  (globalThis as { flow?: unknown }).flow = createFlow(manifest, {}, async (r) => {
    seen.push(r);
    return { status: 200, url: r.url, headers: {}, setCookies: [], text: "<div id=dle-content></div>" };
  }, async () => assert.fail());
  assert.equal(await dleSearch("https://a.tld", "Game of Thrones"), "<div id=dle-content></div>");
  assert.deepEqual(seen.map((r) => [r.method, r.url, r.body]), [["POST", "https://a.tld/index.php?do=search", "do=search&subaction=search&story=Game+of+Thrones"]]);
});

test("dle.dleSearch maps a challenge to blocked", async () => {
  (globalThis as { flow?: unknown }).flow = createFlow(manifest, {}, async (r) => ({ status: 403, url: r.url, headers: {}, setCookies: [], text: "" }), async () => assert.fail());
  await assert.rejects(dleSearch("https://a.tld", "x"), (e) => (e as { kind: string }).kind === "blocked");
});
