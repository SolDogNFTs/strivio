import type { FetchResponse } from "@flow-ext/types";
import assert from "node:assert/strict";
import { test } from "node:test";
import { audioHints } from "../lib/audio.ts";
import { toItem, toSections } from "../lib/catalog.ts";
import { get } from "../lib/http.ts";
import { gcmOpen } from "../lib/gcm.ts";
import { pageProps } from "../lib/inertia.ts";
import { list, num, parseJson, str } from "../lib/json.ts";
import { fulfilled, stringHeaders, tmdbPath } from "../lib/media.ts";
import { base64Link, capitalize, hostLabel, uniqueBy, webUrl } from "../lib/sources.ts";
import { toStream } from "../lib/streams.ts";
import { langCode } from "../lib/lang.ts";
import { toSubtitle } from "../lib/subs.ts";
import { embedSource, findPostId } from "../lib/wpapi.ts";
import { xorBase64 } from "../lib/xor.ts";
import { testManifest } from "./shim/case.ts";
import { createFlow } from "./shim/flow.ts";

const manifest = testManifest(["a.tld"]);
const respond = (status: number, text = "") => {
  (globalThis as { flow?: unknown }).flow = createFlow(manifest, {}, async (r): Promise<FetchResponse> => ({ status, url: r.url, headers: {}, setCookies: [], text }), async () => assert.fail());
};
const flushed = () => new Promise((r) => setImmediate(r));
const kindOf = (e: unknown) => (e as { kind: string }).kind;

test("http.get maps statuses and challenges to flow errors", async () => {
  for (const [status, text, kind] of [[404, "", "notFound"], [410, "", "notFound"], [403, "", "blocked"], [503, "", "blocked"], [200, "<title>Just a moment...</title>", "blocked"], [500, "", "network"]] as const) {
    respond(status, text);
    await assert.rejects(get("https://a.tld/"), (e) => kindOf(e) === kind);
  }
  respond(302, "moved");
  assert.equal((await get("https://a.tld/")).text, "moved");
});

test("streams.toStream picks the kind from the path and omits empty fields", () => {
  assert.deepEqual(toStream("https://c.tld/a/master.m3u8?t=1", { label: "x" }), { url: "https://c.tld/a/master.m3u8?t=1", kind: "hls", label: "x" });
  assert.equal(toStream("https://c.tld/v.mp4", { label: "x" }).kind, "mp4");
  assert.equal(toStream("https://c.tld/v.MKV", { label: "x" }).kind, "mp4");
  assert.equal(toStream("https://c.tld/m.mpd", { label: "x" }).kind, "dash");
  assert.equal(toStream("https://c.tld/get?id=1", { label: "x", kind: "mp4" }).kind, "mp4");
  assert.equal(toStream("https://c.tld/hls/x", { label: "x", subtitles: [] }).subtitles, undefined);
  assert.equal(toStream("https://c.tld/hls/x", { label: "x", audioLangs: [] }).audioLangs, undefined);
  assert.deepEqual(toStream("https://c.tld/hls/x", { label: "x", audioLangs: ["hi"] }).audioLangs, ["hi"]);
  assert.deepEqual(toStream("https://c.tld/v.mp4", { label: "x", height: 720, sizeBytes: 5 }), { url: "https://c.tld/v.mp4", kind: "mp4", label: "x", height: 720, sizeBytes: 5 });
  assert.equal("height" in toStream("https://c.tld/v.mp4", { label: "x", height: undefined }), false);
});

test("lang.langCode maps names, native names and ISO codes to BCP-47", () => {
  const cases: Array<[string, string | undefined]> = [
    ["Croatian", "hr"], ["Русский", "ru"], ["اَلْعَرَبِيَّةُ", "ar"], ["हिन्दी", "hi"], ["中文", "zh"], ["Español", "es"],
    ["eng", "en"], ["fre", "fr"], ["nob", "nb"], ["ita-forced", "it"], ["en-us", "en-US"], ["es-419", "es-419"],
    ["Brazilian", "pt-BR"], ["Portuguese (Brazil)", "pt-BR"], ["Spanish - Latin America", "es-419"], ["English [CC]", "en"],
    ["HD", undefined], ["Auto", undefined], ["t13", undefined], ["No subtitles", undefined],
  ];
  for (const [label, code] of cases) assert.equal(langCode(label), code, label);
});

test("subs.toSubtitle reads format, language and forced flags", () => {
  assert.deepEqual(toSubtitle("https://s.tld/a_spa.vtt", "Spanish"), { url: "https://s.tld/a_spa.vtt", format: "vtt", label: "Spanish", lang: "es" });
  assert.deepEqual(toSubtitle("https://s.tld/a.srt?x=1"), { url: "https://s.tld/a.srt?x=1", format: "srt" });
  assert.equal(toSubtitle("https://s.tld/a.ass", "Italiano (forzati)").forced, true);
  assert.equal(toSubtitle("https://s.tld/a.vtt", "Español Latino").lang, "es-419");
  assert.equal(toSubtitle("https://s.tld/a.vtt", "pt - Brasil").lang, "pt-BR");
  assert.equal(toSubtitle("https://s.tld/a.vtt", "Track 1").lang, undefined);
  assert.equal(toSubtitle("https://s.tld/a.vtt", "English", true).default, true);
});

test("json coercions keep only well-typed values", () => {
  assert.deepEqual([str("a"), str(1), str(null)], ["a", "", ""]);
  assert.deepEqual([num(3), num("12"), num("x"), num(Number.NaN), num(null)], [3, 12, undefined, undefined, undefined]);
  assert.deepEqual([list([1]), list(undefined), list("x" as unknown as number[])], [[1], [], []]);
});

test("catalog.toItem drops empty fields and duplicate titles; toSections drops empty rows", () => {
  assert.deepEqual(toItem(" One Piece ", "show", { altTitles: ["One Piece", "ワンピース", "ワンピース", ""], year: 0, anilist: 21, poster: "", episode: Number.NaN, audioLangs: [] }), {
    title: "One Piece",
    kind: "show",
    altTitles: ["ワンピース"],
    anilist: 21,
  });
  const row = { id: "a", title: "A", items: [toItem("X", "movie")] };
  assert.deepEqual(toSections([row, { id: "b", title: "B", items: [] }]), [row]);
});

test("json.parseJson maps bad JSON to flow.error.parse", () => {
  respond(200);
  assert.deepEqual(parseJson('{"a":1}', "x"), { a: 1 });
  assert.throws(() => parseJson("<html>", "what"), (e) => kindOf(e) === "parse");
});

test("wpapi.findPostId matches movies by title/year and episodes by season list", async () => {
  const posts = [
    { _id: 1, title: "Matrix recargado (2003)", type: "movies", release_date: "2003-05-15" },
    { _id: 2, title: "Matrix (1999)", type: "movies", release_date: "1999-03-31" },
    { _id: 3, title: "Juego de Tronos (2011)", type: "tvshows", release_date: "2011-04-17" },
  ];
  const season = async () => [{ _id: 9, title: "e", type: "episodes", season_number: 1, episode_number: 2 }];
  assert.equal(await findPostId({ kind: "movie", title: "The Matrix", year: 1999, titles: [{ lang: "es", title: "Matrix" }] }, async () => posts, season), 2);
  assert.equal(await findPostId({ kind: "episode", title: "Juego de Tronos", year: 2011, season: 1, episode: 2 }, async () => posts, season), 9);
  assert.equal(await findPostId({ kind: "episode", title: "Juego de Tronos", year: 2011, season: 1, episode: 3 }, async () => posts, season), undefined);
});

test("wpapi.embedSource maps language to audio or subtitle hints", () => {
  assert.deepEqual(embedSource({ url: "x", language: "Latino", quality: "HD" }, "https://h.tld/e/1", "https://b.tld"), {
    url: "https://h.tld/e/1", label: "h.tld | Latino | HD", headers: { Referer: "https://b.tld/" }, audioLangs: ["es-419"],
  });
  assert.deepEqual(embedSource({ url: "x", lang: "subtitulado" }, "https://h.tld/e/1", "https://b.tld").subLangs, ["es"]);
});

test("audio.audioHints reads Spanish server labels", () => {
  assert.deepEqual(audioHints("Opción 1 · Latino"), { audioLangs: ["es-419"] });
  assert.deepEqual(audioHints("[CAST] 1080p"), { audioLangs: ["es-ES"] });
  assert.deepEqual(audioHints("Subtitulado"), { subLangs: ["es"] });
  assert.deepEqual(audioHints("Server 2"), {});
});

test("xor.xorBase64 undoes a repeating-key XOR", () => {
  respond(200);
  const key = "k\u0141y";
  const plain = "currentSrc='https://x.tld/a.m3u8'";
  const enc = Buffer.from([...plain].map((c, i) => c.charCodeAt(0) ^ (key.charCodeAt(i % key.length) & 0xff))).toString("base64");
  assert.equal(xorBase64(enc, key), plain);
});

test("media helpers: tmdbPath, fulfilled, stringHeaders", async () => {
  respond(200);
  assert.equal(tmdbPath({ kind: "movie", tmdb: 603, title: "x" }), "movie/603");
  assert.equal(tmdbPath({ kind: "episode", tmdb: 1399, title: "x", season: 1, episode: 2 }), "tv/1399/1/2");
  assert.deepEqual(await fulfilled([Promise.resolve(1), Promise.reject(new Error("a")), Promise.resolve(3)]), [1, 3]);
  await assert.rejects(fulfilled([Promise.reject(new Error("first")), Promise.reject(new Error("second"))]), /first/);
  assert.deepEqual(stringHeaders({ Referer: "r", Connection: "c", n: 1, e: "" }, ["Connection"]), { Referer: "r" });
  assert.deepEqual(stringHeaders(null), {});
});

test("media.fulfilled stops waiting for hung servers at the cut-off", async (t) => {
  respond(200);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const hung = new Promise<number>(() => {});
  const first = fulfilled([hung, Promise.resolve(2)]);
  await flushed();
  t.mock.timers.tick(6000);
  assert.deepEqual(await first, [2]);
  let answer = (_: number) => {};
  const late = fulfilled([hung, new Promise<number>((r) => (answer = r))]);
  await flushed();
  t.mock.timers.tick(6000);
  answer(3);
  assert.deepEqual(await late, [3], "after the cut-off, the first to answer");
});

test("gcm.gcmOpen reads iv12 ‖ ct ‖ tag16", async () => {
  respond(200);
  const { createCipheriv } = await import("node:crypto");
  const key = Buffer.alloc(32, 7);
  const iv = Buffer.alloc(12, 1);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const blob = Buffer.concat([iv, c.update("hello"), c.final(), c.getAuthTag()]).toString("base64url");
  assert.equal(gcmOpen(blob, key.toString("hex")), "hello");
});

test("inertia.pageProps reads #app[data-page] props", () => {
  respond(200);
  const html = `<div id="app" data-page='${JSON.stringify({ props: { embedUrl: "https://v.tld/e/1" } })}'></div>`;
  assert.deepEqual(pageProps<{ embedUrl: string }>(html, "x"), { embedUrl: "https://v.tld/e/1" });
  assert.throws(() => pageProps("<p>no app</p>", "x"), (e) => kindOf(e) === "parse");
});

test("sources helpers: hostLabel, capitalize, uniqueBy, webUrl, base64Link", () => {
  respond(200);
  assert.equal(hostLabel("https://www.voe.sx/e/1"), "voe.sx");
  assert.equal(capitalize("voe"), "Voe");
  assert.deepEqual(uniqueBy([{ u: "a", n: 1 }, { u: "b", n: 2 }, { u: "a", n: 3 }], (x) => x.u), [{ u: "a", n: 1 }, { u: "b", n: 2 }]);
  assert.equal(webUrl("https://a.tld/x"), "https://a.tld/x");
  for (const bad of ["ftp://a.tld/", "https://", "/x", 1, undefined]) assert.equal(webUrl(bad), undefined);
  assert.equal(base64Link(Buffer.from(" https://a.tld/e/1\n").toString("base64")), "https://a.tld/e/1");
  assert.equal(base64Link(Buffer.from("javascript:x").toString("base64")), undefined);
  assert.equal(base64Link(), undefined);
});
