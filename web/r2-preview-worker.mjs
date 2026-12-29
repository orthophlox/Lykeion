export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith("/data/")) {
      return env.ASSETS.fetch(request);
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }

    const key = `${env.PUBLIC_DATA_PREFIX}${pathname}`;
    const isHead = request.method === "HEAD";
    const object = isHead
      ? await env.PUBLIC_DATA.head(key)
      : await env.PUBLIC_DATA.get(key);

    if (!object) {
      return new Response("Not Found", { status: 404 });
    }

    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("ETag", object.httpEtag);
    headers.set("Content-Length", String(object.size));
    headers.set("Cache-Control", "no-store");
    headers.set("X-Lykeion-Data-Source", "r2");

    if (pathname.endsWith(".json.gz")) {
      headers.set("Content-Type", "application/gzip");
      headers.delete("Content-Encoding");
    }

    return new Response(isHead ? null : object.body, { headers });
  },
};
