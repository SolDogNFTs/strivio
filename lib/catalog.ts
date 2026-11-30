import type { CatalogItem, Section } from "@flow-ext/types";

// Drops empty values, so an item carries only what the site actually gave.
export function toItem(title: string, kind: CatalogItem["kind"], o: Omit<Partial<CatalogItem>, "title" | "kind"> = {}): CatalogItem {
  const item: CatalogItem = { title: title.trim(), kind };
  const alt = [...new Set(o.altTitles?.map((t) => t.trim()))].filter((t) => t && t !== item.title);
  for (const [k, v] of Object.entries({ ...o, altTitles: alt })) {
    const keep = Array.isArray(v) ? v.length > 0 : typeof v === "number" ? Number.isFinite(v) && v > 0 : typeof v === "string" ? v !== "" : false;
    if (keep) (item as Record<string, unknown>)[k] = v;
  }
  return item;
}

export const toSections = (list: Section[]): Section[] => list.filter((s) => s.items.length > 0);
