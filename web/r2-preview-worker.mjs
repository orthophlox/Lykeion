import { serveDesign } from "./preview-access.mjs";
async function verifyReader(request, env) {
  const authorization = request.headers.get("Authorization");
  const deny = status => new Response(null, { status, headers: { "Cache-Control": "private, no-store" } });
  if (!/^Bearer [^\s]+$/i.test(authorization ?? "")) return deny(401);
  try {
    const endpoint = new URL("/auth/v1/user", env.AUTH_URL);
    if (endpoint.protocol !== "https:" || !env.PUBLIC_KEY) return deny(503);
    const result = await fetch(endpoint, {
      headers: { authorization, apikey: env.PUBLIC_KEY }, redirect: "error", signal: AbortSignal.timeout(7000),
    });
    if (!result.ok) return deny([400, 401, 403].includes(result.status) ? 401 : 503);
    const user = await result.json();
    return user.id && !user.is_anonymous && user.app_metadata?.providers?.includes("google") ? null : deny(403);
  } catch { return deny(503); }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith("/data/")) {
      return env.ASSETS.fetch(request);
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }

    if (pathname === "/data/design-preview") return serveDesign(request, env, verifyReader);
    if (pathname.startsWith("/data/lex/")) {
      const denied = await verifyReader(request, env);
      if (denied) return denied;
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
