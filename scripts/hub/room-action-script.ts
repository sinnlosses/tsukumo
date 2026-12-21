// 格子のページの script に差す、部屋の追加・停止・起こし直し・ログを開くの断片。
// 主の script の `ports`・`roomStatuses` を使い、`roomStatusScript` より後ろに差す。

import { CHILD_QUERY_NAME } from "../../src/browser/components/page/hub/domain/hub-route.ts"
import type { RoomStatus } from "../../src/browser/lib/grid-key.ts"
import { ADD_ROOM_SUBMIT_LABELS } from "./room-dialog.ts"
import { hubRoutePath } from "./room-grid.ts"

/** 部屋の操作の口へ送るのに要るもの。`key` は格子の鍵、`revision` はページを組んだときの子の今の版。 */
export type HubRoomActions = {
  readonly key: string
  readonly revision: number
}

/** 確認の注意の帯。止めると失うものがある部屋の語だけを持ち、この表に無い語の部屋はすぐ送る。 */
const ROOM_CONFIRM_ALERTS = {
  "awaiting-answer": "答え待ちの質問がある。止めると、答えるまで先へ進まない。",
  working: "作業の途中。止めると、いまの作業がそこで止まる。",
} as const satisfies Partial<Record<RoomStatus, string>>

/**
 * 「＋ 部屋を追加」は追加のダイアログを開き、送って受けられたら読み直し、断られたら理由を出して開いたままにする。
 * 群の見出しの「＋」（`.worktree-create`）は、`data-repository` のリポジトリを選んだ「新しい作業ツリー」の形でダイアログを開く。
 * 「新しい作業ツリー」は、リポジトリを選び直すと選択肢の data 属性の既定で欄を入れ直し、名前を変えると作る場所と、手で変えていなければブランチ名を合わせ、作成の口へ送る。
 * 部屋の無い作業ツリーの行の「起こす」（`.worktree-start`）は、行の `data-worktree-path` を追加の口へ `worktree` として送り、受けられたら読み直す。
 * 行の操作（`.room-restart`・`.room-stop`・`.room-dismiss`・`.room-log`）は、行の `<li>` の `data-child` を子の番号にして送る。
 * 起こし直す・止めるは、部屋から届いた語が `needsRoomConfirm` なら確認のダイアログを挟む。
 * 送るあいだは行のボタンを止めて `.row-result` に送っている語を出し、受けられたら読み直す。ログは答えの本文を `.row-result` に出す。
 * 起動中の行があるあいだだけ版の口を 1 秒おきに読み、ページを組んだときの版と違えば読み直す（ダイアログを開いているあいだは待つ）。
 */
export function roomActionScript(actions: HubRoomActions): string {
  const hrefs = {
    grid: hubRoutePath("grid", actions.key),
    add: hubRoutePath("add-room", actions.key),
    createWorktree: hubRoutePath("create-worktree", actions.key),
    stop: hubRoutePath("stop-room", actions.key),
    restart: hubRoutePath("restart-room", actions.key),
    log: hubRoutePath("open-room-log", actions.key),
    revision: hubRoutePath("revision", actions.key),
  }
  return `  const roomActionHrefs = ${JSON.stringify(hrefs).replaceAll("<", "\\u003c")};
  const pageRevision = ${String(actions.revision)};
  const roomConfirmAlerts = ${JSON.stringify(ROOM_CONFIRM_ALERTS)};
  const addRoomSubmitLabels = ${JSON.stringify(ADD_ROOM_SUBMIT_LABELS)};
  const roomActionLabels = {
    restart: { verb: "起こし直す", sending: "起こし直している…" },
    stop: { verb: "止める", sending: "止めている…" },
    dismiss: { sending: "行を消している…" },
    log: { sending: "ログを開いている…" },
  };
  function needsRoomConfirm(status) {
    return Object.hasOwn(roomConfirmAlerts, status);
  }
  function reloadGrid() {
    location.replace(new URL(roomActionHrefs.grid, location.href));
  }
  async function sendRoomAction(href, child, body) {
    const target = new URL(href, location.href);
    if (child !== undefined) target.searchParams.set(${JSON.stringify(CHILD_QUERY_NAME)}, child);
    try {
      const response = await fetch(target, {
        method: "POST",
        ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      });
      return { ok: response.ok, text: await response.text() };
    } catch {
      return { ok: false, text: "ハブに届かなかった" };
    }
  }
  function roomStatusOfRow(row) {
    const index = ports.indexOf(Number(row.dataset.port));
    return index === -1 ? "none" : roomStatuses[index].status;
  }
  async function sendRowAction(row, kind) {
    const result = row.querySelector(".row-result");
    const buttons = [...row.querySelectorAll("button")];
    buttons.forEach((button) => { button.disabled = true; });
    result.textContent = roomActionLabels[kind].sending;
    result.hidden = false;
    const href = kind === "dismiss" ? roomActionHrefs.stop : roomActionHrefs[kind];
    const sent = await sendRoomAction(href, row.dataset.child);
    if (sent.ok && kind !== "log") {
      reloadGrid();
      return;
    }
    result.textContent = sent.text;
    buttons.forEach((button) => { button.disabled = false; });
    refreshWorktreeStates();
  }
  const roomConfirmDialog = document.querySelector(".room-confirm-dialog");
  let confirmingRoomAction;
  function confirmRoomAction(row, kind, status) {
    confirmingRoomAction = { row, kind };
    roomConfirmDialog.querySelector("h2").textContent = row.dataset.room + "を" + roomActionLabels[kind].verb;
    roomConfirmDialog.querySelector(".room-dialog-lead").textContent = row.dataset.worktree + " で動いている部屋。";
    roomConfirmDialog.querySelector(".room-confirm-alert").textContent = roomConfirmAlerts[status];
    roomConfirmDialog.querySelector(".room-confirm-ok").textContent = roomActionLabels[kind].verb;
    roomConfirmDialog.showModal();
  }
  roomConfirmDialog.querySelector(".room-confirm-cancel").addEventListener("click", () => roomConfirmDialog.close());
  roomConfirmDialog.querySelector(".room-confirm-ok").addEventListener("click", () => {
    roomConfirmDialog.close();
    if (confirmingRoomAction !== undefined) sendRowAction(confirmingRoomAction.row, confirmingRoomAction.kind);
  });
  const roomActionKinds = { "room-restart": "restart", "room-stop": "stop", "room-dismiss": "dismiss", "room-log": "log" };
  document.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest(".room-restart, .room-stop, .room-dismiss, .room-log") : null;
    if (button === null) return;
    const kind = roomActionKinds[[...button.classList].find((name) => Object.hasOwn(roomActionKinds, name))];
    const row = button.closest(".sidebar-row");
    const status = roomStatusOfRow(row);
    if ((kind === "restart" || kind === "stop") && needsRoomConfirm(status)) {
      confirmRoomAction(row, kind, status);
    } else {
      sendRowAction(row, kind);
    }
  });
  document.addEventListener("click", async (event) => {
    const button = event.target instanceof Element ? event.target.closest(".worktree-start") : null;
    if (button === null) return;
    const row = button.closest(".sidebar-row");
    const result = row.querySelector(".row-result");
    button.disabled = true;
    result.textContent = "起こしている…";
    result.hidden = false;
    const sent = await sendRoomAction(roomActionHrefs.add, undefined, { place: "worktree", path: row.dataset.worktreePath });
    if (sent.ok) {
      reloadGrid();
      return;
    }
    result.textContent = sent.text;
    button.disabled = false;
  });
  const addRoomDialog = document.querySelector(".add-room-dialog");
  const addRoomForm = addRoomDialog.querySelector(".add-room-form");
  const addRoomReason = addRoomDialog.querySelector(".add-room-reason");
  const addRoomSubmit = addRoomDialog.querySelector(".add-room-submit");
  function showAddRoomReason(reason) {
    addRoomReason.textContent = reason;
    addRoomReason.hidden = reason === "";
  }
  function showAddRoomPlace(place) {
    addRoomForm.elements.place.value = place;
    addRoomDialog.querySelectorAll(".add-room-panel").forEach((panel) => { panel.hidden = panel.dataset.place !== place; });
    addRoomSubmit.textContent = addRoomSubmitLabels[place];
    showAddRoomReason("");
  }
  const creationField = (name) => addRoomForm.querySelector("[name='" + name + "']");
  const creationFields = creationField("repository") === null ? undefined : {
    repository: creationField("repository"),
    name: creationField("name"),
    base: creationField("base"),
    branch: creationField("branch"),
    install: creationField("install"),
    repositoryHint: addRoomDialog.querySelector("[data-hint='repository']"),
    nameHint: addRoomDialog.querySelector("[data-hint='name']"),
    where: addRoomDialog.querySelector(".add-room-where-path"),
    installLabel: addRoomDialog.querySelector(".add-room-install"),
  };
  let branchFollowsName = true;
  function showCreationWhere() {
    creationFields.where.textContent = creationFields.repository.selectedOptions[0].dataset.parent + "/" + creationFields.name.value.trim();
  }
  function applyCreationDefaults() {
    const option = creationFields.repository.selectedOptions[0];
    creationFields.repositoryHint.textContent = option.value;
    creationFields.name.value = option.dataset.name;
    creationFields.nameHint.textContent = option.dataset.hint;
    creationFields.nameHint.hidden = option.dataset.hint === "";
    creationFields.base.replaceChildren(...JSON.parse(option.dataset.branches).map((branch) => new Option(branch, branch)));
    creationFields.branch.value = option.dataset.name;
    branchFollowsName = true;
    creationFields.installLabel.hidden = option.dataset.lockfile !== "true";
    creationFields.install.checked = true;
    showCreationWhere();
  }
  document.querySelector(".add-room").addEventListener("click", () => {
    showAddRoomReason("");
    addRoomDialog.showModal();
  });
  document.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest(".worktree-create") : null;
    if (button === null) return;
    const option = creationFields === undefined ? undefined : [...creationFields.repository.options].find((choice) => choice.value === button.dataset.repository);
    showAddRoomPlace("new");
    if (option === undefined) {
      showAddRoomReason("このリポジトリのブランチを読めず、作業ツリーを作れない");
      addRoomDialog.showModal();
      return;
    }
    creationFields.repository.value = option.value;
    applyCreationDefaults();
    addRoomDialog.showModal();
    creationFields.name.focus();
  });
  addRoomDialog.querySelector(".add-room-cancel").addEventListener("click", () => addRoomDialog.close());
  addRoomForm.addEventListener("change", (event) => {
    if (event.target.name === "place") showAddRoomPlace(event.target.value);
    if (event.target.name === "repository") applyCreationDefaults();
  });
  addRoomForm.addEventListener("input", (event) => {
    if (event.target.name === "branch") branchFollowsName = false;
    if (event.target.name !== "name") return;
    if (branchFollowsName) creationFields.branch.value = creationFields.name.value.trim();
    showCreationWhere();
  });
  function addRoomRequest(place) {
    if (place === "new") {
      if (creationFields === undefined) return { reason: "作業ツリーを作れるリポジトリが無い" };
      const name = creationFields.name.value.trim();
      const branch = creationFields.branch.value.trim();
      if (name === "") return { reason: "名前を入れる" };
      if (branch === "") return { reason: "ブランチ名を入れる" };
      const install = !creationFields.installLabel.hidden && creationFields.install.checked;
      return { href: roomActionHrefs.createWorktree, body: { repository: creationFields.repository.value, name, branch, base: creationFields.base.value, install } };
    }
    const path = place === "worktree" ? addRoomForm.elements.worktree?.value : addRoomForm.elements.directory.value.trim();
    if (path === undefined || path === "") return { reason: place === "worktree" ? "起こす作業ツリーが無い" : "パスを入れる" };
    return { href: roomActionHrefs.add, body: { place, path } };
  }
  addRoomForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const request = addRoomRequest(addRoomForm.elements.place.value);
    if (request.reason !== undefined) {
      showAddRoomReason(request.reason);
      return;
    }
    addRoomSubmit.disabled = true;
    const sent = await sendRoomAction(request.href, undefined, request.body);
    if (sent.ok) {
      reloadGrid();
      return;
    }
    showAddRoomReason(sent.text);
    addRoomSubmit.disabled = false;
  });
  if (document.querySelector(".sidebar-row[data-kind='starting']") !== null) {
    setInterval(async () => {
      if (document.querySelector("dialog[open]") !== null) return;
      try {
        const response = await fetch(new URL(roomActionHrefs.revision, location.href), { cache: "no-store" });
        const { revision } = await response.json();
        if (revision !== pageRevision) reloadGrid();
      } catch {}
    }, 1000);
  }`
}
