import assert from "node:assert/strict";
import { createCipheriv, createHash } from "node:crypto";
import { test } from "node:test";
import { crypto } from "./shim/crypto.ts";

const key = "0123456789abcdef0123456789abcdef";
const iv = "abcdef9876543210";

test("aes cbc/ctr/ecb/gcm round-trip with encodings", () => {
  for (const mode of ["cbc", "ctr", "ecb", "gcm"] as const) {
    const ivFor = mode === "gcm" ? iv.slice(0, 12) : iv;
    const enc = crypto.aesEncrypt({ mode, key, iv: ivFor, data: "héllo", outputEncoding: "base64url" });
    assert.equal(crypto.aesDecrypt({ mode, key, iv: ivFor, data: enc, inputEncoding: "base64url" }), "héllo", mode);
  }
  const hexKey = Buffer.from(key).toString("hex");
  const ct = crypto.aesEncrypt({ mode: "cbc", key: hexKey, keyEncoding: "hex", iv, data: "x", outputEncoding: "hex" });
  assert.equal(crypto.aesDecrypt({ mode: "cbc", key, iv, data: ct, inputEncoding: "hex" }), "x");
});

test("aes gcm takes a separate tag and aad", () => {
  const c = createCipheriv("aes-256-gcm", Buffer.from(key), Buffer.from(iv.slice(0, 12)));
  c.setAAD(Buffer.from("meta"));
  const ct = Buffer.concat([c.update("secret"), c.final()]);
  const opts = { mode: "gcm" as const, key, iv: iv.slice(0, 12), data: ct.toString("base64"), tag: c.getAuthTag().toString("base64"), aad: "meta" };
  assert.equal(crypto.aesDecrypt(opts), "secret");
  assert.throws(() => crypto.aesDecrypt({ ...opts, aad: "other" }));
});

test("aes with EVP_BytesToKey reads the Salted__ header", () => {
  const salt = Buffer.from("0011223344556677", "hex");
  const pass = Buffer.from("pw");
  const d1 = createHash("md5").update(Buffer.concat([pass, salt])).digest();
  const d2 = createHash("md5").update(Buffer.concat([d1, pass, salt])).digest();
  const d3 = createHash("md5").update(Buffer.concat([d2, pass, salt])).digest();
  const c = createCipheriv("aes-256-cbc", Buffer.concat([d1, d2]), d3);
  const blob = Buffer.concat([Buffer.from("Salted__"), salt, c.update("{\"a\":1}"), c.final()]).toString("base64");
  assert.equal(crypto.aesDecrypt({ mode: "cbc", key: "", data: blob, kdf: { evpMd5: { pass: "pw" } } }), '{"a":1}');
});

test("hashes and hmac match known vectors", () => {
  assert.equal(crypto.md5("abc"), "900150983cd24fb0d6963f7d28e17f72");
  assert.equal(crypto.sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(crypto.sha256("abc", { outputEncoding: "base64" }), "ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=");
  assert.equal(
    crypto.hmacSha256("key", "The quick brown fox jumps over the lazy dog"),
    "f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8",
  );
});

test("ecdsaP256 signs with a handle and verifies as raw r‖s", async () => {
  const { createPublicKey, verify } = await import("node:crypto");
  const { privateKey, jwk } = crypto.ecdsaP256.generate();
  assert.equal(Buffer.from(jwk.x, "base64url").length, 32);
  const sig = crypto.ecdsaP256.sign(privateKey, "payload");
  assert.equal(Buffer.from(sig, "base64url").length, 64);
  const pub = createPublicKey({ key: jwk, format: "jwk" });
  assert.ok(verify("sha256", Buffer.from("payload"), { key: pub, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url")));
});

test("rc4 and secretbox take encodings", () => {
  const ct = crypto.rc4({ key: "Key", data: "Plaintext", outputEncoding: "hex" });
  assert.equal(ct, "bbf316e8d940af0ad3");
  assert.equal(crypto.rc4({ key: "Key", data: ct, inputEncoding: "hex", outputEncoding: "utf8" }), "Plaintext");
  assert.equal(Buffer.from(crypto.secretbox({ key: "k".repeat(32), nonce: "\0".repeat(24), data: "abc", nonceEncoding: "latin1" }), "base64").length, 19);
});
