import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, replay, testExtension } from "./shim/case.ts";

testExtension("extractors/upzone");

// No public upzone.cc file link was found to record, so both page shapes are pinned inline.
const run = async (url: string, text: string) =>
  replay(await loadExtension("extractors/upzone"), readManifest("extractors/upzone"), inlineCase("extractor", { url, label: "Upzone" }, [{ method: "GET", url, status: 200, headers: {}, text }]));

test("extractors/upzone reads a jwplayer m3u8", async () => {
  const page = `<script>jwplayer("p").setup({"file": "/hls/abc/master.m3u8?t=1"});</script>`;
  assert.deepEqual(await run("https://upzone.cc/abc?reff=site.tld", page), [
    { url: "https://upzone.cc/hls/abc/master.m3u8?t=1", kind: "hls", label: "Upzone", headers: { Referer: "https://upzone.cc/", Origin: "https://upzone.cc" } },
  ]);
});

test("extractors/upzone hands an iframe to another host", async () => {
  assert.deepEqual(await run("https://upzone.cc/abc", `<iframe src="//voe.sx/e/xyz"></iframe>`), [{ url: "https://voe.sx/e/xyz", label: "Upzone" }]);
});
