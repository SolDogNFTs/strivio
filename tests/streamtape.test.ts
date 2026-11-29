import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, replay, testExtension } from "./shim/case.ts";

testExtension("extractors/streamtape");

// No live Streamtape embed was found on the scraped provider pages, and live botlinks carry the client IP.
test("extractors/streamtape decodes the botlink and reads the get_video redirect", async () => {
  const page = `<script>document.getElementById('botlink').innerHTML = '//streamtape.com/get_video?id=abc&expires=9&ip=IP&token=' + ('xcdtok123').substring(1).substring(2);</script>`;
  const c = inlineCase("extractor", { url: "https://streamtape.com/e/abc", label: "Streamtape" }, [
    { method: "GET", url: "https://streamtape.com/e/abc", status: 200, headers: {}, text: page },
    {
      method: "GET",
      url: "https://streamtape.com/get_video?id=abc&expires=9&ip=IP&token=tok123&stream=1",
      status: 302,
      headers: { location: "https://x.tapecontent.net/radosgw/abc/v.mp4?stream=1" },
      text: "",
    },
  ]);
  assert.deepEqual(await replay(await loadExtension("extractors/streamtape"), readManifest("extractors/streamtape"), c), [
    { url: "https://x.tapecontent.net/radosgw/abc/v.mp4?stream=1", kind: "mp4", label: "Streamtape" },
  ]);
});
