import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { byse, pow, rc4, secretbox } from "./shim/twins.ts";

test("rc4 matches RFC 6229 (key 0102030405, first 16 bytes)", () => {
  assert.equal(rc4(Buffer.from("0102030405", "hex"), Buffer.alloc(16)).toString("hex"), "b2396305f03dc027ccc3524a0a1118a8");
});

test("secretbox matches libsodium's test/default/secretbox vector", () => {
  const key = Buffer.from("1b27556473e985d462cd51197a9a46c76009549eac6474f206c4ee0844f68389", "hex");
  const nonce = Buffer.from("69696ee955b62b73cd62bda875fc73d68219e0036b7a0b37", "hex");
  const m = Buffer.from(
    "be075fc53c81f2d5cf141316ebeb0c7b5228c52a4c62cbd44b66849b64244ffce5ecbaaf33bd751a1ac728d45e6c61296cdc3c01233561f41db66cce314adb310e3be8250c46f06dceea3a7fa1348057e2f6556ad6b1318a024a838f21af1fde048977eb48f59ffd4924ca1c60902e52f0a089bc76897040e082f937763848645e0705",
    "hex",
  );
  const expected =
    "f3ffc7703f9400e52a7dfb4b3d3305d98e993b9f48681273c29650ba32fc76ce48332ea7164d96a4476fb8c531a1186ac0dfc17c98dce87b4da7f011ec48c97271d2c20f9b928fe2270d6fb863d51738b48eeee314a7cc8ab932164548e526ae90224368517acfeabd6bb3732bc0e9da99832b61ca01b6de56244a9e88d5f9b37973f622a43d14a6599b1f654cb45a74e355a5";
  assert.equal(secretbox(key, nonce, m).toString("hex"), expected);
});

test("byse is deterministic, 32 bytes, and input-sensitive", () => {
  const a = byse(Buffer.from("abc", "latin1"));
  assert.equal(a.length, 32);
  assert.deepEqual(byse(Buffer.from("abc", "latin1")), a);
  assert.notDeepEqual(byse(Buffer.from("abd", "latin1")), a);
});

test("pow finds the first matching n, inclusive of max, else null", () => {
  const target = createHash("sha256").update("salt42").digest("hex");
  assert.equal(pow({ algo: "sha256", prefix: "salt", target: { equalsHex: target.toUpperCase() }, max: 42 }), 42);
  assert.equal(pow({ algo: "sha256", prefix: "salt", target: { equalsHex: target }, max: 41 }), null);
  const n = pow({ algo: "sha256", prefix: "x", target: { leadingZeroBits: 8 }, max: 5000 })!;
  assert.equal(createHash("sha256").update(`x${n}`).digest()[0], 0);
  assert.equal(typeof pow({ algo: "byse", prefix: "nonce:", target: { leadingZeroBits: 4 }, max: 500 }), "number");
});
