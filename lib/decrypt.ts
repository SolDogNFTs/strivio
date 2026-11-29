import { parseJson } from "./json.ts";

// Untrusted ciphertext: a failed decrypt or a non-JSON plaintext becomes flow.error.parse(what).
export function decryptJson<T>(decrypt: () => string, what: string): T {
  let plain: string;
  try {
    plain = decrypt();
  } catch {
    throw flow.error.parse(what);
  }
  return parseJson<T>(plain, what);
}
