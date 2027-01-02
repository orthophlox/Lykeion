import { design } from "./preview-theme.mjs";

export async function serveDesign(request, env, verifyReader) {
  const headers = {"Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff",
    "Vary":"Authorization", "X-Robots-Tag":"noindex, nofollow"};
  const deny = status => new Response(null, {status,headers});
  if (new URL(request.url).hostname !== "lykeion-web-staging.orthophlox.workers.dev") return deny(404);
  const denied = await verifyReader(request, env);
  if (denied) return deny(denied.status);
  try {
    const status = await fetch(new URL("/rest/v1/rpc/my_status",env.AUTH_URL), {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(6000),
      headers:{authorization:request.headers.get("Authorization"), apikey:env.PUBLIC_KEY,
        "Content-Type":"application/json"}, body:"{}"
    });
    if (!status.ok) return deny(503);
    const role = await status.json();
    if (role?.superadmin !== true || role.blocked !== false) return deny(403);
    return new Response(request.method === "HEAD" ? null : design, {
      headers:{...headers,"Content-Type":"text/css; charset=utf-8"}
    });
  } catch { return deny(503); }
}
