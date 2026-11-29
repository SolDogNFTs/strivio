import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, type RecordedRequest, replay, testExtension } from "./shim/case.ts";

testExtension("extractors/jw");

const page = (url: string, text: string): RecordedRequest => ({ method: "GET", url, status: 200, headers: {}, text });
const run = async (requests: RecordedRequest[]) =>
  replay(await loadExtension("extractors/jw"), readManifest("extractors/jw"), inlineCase("extractor", { url: "https://hlswish.com/e/abc", label: "Hlswish" }, requests));
const expected = [{ url: "https://hlswish.com/stream/b/master.m3u8", kind: "hls", label: "Hlswish", headers: { Referer: "https://hlswish.com/", Origin: "https://hlswish.com" } }];

// No live StreamWish/VidHide page has been found to record yet; this pins the hlsN rule (highest N wins, relative paths resolve).
test("extractors/jw prefers the highest hlsN and resolves relative paths", async () => {
  const text = `<script>var links={"hls2":"https://cdn.tld/a/master.m3u8","hls4":"/stream/b/master.m3u8"};</script>`;
  assert.deepEqual(await run([page("https://hlswish.com/e/abc", text)]), expected);
});

test("extractors/jw follows same-host redirects but not plain-http hops elsewhere", async () => {
  assert.deepEqual(
    await run([page("https://hlswish.com/e/abc", `<script>location.replace("/e/real")</script>`), page("https://hlswish.com/e/real", `<script>var l={"hls2":"/stream/b/master.m3u8"};</script>`)]),
    expected,
  );
  assert.deepEqual(await run([page("https://hlswish.com/e/abc", `<script>location.href = "http://other.tld/e/abc"</script>`)]), { error: "notFound" });
});

// Live Vidmoly pages embed the client IP/ASN in packed JS, so the domain rewrite is pinned inline.
test("extractors/jw moves vidmoly links to the configured player domain", async () => {
  const page = `<script>jwplayer().setup({sources: [{file:"https://cdn.tld/hls2/x/master.m3u8"}]});</script>`;
  const c = inlineCase("extractor", { url: "https://vidmoly.net/embed-abc.html", label: "Vidmoly" }, [
    { method: "GET", url: "https://vidmoly.biz/embed-abc.html", status: 200, headers: {}, text: page },
  ]);
  const got = (await replay(await loadExtension("extractors/jw"), readManifest("extractors/jw"), c)) as Array<{ url: string }>;
  assert.equal(got[0].url, "https://cdn.tld/hls2/x/master.m3u8");
});
