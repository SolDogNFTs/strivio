import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, replay, testExtension } from "./shim/case.ts";

testExtension("extractors/sibnet");

// video.sibnet.ru answers 403 to the recording network (see the blocked fixture), so the player page is pinned inline.
const url = "https://video.sibnet.ru/shell.php?videoid=1";
const run = async (text: string) =>
  replay(await loadExtension("extractors/sibnet"), readManifest("extractors/sibnet"), inlineCase("extractor", { url, label: "Sibnet" }, [{ method: "GET", url, status: 200, headers: {}, text }]));

test("extractors/sibnet reads the relative player.src file", async () => {
  const page = `<script>var player = videojs("p"); player.src([{src: "/v/ab12/1.mp4", type: "video/mp4"}]);</script>`;
  assert.deepEqual(await run(page), [
    { url: "https://video.sibnet.ru/v/ab12/1.mp4", kind: "mp4", label: "Sibnet", headers: { Referer: "https://video.sibnet.ru/" } },
  ]);
});

test("extractors/sibnet without a player is notFound", async () => {
  assert.deepEqual(await run("<script>var x = 1;</script>"), { error: "notFound" });
});
