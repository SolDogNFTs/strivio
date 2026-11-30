// Untrusted JSON: a parse failure becomes flow.error.parse(what).
export function parseJson<T>(text: string, what: string): T {
  try {
    return JSON.parse(text);
  } catch {
    throw flow.error.parse(what);
  }
}

// Coercions for untrusted JSON fields.
export const str = (v: unknown): string => (typeof v === "string" ? v : "");
export const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : Number(str(v)) || undefined);
export const list = <T>(v: T[] | null | undefined): T[] => (Array.isArray(v) ? v : []);
