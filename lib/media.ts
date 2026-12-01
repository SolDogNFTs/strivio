import type { Media } from "@flow-ext/types";

// The common TMDB embed path: movie/<id> or tv/<id>/<season>/<episode>.
export const tmdbPath = (m: Media): string => (m.kind === "movie" ? `movie/${m.tmdb}` : `tv/${m.tmdb}/${m.season}/${m.episode}`);

// Under the host's 10 s call deadline, so servers that answered aren't lost to one that hangs.
const CUTOFF_MS = 6000;

// Runs every server in parallel and keeps the ones that answered by the cut-off (or the first to answer after it);
// if none did, rethrows the first failure.
export async function fulfilled<T>(tasks: Array<Promise<T>>): Promise<T[]> {
  const done: Array<PromiseSettledResult<T>> = [];
  let wake = () => {};
  const all = Promise.all(
    tasks.map((t, i) =>
      t.then(
        (value) => {
          done[i] = { status: "fulfilled", value };
          wake();
        },
        (reason: unknown) => void (done[i] = { status: "rejected", reason }),
      ),
    ),
  );
  const ok = () => done.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  await Promise.race([all, flow.sleep(CUTOFF_MS)]);
  if (!ok().length) await Promise.race([all, new Promise<void>((r) => (wake = r))]);
  if (!ok().length && tasks.length) throw (done[0] as PromiseRejectedResult).reason;
  return ok();
}

// String-valued, non-empty entries of an untrusted header object.
export const stringHeaders = (h: unknown, drop: string[] = []): Record<string, string> =>
  Object.fromEntries(
    Object.entries(h && typeof h === "object" ? h : {}).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== "" && !drop.includes(e[0])),
  );
