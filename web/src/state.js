// 화면들이 함께 쓰는 상태. 권한 판단에는 쓰지 않는다(권한은 DB가 검사한다).
import { h } from "./dom.js";

export const state = {
  user: null,     // 로그인한 사용자
  superadmin: false,
  itAdmin: false,
  admin: false,   // 관리자 버튼을 보일지
  role: "pending", // pending / editor / reviewer
  blocked: false,
  name: null,     // DB의 표시 이름
  since: null,    // 가입일
  passed: 0,      // 남의 검토를 통과한 줄 수
  need: 0,        // 검토자 자동 승격 기준 (0이면 없음)
  perms: [],      // 내 역할의 권한
  dirty: 0,       // 열려 있는 편집 창 수. 0보다 크면 화면을 다시 그리지 않는다.
  render: () => {}, // main.js가 채운다
};

// 상태를 읽기 전이거나 DB가 옛 버전이면 구글 이름을 보인다.
export const displayName = () => state.name ?? state.user?.user_metadata.full_name ?? state.user?.user_metadata.name ?? state.user?.email;

// 계정의 화면 표시용 역할. IT 운영 권한은 기여자·검토자 역할과 독립적이다.
const EDITORIAL_ROLES = { pending: "승인 대기 (읽기)", editor: "기여자", reviewer: "검토자" };
export function accountRoleLabel({ blocked, superadmin, admin, itAdmin, role }) {
  if (blocked) return "수정 제한";
  if (superadmin) return "수퍼어드민";
  if (admin) return itAdmin ? "관리자 · IT 관리자" : "관리자";
  if (itAdmin) {
    return ["editor", "reviewer"].includes(role) ? `IT 관리자 · ${EDITORIAL_ROLES[role]}` : "IT 관리자";
  }
  return EDITORIAL_ROLES[role] ?? "역할 정보 없음";
}

// 승인 대기는 번역 기여에 관한 상태다. IT 관리자의 운영 권한과 혼동하지 않는다.
export function accountStatusNotice({ blocked, superadmin, admin, itAdmin, role }) {
  if (blocked) return "이 계정은 수정이 제한되어 있습니다.";
  if (superadmin || admin || role !== "pending") return null;
  if (itAdmin) return "IT 관리자 계정입니다. 번역 기여는 별도의 승인이 필요합니다.";
  return "승인 대기 중입니다. 지금은 원문과 번역을 읽을 수 있습니다. 관리자가 승인하면 번역을 수정하고 주석을 남길 수 있습니다.";
}

// 화면에 단추를 보일지 정한다. 실제 권한은 DB의 can()이 검사한다.
export const can = (perm) => !state.blocked && (state.admin || state.perms.includes(perm));
export const canEdit = () => can("edit");
export const canReview = () => can("review");

// DB에 권한표가 아직 없을 때(schema.sql 적용 전)의 기본값.
export const defaultPerms = (role) => ({
  editor: ["edit", "comment", "report", "resource"],
  reviewer: ["edit", "comment", "report", "resource", "review", "glossary", "sections"],
}[role] ?? []);

// 판의 검토 상태 표시. [문구, CSS 클래스]
export const statusOf = (rev) =>
  !rev ? ["미번역", "badge"] : rev.reviewed_at ? ["검토 완료", "badge done"]
    : rev.changes_requested_at ? ["수정 요청", "badge"] : rev.is_ai ? ["AI 초벌", "badge ai"] : ["검토 전", "badge"];

export function statusBadge(rev) {
  const [label, className] = statusOf(rev);
  return h("span", { class: className }, label);
}

export const when = (iso) => (iso ? new Date(iso).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" }) : "");
// author_name: 백업에서 복원해 계정이 없는 글.
export const who = (rev) => (rev.is_ai ? "AI 초벌" : rev.author?.display_name ?? rev.author_name ?? "이름 없음");
