import assert from "node:assert/strict";
import { createCipheriv } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Case, inlineCase, loadExtension, readManifest, replay, testExtension } from "./shim/case.ts";

testExtension("extractors/nekostream");

// The recorder only records extract cases, and live tcdn playlists currently carry no /segment/ tokens; this pins the hook.
const hook = { key: "i?LMTAx0Q6,:}50U", iv: "W0;27ToaUpl_P%'c" };
const token = (url: string) => {
  const c = createCipheriv("aes-256-cbc", Buffer.from(hook.key.padEnd(32, "\0")), Buffer.from(hook.iv));
  return Buffer.concat([c.update(url), c.final()]).toString("base64url");
};

test("extractors/nekostream playlist decrypts segment tokens and repairs the scheme", async () => {
  const text = [
    "#EXTM3U",
    `#EXT-X-KEY:METHOD=AES-128,URI="/segment/${token("https://ncdn.imgnex.top/anime/a/key.bin")}"`,
    "#EXTINF:3.84,",
    `https://megaplay.buzz/segment/${token("httpsL/fetch.nexabloom.top/anime/a/seg-1.ts")}`,
    "#EXTINF:2.44,",
    "https://p16-ad-site-sign-sg.tiktokcdn.com/b.image?x=1",
    "#EXTINF:2.00,",
    "seg-3.ts",
    "",
  ].join("\n");
  const c = inlineCase("playlist", { url: "https://megaplay.buzz/v/index.m3u8", text, hook });
  assert.equal(
    await replay(await loadExtension("extractors/nekostream"), readManifest("extractors/nekostream"), c),
    [
      "#EXTM3U",
      '#EXT-X-KEY:METHOD=AES-128,URI="https://ncdn.imgnex.top/anime/a/key.bin"',
      "#EXTINF:3.84,",
      "https://fetch.nexabloom.top/anime/a/seg-1.ts",
      "#EXTINF:2.44,",
      "https://p16-ad-site-sign-sg.tiktokcdn.com/b.image?x=1",
      "#EXTINF:2.00,",
      "seg-3.ts",
      "",
    ].join("\n"),
  );
});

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
