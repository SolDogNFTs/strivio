import type { Extractor } from "@flow-ext/types";
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Case, deterministic, inlineCase, mulberry32, replay, testManifest } from "./shim/case.ts";
import { createFlow, hostAllowed } from "./shim/flow.ts";
import { select, selectAll } from "./shim/html.ts";
import { variants } from "./shim/m3u8.ts";
import { unpack } from "./shim/unpack.ts";

const PACKER = "eval(function(p,a,c,k,e,d){e=function(c){return c};return p}";
const packed = (p: string, radix: number, words: string[]) =>
  `${PACKER}('${p}',${radix},${words.length},'${words.join("|")}'.split('|'),0,{}))`;

test("unpack decodes every blob and ignores the rest", () => {
  assert.equal(unpack(packed("0(\\'1\\')", 62, ["alert", "hello"])), "alert('hello')");
  const words = Array.from({ length: 40 }, (_, i) => `w${i}`);
  assert.equal(unpack(`x ${packed("a z", 36, words)} y ${packed("0", 10, ["b"])}`), "w10 w35\nb");
  assert.equal(unpack(packed("0 1", 10, ["", "kept"])), "0 kept");
  assert.equal(unpack("<html>no packer</html>"), "");
});

test("m3u8 variants resolve urls, heights and audio groups", () => {
  const text = [
    "#EXTM3U",
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",LANGUAGE="it",URI="it.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=1280x720,CODECS="avc1,mp4a",AUDIO="a"',
    "720/index.m3u8",
    "#EXT-X-STREAM-INF:BANDWIDTH=300000",
    "https://cdn.tld/low.m3u8",
  ].join("\n");
  assert.deepEqual(variants(text, "https://host.tld/hls/master.m3u8"), [
    { url: "https://host.tld/hls/720/index.m3u8", audioLangs: ["it"], height: 720, bandwidth: 800000, codecs: "avc1,mp4a" },
    { url: "https://cdn.tld/low.m3u8", audioLangs: [], bandwidth: 300000 },
  ]);
});

test("html select and selectAll", () => {
  const html = '<ul><li data-id="1">One</li><li>Two</li></ul><script>throw 1</script>';
  assert.deepEqual(select(html, "li"), ["One", "Two"]);
  assert.deepEqual(select(html, "li", { attr: "data-id" }), ["1"]);
  assert.deepEqual(select(html, "li[data-id]", { html: true }), ['<li data-id="1">One</li>']);
  assert.deepEqual(selectAll(html, "li")[0], { text: "One", html: '<li data-id="1">One</li>', attrs: { "data-id": "1" } });
  assert.throws(() => select(html, "li:contains(One)"));
});

test("hostAllowed matches exact hosts and *. subdomains", () => {
  assert.ok(hostAllowed("a.tld", ["a.tld"]));
  assert.ok(hostAllowed("x.cdn.tld", ["*.cdn.tld"]));
  assert.ok(!hostAllowed("cdn.tld", ["*.cdn.tld"]));
  assert.ok(!hostAllowed("evila.tld", ["a.tld"]));
});

const manifest = testManifest(["a.tld"], { languages: ["en"], config: { k: "manifest" } });

test("base64 handles url-safe, padding and binary", () => {
  const f = createFlow(manifest, {}, async () => assert.fail(), async () => assert.fail());
  assert.equal(f.base64.encode("\xff\xfe", { inputEncoding: "latin1", urlSafe: true }), "__4");
  assert.equal(f.base64.encode("ab", { pad: false }), "YWI");
  assert.equal(f.base64.decode("__4", { outputEncoding: "hex" }), "fffe");
  assert.equal(f.base64.decode("YWI"), "ab");
});

test("deterministic fixes Date and Math.random, then restores them", async () => {
  const r = mulberry32(1);
  const expected = [r(), r()];
  const got = await deterministic(1000, 1, async () => [Date.now(), new Date().getTime(), Math.random(), Math.random()]);
  assert.deepEqual(got, [1000, 1000, ...expected]);
  assert.notEqual(Date.now(), 1000);
});

const echo: Extractor = {
  async extract(src) {
    const a = await flow.fetch(src.url);
    const b = await flow.fetch(src.url, { method: "POST", body: { q: a.text } });
    if (b.status === 404) throw flow.error.notFound();
    return [{ url: b.text, kind: "mp4", label: flow.config("k")! }];
  },
};

const req = (method: string, text: string, status = 200, body?: string) => ({ method, url: "https://a.tld/x", body, status, headers: {}, text });
const baseCase = (requests: Case["requests"], extra: Partial<Case> = {}) => inlineCase("extractor", { url: "https://a.tld/x", label: "x" }, requests, extra);

test("replay matches method, url and body; config falls back to the manifest", async () => {
  const c = baseCase([req("GET", "hi"), req("POST", "https://a.tld/v.mp4", 200, "q=hi")], { config: {} });
  assert.deepEqual(await replay(echo, manifest, c), [{ url: "https://a.tld/v.mp4", kind: "mp4", label: "manifest" }]);
});

test("replay maps flow errors, and fails on unmatched or unused requests", async () => {
  assert.deepEqual(await replay(echo, manifest, baseCase([req("GET", "hi"), req("POST", "", 404, "q=hi")])), { error: "notFound" });
  await assert.rejects(replay(echo, manifest, baseCase([req("GET", "hi"), req("POST", "", 200, "q=other")])), /unrecorded request/);
  await assert.rejects(
    replay(echo, manifest, baseCase([req("GET", "hi"), req("POST", "u", 200, "q=hi"), req("GET", "extra")])),
    /never requested/,
  );
});

test("replay fails on an unrecorded call even when the extension catches it", async () => {
  const swallow: Extractor = {
    async extract(src) {
      await flow.fetch(src.url).catch(() => null);
      return [];
    },
  };
  await assert.rejects(replay(swallow, manifest, baseCase([])), /unrecorded calls/);
});
