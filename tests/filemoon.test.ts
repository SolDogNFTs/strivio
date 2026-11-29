import assert from "node:assert/strict";
import { createCipheriv } from "node:crypto";
import { test } from "node:test";
import { inlineCase, loadExtension, readManifest, replay, testExtension } from "./shim/case.ts";
import { pow } from "./shim/twins.ts";

testExtension("extractors/filemoon");

const ok = (method: string, url: string, text: unknown, body?: unknown, matchBody?: boolean) => ({
  method, url, status: 200, headers: {}, text: JSON.stringify(text),
  ...(body !== undefined && { body: JSON.stringify(body) }), ...(matchBody === false && { matchBody }),
});
const input = { url: "https://bysewihe.com/e/abc", label: "Filemoon" };

// Live playback URLs embed the client IP prefix and ASN, so the success path is pinned with a built payload.
test("extractors/filemoon passes attest + byse PoW and decrypts the playback", async () => {
  const parts = Array.from({ length: 30 }, (_, i) => Buffer.alloc(16, i + 1));
  const key = Buffer.concat([parts[2], parts[27]]); // version 3 → parts 3 and 28
  const iv = Buffer.alloc(12, 9);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const payload = Buffer.concat([c.update(JSON.stringify({ sources: [{ url: "https://cdn.tld/x/master.m3u8" }] })), c.final(), c.getAuthTag()]);
  const play = "https://frame.tld";
  const fp = { token: "tok", viewer_id: "v1", device_id: "d1", confidence: 0.5 };
  const solution = pow({ algo: "byse", prefix: "pn:", target: { leadingZeroBits: 4 }, max: 1000 })!;
  const kase = inlineCase("extractor", input, [
    ok("GET", "https://bysewihe.com/api/videos/abc/embed/details", { embed_frame_url: `${play}/f/abc` }),
    ok("GET", "https://bysewihe.com/api/videos/abc/embed/settings", { captcha_required: true }),
    ok("POST", `${play}/api/videos/access/challenge`, { challenge_id: "c1", nonce: "n1" }, {}),
    ok("POST", `${play}/api/videos/access/attest`, { token: "tok", viewer_id: "v1", device_id: "d1", confidence: 0.5 }, {}, false),
    ok("POST", `${play}/api/videos/abc/embed/captcha`, { pow_nonce: "pn", pow_difficulty: 4, pow_token: "pt" }, { fingerprint: fp }),
    ok("POST", `${play}/api/videos/abc/embed/captcha/verify`, { status: "ok", token: "cap" }, { pow_token: "pt", solution: String(solution), fingerprint: fp }),
    ok("POST", `${play}/api/videos/abc/embed/playback`, {
      playback: { iv: iv.toString("base64url"), payload: payload.toString("base64url"), key_parts: parts.map((p) => p.toString("base64url")), version: "3" },
    }, { fingerprint: fp }),
  ]);
  const m = readManifest("extractors/filemoon");
  m.permissions.hosts.push("frame.tld");
  assert.deepEqual(await replay(await loadExtension("extractors/filemoon"), m, kase), [
    { url: "https://cdn.tld/x/master.m3u8", kind: "hls", label: "Filemoon", headers: { Referer: `${play}/f/abc`, Origin: play } },
  ]);
});

test("extractors/filemoon rejects a non-https embed_frame_url", async () => {
  for (const frame of ["http://frame.tld/f/abc", "not a url"]) {
    const kase = inlineCase("extractor", input, [ok("GET", "https://bysewihe.com/api/videos/abc/embed/details", { embed_frame_url: frame })]);
    assert.deepEqual(await replay(await loadExtension("extractors/filemoon"), readManifest("extractors/filemoon"), kase), { error: "parse" });
  }
});
