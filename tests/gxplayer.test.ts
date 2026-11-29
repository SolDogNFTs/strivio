import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, replay, testExtension } from "./shim/case.ts";

testExtension("extractors/gxplayer");

// No live GxPlayer link turned up on the sites we scrape, so the player page is built from the reference port.
test("extractors/gxplayer builds the playlist URL from `var video`", async () => {
  const url = "https://watch.gxplayer.xyz/watch?v=abc";
  const text = `<script>var video = {"id":"42","uid":"u1","md5":"m5","status":"1"};</script>`;
  const c = inlineCase("extractor", { url, label: "GxPlayer" }, [{ method: "GET", url, status: 200, headers: {}, text }]);
  assert.deepEqual(await replay(await loadExtension("extractors/gxplayer"), readManifest("extractors/gxplayer"), c), [
    { url: "https://watch.gxplayer.xyz/m3u8/u1/m5/master.txt?s=1&id=42&cache=1", kind: "hls", label: "GxPlayer", headers: { Referer: "https://watch.gxplayer.xyz/" } },
  ]);
});
