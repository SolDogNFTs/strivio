import type { Media } from "@flow-ext/types";

// The common TMDB embed path: movie/<id> or tv/<id>/<season>/<episode>.
export const tmdbPath = (m: Media): string => (m.kind === "movie" ? `movie/${m.tmdb}` : `tv/${m.tmdb}/${m.season}/${m.episode}`);

// Runs every server in parallel and keeps the ones that answered; if none did, rethrows the first failure.
export async function fulfilled<T>(tasks: Array<Promise<T>>): Promise<T[]> {
  const results = await Promise.allSettled(tasks);
  const ok = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  if (!ok.length && results.length) throw (results[0] as PromiseRejectedResult).reason;
  return ok;
}

// String-valued, non-empty entries of an untrusted header object.
export const stringHeaders = (h: unknown, drop: string[] = []): Record<string, string> =>
  Object.fromEntries(
    Object.entries(h && typeof h === "object" ? h : {}).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== "" && !drop.includes(e[0])),
  );
