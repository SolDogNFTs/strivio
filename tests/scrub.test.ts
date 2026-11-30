import assert from "node:assert/strict";
import { test } from "node:test";
import type { Case } from "./shim/case.ts";
import { scrub } from "./shim/scrub.ts";

const base = (requests: NonNullable<Case["requests"]>, expect: unknown): Case => ({
  format: 1,
  kind: "extractor",
  recorded: "2026-11-28",
  now: 0,
  seed: 1,
  input: {},
  requests,
  expect,
});

test("scrub replaces cookies, token params and JSON secrets everywhere, consistently", () => {
  const { case: c } = scrub(
    base(
      [
        {
          method: "GET",
          url: "https://a.tld/p",
          status: 200,
          headers: { "content-type": "text/html", server: "x", "set-cookie": "sid=abcdef123" },
          setCookies: ["sid=abcdef123; Path=/"],
          text: '{"token":"tok-secret-1","file":"https://cdn.tld/v.m3u8?sig=zz9988"}',
        },
        { method: "GET", url: "https://a.tld/v?token=tok-secret-1&id=keepme1", status: 200, headers: {}, text: "my ip 203.0.113.9" },
      ],
      [{ url: "https://cdn.tld/v.m3u8?sig=zz9988&t=only-in-expect" }],
    ),
    [],
    ["203.0.113.9"],
  );
  const json = JSON.stringify(c);
  for (const s of ["abcdef123", "tok-secret-1", "203.0.113.9"]) assert.ok(!json.includes(s), s);
  assert.ok(json.includes("only-in-expect"), "values that never appear in a response stay, or replay breaks");
  assert.ok(json.includes("keepme1"));
  assert.deepEqual(c.requests![0].headers, { "content-type": "text/html" });
  assert.equal(new URL(c.requests![1].url).searchParams.get("token"), JSON.parse(c.requests![0].text).token);
});

test("scrub leaves --keep names and short values alone", () => {
  const { case: c } = scrub(
    base([{ method: "GET", url: "https://a.tld/?key=sitekey123&hash=ab", status: 200, headers: {}, text: "" }], null),
    ["key"],
    [],
  );
  assert.equal(c.requests![0].url, "https://a.tld/?key=sitekey123&hash=ab");
});

test("scrub redacts quoted cookie values", () => {
  const { case: c } = scrub(
    base([{ method: "GET", url: "https://a.tld/", status: 200, headers: {}, setCookies: ['sid="abc123def"; Path=/'], text: "id abc123def" }], null),
    [],
    [],
  );
  assert.ok(!JSON.stringify(c).includes("abc123def"));
});

test("scrub keeps a response header named in --keep", () => {
  const { case: c } = scrub(base([{ method: "GET", url: "https://a.tld/", status: 200, headers: { "x-tracking": "enc", server: "s" }, text: "" }], null), ["x-tracking"], []);
  assert.deepEqual(c.requests![0].headers, { "x-tracking": "enc" });
});

test("scrub redacts secret params of URLs inside JSON answers", () => {
  const text = '{"stream":{"files":[{"url":"https://cdn.tld/v.mp4?sign=abc123def&id=42"}]}}';
  const { case: c } = scrub(base([{ method: "GET", url: "https://a.tld/api", status: 200, headers: {}, text }], []), [], []);
  assert.equal(c.requests![0].text, '{"stream":{"files":[{"url":"https://cdn.tld/v.mp4?sign=REDACTED_1&id=42"}]}}');
});
