import type { FetchInit, FetchResponse } from "@flow-ext/types";
import { FlowError, type Req } from "./flow.ts";

export async function liveFetch(r: Req, init: FetchInit): Promise<FetchResponse> {
  const res = await fetch(r.url, {
    method: r.method,
    headers: r.headers,
    body: r.body,
    redirect: init.redirect ?? "follow",
    signal: AbortSignal.timeout(init.timeoutMs ?? 15000),
  }).catch((e: Error) => {
    throw new FlowError("network", e.message);
  });
  return {
    status: res.status,
    url: res.url || r.url,
    headers: Object.fromEntries(res.headers),
    setCookies: res.headers.getSetCookie(),
    // A connection that drops mid-body is a network error too, not a crash.
    text: r.method === "HEAD" ? "" : await res.text().catch((e: Error) => {
      throw new FlowError("network", e.message);
    }),
  };
}

export const noBrowser = async (): Promise<never> => {
  throw new FlowError("blocked", "no browser in the Node shim; record with flow-ext");
};
