// 작품 정리(관리자): 한국어 제목·저자 이름, 저자와 작품의 순서, 태그. 주소: #/catalog
// 고친 것은 DB(work_info, author_info)에 저장하므로 원문을 다시 올려도 남는다.
import { parseTags } from "./catalog.js";
import { createCatalogOrderSaver, movedOrder } from "./catalog-order.js";
import { db, listWorks, saveAuthorName, saveWorkMeta, setAuthorOrder, setWorkOrder } from "./data.js";
import { h } from "./dom.js";
import { explain } from "./messages.js";
import { state } from "./state.js";

export async function catalogView() {
  const head = [h("h1", {}, "작품 정리")];
  if (db && !state.admin) return [...head, h("p", {}, "관리자만 볼 수 있습니다.")];
  const works = await listWorks();
  const authors = [...Map.groupBy(works, (w) => w.author)].map(([author, items]) => ({ author, items }));
  const status = h("p", { class: "lead", role: "status" }, db ? "바꾸면 바로 저장합니다. 태그는 쉼표로 나눠 적습니다." : "읽기 전용 미리보기라 저장되지 않습니다.");
  const orderStatus = h("p", { class: "notes", role: "status", hidden: true });
  const owner = state.user?.id;
  const save = async (action, done) => {
    if (!db) return;
    try {
      await action();
      status.textContent = done;
    } catch (error) {
      status.textContent = `저장하지 못했습니다: ${explain(error)}`;
    }
  };

  // 모든 순서 제어를 같은 잠금으로 묶어 저장 중 추가 요청이 추월하지 않게 한다.
  const controls = [];
  const elements = new Map();
  const refreshControls = busy => {
    for (const { list, item, up, down } of controls) {
      up.disabled = busy || list.indexOf(item) === 0;
      down.disabled = busy || list.indexOf(item) === list.length - 1;
    }
  };
  const orders = createCatalogOrderSaver(refreshControls);
  const orderMessage = text => { orderStatus.textContent = text; orderStatus.hidden = false; };
  const movers = (list, item, box, element, persist, name) => {
    elements.set(item, element);
    const paint = ordered => {
      // 기존 입력 요소를 그대로 옮기므로 편집 중인 제목이나 태그가 사라지지 않는다.
      ordered.forEach((entry, i) => {
        const node = elements.get(entry);
        if (box.children[i] !== node) box.insertBefore(node, box.children[i] ?? null);
      });
    };
    const move = async (step, button) => {
      if (orders.busy || !movedOrder(list, item, step)) return;
      if (db) orderMessage(`${name}의 순서를 저장하는 중입니다.`);
      const result = await orders.move({ list, item, step, paint, persist: db ? ordered => {
        if (!state.admin || state.user?.id !== owner) throw Error("로그인 계정 또는 관리자 권한이 변경되었습니다.");
        return persist(ordered);
      } : null });
      if (result.status === "saved") orderMessage(`${name}의 순서를 저장했습니다.`);
      if (result.status === "failed") orderMessage(`${name}의 순서를 저장하지 못했습니다. 마지막으로 확인한 순서를 표시합니다. 다시 시도하거나 새로고침해 주세요. (${explain(result.error)})`);
      // 방향 버튼이 경계에 도달해 비활성화되면 반대 방향으로 포커스를 돌린다.
      if (element.isConnected && (document.activeElement === document.body || document.activeElement === button)) {
        const alternate = step < 0 ? down : up;
        (button.disabled ? alternate : button).focus();
      }
    };
    const up = h("button", { type: "button", class: "up", "aria-label": `${name} 위로`, onclick: () => move(-1, up) }, "▲");
    const down = h("button", { type: "button", class: "down", "aria-label": `${name} 아래로`, onclick: () => move(1, down) }, "▼");
    controls.push({ list, item, up, down });
    return h("span", { class: "movers" }, up, down);
  };

  const list = h("div", {});
  for (const entry of authors) {
    const shelf = h("ul", { class: "shelf" });
    for (const work of entry.items) {
      const title = h("input", { value: work.title_ko, required: true, maxlength: 100, "aria-label": `${work.title} 한국어 제목` });
      const tags = h("input", { value: work.tags.join(", "), placeholder: "태그 (예: 윤리학, 대화편)", maxlength: 300, "aria-label": `${work.title_ko} 태그` });
      const row = h("li", {});
      row.append(
        movers(entry.items, work, shelf, row, ordered => setWorkOrder(ordered.map(w => w.slug)), work.title_ko),
        h("form", { class: "catalog-form", onsubmit: (event) => {
          event.preventDefault();
          // 저장소의 제목 그대로면 비워 둔다. 저장소에서 고치면 따라간다.
          const value = title.value.trim();
          save(() => saveWorkMeta(work.slug, value === work.title_source ? "" : value, parseTags(tags.value)), `${value}: 저장했습니다.`);
        } }, title, tags, h("button", { type: "submit" }, "저장")),
        h("small", { lang: work.lang }, work.title));
      shelf.append(row);
    }
    const first = entry.items[0];
    const name = h("input", { value: first.author_ko, required: true, maxlength: 60, "aria-label": `${entry.author} 한국어 이름` });
    const details = h("details", { class: "author" });
    details.append(
      h("summary", {}, h("strong", {}, first.author_ko), " ", h("i", { lang: first.lang }, entry.author), h("small", {}, `${entry.items.length}편`)),
      h("form", { class: "catalog-form", onsubmit: (event) => {
        event.preventDefault();
        const value = name.value.trim();
        save(() => saveAuthorName(entry.author, value === first.author_source ? "" : value), `${value}: 저장했습니다.`);
      } }, h("label", {}, "저자 이름 ", name), h("button", { type: "submit" }, "저장")),
      shelf);
    const box = h("div", { class: "catalog-author" });
    box.append(movers(authors, entry, list, box, ordered => setAuthorOrder(ordered.map(a => a.author)), first.author_ko), details);
    list.append(box);
  }
  refreshControls(false);
  return [...head, status, orderStatus, list];
}
