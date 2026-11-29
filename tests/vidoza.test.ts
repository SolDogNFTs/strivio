import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, replay, testExtension } from "./shim/case.ts";

testExtension("extractors/vidoza");

// No live Vidoza embed was found on the scraped provider pages.
test("extractors/vidoza reads the <source> tag", async () => {
  const c = inlineCase("extractor", { url: "https://videzz.net/embed-abc.html", label: "Vidoza" }, [
    { method: "GET", url: "https://videzz.net/embed-abc.html", status: 200, headers: {}, text: `<video><source src="https://str1.vidoza.net/x/v.mp4" type="video/mp4"></video>` },
  ]);
  assert.deepEqual(await replay(await loadExtension("extractors/vidoza"), readManifest("extractors/vidoza"), c), [
    { url: "https://str1.vidoza.net/x/v.mp4", kind: "mp4", label: "Vidoza" },
  ]);
});
