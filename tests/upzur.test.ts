import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, replay, testExtension } from "./shim/case.ts";

testExtension("extractors/upzur");

// No live UpZur video link turned up on the sites we scrape, so the page is built from the reference port.
test("extractors/upzur reverses and unescapes the player chunks", async () => {
  const url = "https://upzur.com/embed-abc.html";
  const tag = String.raw`<source src="https://cdn.tld/v/abc.mp4\x22 type="video/mp4">`;
  const chunks = [tag.slice(0, 20), tag.slice(20, 45), tag.slice(45)].reverse().map((s) => `"${s}"`).join(", ");
  const c = inlineCase("extractor", { url, label: "UpZur" }, [{ method: "GET", url, status: 200, headers: {}, text: `<script>var uHo4sc = [${chunks}];</script>` }]);
  assert.deepEqual(await replay(await loadExtension("extractors/upzur"), readManifest("extractors/upzur"), c), [
    { url: "https://cdn.tld/v/abc.mp4", kind: "mp4", label: "UpZur" },
  ]);
});
