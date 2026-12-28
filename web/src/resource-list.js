// 공개 서지는 선택 자료지만, 확인할 수 없는 응답을 빈 목록으로 취급하지 않는다.
export async function readReadingFile(path, request = fetch) {
  const response = await request(path);
  if (response.status === 404) return null; // 기본 서지가 없는 작품도 있다.
  if (!response.ok || !response.headers.get("content-type")?.includes("json")) {
    throw Error("기본 공개 서지를 불러오지 못했습니다.");
  }
  const list = await response.json();
  if (!Array.isArray(list?.translations) || !Array.isArray(list?.further)) {
    throw Error("잘못된 공개 서지 형식입니다.");
  }
  return list;
}

function fromFile(list) {
  if (list === null) return [];
  return [
    ...list.translations.map(t => ({ ...t, kind: "translation", author: t.translator })),
    ...list.further.map(f => ({ ...f, kind: "further", grp: f.group, title: f.cite })),
  ];
}

// DB의 결과가 있으면 항상 우선한다. 실패 시에만 기본 공개 목록으로 복구하고
// 어느 출처를 확인하지 못했는지 별도로 알려 준다. 권한과 DB 데이터는 변경하지 않는다.
export async function resolveResources(readDatabase, readFile) {
  let databaseFailed = false;
  if (readDatabase) {
    try {
      const rows = await readDatabase();
      if (!Array.isArray(rows)) throw Error("잘못된 서지 목록입니다.");
      if (rows.length) return { rows, source: "database", databaseFailed: false, fileFailed: false };
    } catch {
      databaseFailed = true;
    }
  }
  try {
    return { rows: fromFile(await readFile()), source: "file", databaseFailed, fileFailed: false };
  } catch {
    return { rows: [], source: "none", databaseFailed, fileFailed: true };
  }
}
