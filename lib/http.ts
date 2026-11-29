import type { FetchInit, FetchResponse } from "@flow-ext/types";

// Only the interstitial page itself; normal pages may embed a Turnstile widget script.
const CHALLENGE = /<title>Just a moment\.\.\.<\/title>|window\._cf_chl_opt/;

function check(res: FetchResponse): FetchResponse {
  if (res.status === 404 || res.status === 410) throw flow.error.notFound();
  if (res.status === 403 || res.status === 429 || res.status === 503 || CHALLENGE.test(res.text)) {
    throw flow.error.blocked(`status ${res.status}`);
  }
  if (res.status < 200 || res.status >= 400) throw flow.error.network(`status ${res.status}`);
  return res;
}

export const get = async (url: string, init?: FetchInit): Promise<FetchResponse> => check(await flow.fetch(url, init));

export const XHR = { "X-Requested-With": "XMLHttpRequest" };
