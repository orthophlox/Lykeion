// Backups contain data only. Validate the entire file before changing storage.
const limits = { id: 512, slug: 256, ref: 256, title: 2000, note: 2000, word: 100,
  group: 1024, color: 10, quote: 1000000, source: 8192, license: 8192 };
const string = (value, key) => typeof value === "string" && value.length <= limits[key];
const endpoint = item => item && string(item.slug,"slug") && /^[a-z0-9-]+$/.test(item.slug)
  && string(item.ref,"ref") && item.ref.trim() && !/[\x00-\x1f]/.test(item.ref);
const point = item => JSON.stringify([item.slug,item.ref]);
const identity = item => Array.isArray(item) ? JSON.stringify(item.map(point).sort()) : item.id;
const stable = item => Array.isArray(item) ? identity(item) : JSON.stringify(item,Object.keys(item).sort());

export function validate(entries, kind) {
  if (!Array.isArray(entries) || entries.length > 20000) throw Error("invalid list");
  const ids = new Set();
  for (const item of entries) {
    if (kind === "connections") {
      if (!Array.isArray(item) || item.length !== 2 || !item.every(x => endpoint(x) && Object.keys(x).length === 2)
        || point(item[0]) === point(item[1])) throw Error("invalid connection");
    } else if (!endpoint(item) || !["id","title","note","word","group","color"].every(k => string(item[k], k))
      || !item.id || !["노랑","파랑","초록"].includes(item.color)
      || Object.entries(item).some(([k,v]) => ["days","due"].includes(k)
        ? !Number.isSafeInteger(v) || v < 0
        : !Object.hasOwn(limits,k) || !(string(v,k) || (v === null && ["source","license"].includes(k))))) {
      throw Error("invalid note");
    }
    const id = identity(item);
    if (ids.has(id)) throw Error("duplicate");
    ids.add(id);
  }
  return entries;
}

async function digest(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

// Store fingerprints only. Deleting a note must not leave its text in the sync state.
export async function fingerprints(entries) {
  return Object.fromEntries(await Promise.all(entries.map(async item =>
    [await digest(identity(item)), await digest(stable(item))])));
}

export async function reconcile(local, remote, base, version) {
  const result = new Map(local.map(n => [identity(n),n]));
  const incoming = new Map(remote.map(n => [identity(n),n]));
  let removed = 0, conflicts = 0;
  for (const id of new Set([...result.keys(),...incoming.keys()])) {
    const a = result.get(id), b = incoming.get(id);
    if (a && b && stable(a) === stable(b)) continue;
    const old = base[await digest(id)];
    if (old && a && await digest(stable(a)) === old) {
      if (b) result.set(id,b);
      else { result.delete(id); removed++; }
    } else if (old && b && await digest(stable(b)) === old) {
      // Local modification or deletion wins over an unchanged account entry.
    } else if (!a || !b) {
      if (old) conflicts++;
      result.set(id,a || b);
    } else {
      const copy = id + ":remote:" + version;
      if (!result.has(copy)) result.set(copy,{...b,id:copy,group:b.group + " (계정 사본)"});
      conflicts++;
    }
  }
  return { entries: [...result.values()], removed, conflicts };
}

export function restore(local, text, kind) {
  const file = JSON.parse(text);
  if (file?.format !== "exarchivo-research" || file.version !== 1 || file.kind !== kind) throw Error("wrong format");
  const next = new Map(validate(local,kind).map(n => [identity(n),n]));
  for (const item of validate(file.entries,kind)) {
    const id = identity(item);
    if (!next.has(id)) next.set(id,item);
    else if (stable(next.get(id)) !== stable(item)) {
      const copy = crypto.randomUUID();
      next.set(copy,{...item,id:copy,group:item.group + " (복원 사본)"});
    }
  }
  return validate([...next.values()],kind);
}
