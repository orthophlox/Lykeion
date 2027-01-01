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
