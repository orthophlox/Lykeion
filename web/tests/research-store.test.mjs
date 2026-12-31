import test from "node:test";
import assert from "node:assert/strict";
import { fingerprints, reconcile, restore, validate } from "../src/research-store.js";
const a = {id:"a",slug:"plato-crito",ref:"1",title:"작품",word:"",color:"노랑",group:"모음",note:"연구"};
const edit = {...a,note:"수정"};
const base = await fingerprints([a]);
const merge = async (local,remote) => (await reconcile(local,remote,base,2)).entries;

test("deletions travel both ways, concurrent edits survive", async () => {
  assert.deepEqual(await merge([], [a]), []);
  assert.deepEqual(await merge([a], []), []);
  assert.deepEqual(await merge([edit], []), [edit]);
  assert.deepEqual(await merge([], [edit]), [edit]);
  assert.deepEqual(await merge([a], [edit]), [edit]);
  assert.deepEqual(await merge([edit], [a]), [edit]);
  assert.equal((await merge([edit],[{...a,note:"다른 수정"}])).length,2);
  assert.ok(!JSON.stringify(base).includes(a.note));
});
test("restore validates the whole file and preserves conflicts", () => {
  const file = entries => JSON.stringify({format:"exarchivo-research",version:1,kind:"notes",entries});
  assert.deepEqual(restore([a],file([a]),"notes"),[a]);
  assert.equal(restore([edit],file([a]),"notes").length,2);
  assert.throws(()=> restore([],file([a,a]),"notes"));
  assert.throws(()=> restore([],file([a,{...edit,id:"b",note:42}]),"notes"));
  assert.throws(()=> restore([],file([a]),"connections"));
});
test("connections are undirected and deletion-aware", async () => {
  const x = {slug:a.slug,ref:a.ref}, y = {...x,ref:"2"};
  assert.throws(()=>validate([[x,x]],"connections"));
  assert.throws(()=>validate([[x,y],[y,x]],"connections"));
  const prior = await fingerprints([[x,y]]);
  assert.deepEqual((await reconcile([[y,x]],[],prior,2)).entries,[]);
});
