import assert from "node:assert/strict";
import test from "node:test";
import worker from "../r2-preview-worker.mjs";

test("language data requires a verified Google session before R2 access", async t => {
  let reads = 0;
  const read = () => {
    reads++;
    return { body: "{}", size: 2, httpEtag: "etag", writeHttpMetadata() {} };
  };
  const env = { PUBLIC_DATA: { get: read, head: read }, PUBLIC_DATA_PREFIX: "v1",
    AUTH_URL: "https://project.test", PUBLIC_KEY: "public" };
  const request = (path, token, method = "GET") => worker.fetch(new Request("https://site.test/data/" + path,
    { method, headers: token ? { authorization: "Bearer " + token } : {} }), env);
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url.href, "https://project.test/auth/v1/user");
    assert.equal(init.headers.apikey, "public");
    if (init.headers.authorization === "Bearer bad") return new Response(null, { status: 401 });
    return Response.json({ id: "reader", is_anonymous: init.headers.authorization === "Bearer guest",
      app_metadata: { providers: ["google"] } });
  });
  for (const path of ["lex/forms/a.json.gz", "lex/context/a.json.gz", "lex/dict/grc/a.json.gz", "lex/conc/grc.json.gz"]) {
    assert.equal((await request(path)).status, 401);
    assert.equal((await request(path, null, "HEAD")).status, 401);
    assert.equal((await request(path, "bad")).status, 401);
    assert.equal((await request(path, "guest")).status, 403);
  }
  assert.equal(reads, 0);
  assert.equal((await request("index.json")).status, 200);
  assert.equal((await request("lex/forms/a.json.gz", "valid")).status, 200);
  assert.equal(reads, 2);
});

test("staging design requires verified Google identity and current superadmin status", async t => {
  const env = {AUTH_URL:"https://project.test", PUBLIC_KEY:"public"};
  let role = {admin:true,blocked:false};
  const get = (token,host="lykeion-web-staging.orthophlox.workers.dev", method="GET") =>
    worker.fetch(new Request("https://"+host+"/data/design-preview",{method,
      headers:token ? {Authorization:"Bearer "+token} : {}}), env);
  t.mock.method(globalThis,"fetch", async (url,init) => {
    assert.equal(init.headers.authorization,"Bearer user");
    if (url.pathname === "/auth/v1/user") return Response.json({id:"u",app_metadata:{providers:["google"]}});
    assert.equal(url.pathname,"/rest/v1/rpc/my_status");
    return role ? Response.json(role) : new Response(null,{status:503});
  });
  assert.equal((await get("user","exarchivo.com")).status,404);
  assert.equal((await get()).status,401);
  assert.equal((await get("user")).status,403);
  role = {superadmin:true,blocked:true};
  assert.equal((await get("user")).status,403);
  role = {superadmin:true,blocked:false};
  const ok = await get("user");
  assert.equal(ok.status,200);
  assert.match(ok.headers.get("cache-control"),/no-store/);
  assert.match(await ok.text(),/\.hero::before/);
  role = null;
  assert.equal((await get("user")).status,503);
});
