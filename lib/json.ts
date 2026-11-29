// Untrusted JSON: a parse failure becomes flow.error.parse(what).
export function parseJson<T>(text: string, what: string): T {
  try {
    return JSON.parse(text);
  } catch {
    throw flow.error.parse(what);
  }
}
