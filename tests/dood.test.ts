import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, replay, testExtension } from "./shim/case.ts";

testExtension("extractors/dood");

// Every Dood mirror answers this client with a Cloudflare challenge, so the pass_md5 flow is pinned synthetically.
test("extractors/dood builds the pass_md5 URL and keeps the session cookie", async () => {
  const page = `<script>$.get('/pass_md5/123-45/abc', function(data){ return data + makePlay(); });
function makePlay(){ return a + "?token=tok123&expiry=" + Date.now(); }</script>`;
  const c = inlineCase(
    "extractor",
    { url: "https://dood.to/d/abc", label: "Dood" },
    [
      { method: "GET", url: "https://dood.to/e/abc", url_final: "https://playmogo.com/e/abc", status: 200, headers: {}, setCookies: ["lang=1; path=/"], text: page },
      { method: "GET", url: "https://playmogo.com/pass_md5/123-45/abc", status: 200, headers: {}, text: "https://cdn.tld/u/abc~\n" },
    ],
    { now: 1000 },
  );
  const [s] = (await replay(await loadExtension("extractors/dood"), readManifest("extractors/dood"), c)) as Array<{ url: string }>;
  assert.match(s.url, /^https:\/\/cdn\.tld\/u\/abc~[A-Za-z0-9]{10}\?token=tok123&expiry=1000$/);
  assert.deepEqual({ ...s, url: "" }, {
    url: "",
    kind: "mp4",
    label: "Dood",
    headers: { Referer: "https://playmogo.com/e/abc", Origin: "https://playmogo.com", Cookie: "lang=1" },
  });
});

test("extractors/dood passes the Cloudflare challenge with the hidden browser", async () => {
  const challenge = "<title>Just a moment...</title>";
  const page = "<video></video><script>$.get('/pass_md5/9-8/xyz')</script>";
  const c = inlineCase(
    "extractor",
    { url: "https://dood.to/e/xyz", label: "Dood" },
    [
      { method: "GET", url: "https://dood.to/e/xyz", status: 403, headers: {}, text: challenge },
      { method: "GET", url: "https://playmogo.com/pass_md5/9-8/xyz", status: 200, headers: {}, text: "https://cdn.tld/plain.mp4" },
    ],
    { browser: [{ url: "https://dood.to/e/xyz", waitForSelector: "video, iframe", finalUrl: "https://playmogo.com/e/xyz", html: page, cookies: ["cf_clearance=x"] }] },
  );
  const [s] = (await replay(await loadExtension("extractors/dood"), readManifest("extractors/dood"), c)) as Array<{ url: string }>;
  assert.equal(s.url, "https://cdn.tld/plain.mp4");
});
