// Ported from Streamflix GxPlayerExtractor.kt (Apache-2.0); see NOTICE.
import type { Extractor } from "@flow-ext/types";
import { get } from "../../../lib/http.ts";
import { toStream } from "../../../lib/streams.ts";

export default {
  async extract(src) {
    const origin = new URL(src.url).origin;
    const page = await get(src.url, { headers: { Referer: `${origin}/` } });
    const video = page.text.split("var video =")[1] ?? "";
    const field = (k: string) => new RegExp(`"${k}":"([^"]+)"`).exec(video)?.[1];
    const [id, uid, md5] = [field("id"), field("uid"), field("md5")];
    if (!id || !uid || !md5) throw flow.error.notFound();
    const url = `${origin}/m3u8/${uid}/${md5}/master.txt?s=1&id=${id}&cache=${field("status") ?? ""}`;
    return [toStream(url, { label: src.label, kind: "hls", headers: { Referer: `${origin}/` } })];
  },
} satisfies Extractor;
