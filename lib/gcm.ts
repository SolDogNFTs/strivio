// base64url(iv12 ‖ ct ‖ tag16) under an AES-256-GCM hex key.
export function gcmOpen(b64: string, keyHex: string): string {
  const hex = flow.base64.decode(b64, { outputEncoding: "hex" });
  return flow.crypto.aesDecrypt({ mode: "gcm", key: keyHex, keyEncoding: "hex", iv: hex.slice(0, 24), ivEncoding: "hex", data: hex.slice(24), inputEncoding: "hex" });
}
