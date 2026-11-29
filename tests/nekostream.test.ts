import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Case, testExtension } from "./shim/case.ts";

testExtension("extractors/nekostream");

test("extractors/nekostream fallbacks map to the mirror CDNs", () => {
  const c: Case = JSON.parse(readFileSync(new URL("fixtures/nekostream/tcdn-megaplay.json", import.meta.url), "utf8"));
  const rules = (c.expect as Array<{ playback: { fallbacks: Array<{ match: string; replace: string }> } }>)[0].playback.fallbacks;
  const apply = (url: string) => {
    const r = rules.find((f) => new RegExp(f.match).test(url));
    return r && url.replace(new RegExp(r.match), r.replace);
  };
  assert.equal(apply("https://fetch.nexabloom.top/anime/a/b/master.m3u8?t=1"), "https://megap.mikora.top/a/b/master.m3u8?t=1");
  assert.equal(apply("https://p19-x.tiktokcdn.com/p/a.image?lk=1"), "https://yoot.akirax.buzz/p/a.image?lk=1&domain=p19-x.tiktokcdn.com");
  assert.equal(apply("https://p19-x.tiktokcdn.com/p/a.image"), "https://yoot.akirax.buzz/p/a.image?domain=p19-x.tiktokcdn.com");
});
