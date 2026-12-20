// 格子のページの script に差す、作業ツリーの削除のダイアログの断片。
// 主の script の `ports`・`roomStatuses`・`roomStatusMarks` と、部屋の操作の断片（`roomActionScript`）の `sendRoomAction`・`reloadGrid` を使い、その後ろに差す。

import type { HubRoomActions } from "./room-action-script.ts"
import { hubRoutePath } from "./room-grid.ts"

/**
 * 行のメニューの「作業ツリーを削除…」（`.worktree-remove`）は、行の `data-worktree-path` と項目の名前・`~` にしたパスで題と導入文を入れ、
 * 表に「検査している…」を出し、押すボタンを止めてダイアログを開き、検査の口を打つ。
 * 答えの部屋の並びは `removeRoomsRow` が状態の語を添えて部屋の行にし、検査の4行の前に置く。消さない印（`blocked`）があれば押すボタンを止めたまま。
 * 押すボタンは `{ path, discard, seen }` を削除の口へ送り、送るあいだは押すボタンとキャンセルを止めて知らせの置き場に「消している…」を出す（押すボタンの字は替えない）。
 * 消せて知らせが空なら読み直し、知らせがあれば「消した」の形（題・知らせ・「閉じる」）に替えて、閉じたら読み直す。
 * 断られたら検査の口を打ち直して描き直し、理由を赤い帯に出す。検査の口に断られたら表を隠して理由を赤い帯に出す。
 * 答えを受けたらフォーカスをキャンセル（「閉じる」）へ戻す（押したボタンを止めたり隠したりしてフォーカスが外れるため）。
 * 送るあいだに閉じられたら（Esc の重ね押し）、答えを待って読み直す。
 */
export function worktreeRemoveScript(actions: HubRoomActions): string {
  const hrefs = {
    inspect: hubRoutePath("inspect-worktree", actions.key),
    remove: hubRoutePath("remove-worktree", actions.key),
  }
  return `  const worktreeRemoveHrefs = ${JSON.stringify(hrefs).replaceAll("<", "\\u003c")};
  const worktreeRemoveDialog = document.querySelector(".worktree-remove-dialog");
  const worktreeRemoveParts = {
    title: worktreeRemoveDialog.querySelector("h2"),
    lead: worktreeRemoveDialog.querySelector(".room-dialog-lead"),
    checks: worktreeRemoveDialog.querySelector(".worktree-checks"),
    alert: worktreeRemoveDialog.querySelector(".worktree-remove-alert"),
    notice: worktreeRemoveDialog.querySelector(".worktree-remove-notice"),
    submit: worktreeRemoveDialog.querySelector(".worktree-remove-submit"),
    cancel: worktreeRemoveDialog.querySelector(".worktree-remove-cancel"),
  };
  let removingWorktree;
  function removeRoomsRow(rooms) {
    if (rooms.length === 0) return { mark: "ok", label: "部屋", detail: "動いていない" };
    const names = rooms.map((room) => {
      if (room.port === undefined) return room.name + "が起動中";
      const index = ports.indexOf(room.port);
      const status = index === -1 ? "none" : roomStatuses[index].status;
      return status === "none" ? room.name : room.name + "が" + roomStatusMarks[status].label;
    });
    return { mark: "warn", label: "部屋", detail: names.join("・") + " → 先に止める" };
  }
  function showWorktreeRemoveText(part, text) {
    part.textContent = text ?? "";
    part.hidden = text === undefined || text === "";
  }
  function drawWorktreeChecks(rows) {
    worktreeRemoveParts.checks.hidden = rows.length === 0;
    worktreeRemoveParts.checks.replaceChildren(...rows.map((row) => {
      const item = document.createElement("li");
      if (row.mark !== undefined) item.dataset.mark = row.mark;
      const label = document.createElement("span");
      label.textContent = row.label;
      const detail = document.createElement("span");
      detail.textContent = row.detail;
      item.append(label, detail);
      return item;
    }));
  }
  async function inspectWorktree(target, reason) {
    target.view = undefined;
    drawWorktreeChecks([{ label: "検査している…", detail: "" }]);
    worktreeRemoveParts.submit.disabled = true;
    const sent = await sendRoomAction(worktreeRemoveHrefs.inspect, undefined, { path: target.path });
    if (removingWorktree !== target) return;
    if (!sent.ok) {
      drawWorktreeChecks([]);
      showWorktreeRemoveText(worktreeRemoveParts.alert, sent.text);
      return;
    }
    const view = JSON.parse(sent.text);
    target.view = view;
    drawWorktreeChecks([removeRoomsRow(view.rooms), ...view.rows]);
    worktreeRemoveParts.submit.textContent = view.submit;
    showWorktreeRemoveText(worktreeRemoveParts.alert, reason ?? view.alert);
    worktreeRemoveParts.submit.disabled = view.blocked;
  }
  document.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest(".worktree-remove") : null;
    if (button === null) return;
    const target = { path: button.closest(".sidebar-row").dataset.worktreePath, name: button.dataset.worktreeName };
    removingWorktree = target;
    worktreeRemoveParts.title.textContent = "作業ツリー " + target.name + " を削除";
    worktreeRemoveParts.lead.textContent = button.dataset.worktreePlace;
    showWorktreeRemoveText(worktreeRemoveParts.alert, undefined);
    showWorktreeRemoveText(worktreeRemoveParts.notice, undefined);
    worktreeRemoveParts.submit.hidden = false;
    worktreeRemoveParts.submit.textContent = "削除";
    worktreeRemoveParts.cancel.textContent = "キャンセル";
    worktreeRemoveDialog.showModal();
    inspectWorktree(target);
  });
  worktreeRemoveParts.submit.addEventListener("click", async () => {
    const target = removingWorktree;
    if (target?.view === undefined || target.view.blocked) return;
    target.sending = true;
    worktreeRemoveParts.submit.disabled = true;
    worktreeRemoveParts.cancel.disabled = true;
    showWorktreeRemoveText(worktreeRemoveParts.alert, undefined);
    showWorktreeRemoveText(worktreeRemoveParts.notice, "消している…");
    const sent = await sendRoomAction(worktreeRemoveHrefs.remove, undefined, { path: target.path, discard: target.view.discard, seen: target.view.seen });
    target.sending = false;
    worktreeRemoveParts.cancel.disabled = false;
    if (removingWorktree !== target || (sent.ok && sent.text === "")) {
      reloadGrid();
      return;
    }
    worktreeRemoveParts.cancel.focus();
    if (sent.ok) {
      target.removed = true;
      worktreeRemoveParts.title.textContent = "作業ツリー " + target.name + " を消した";
      drawWorktreeChecks([]);
      showWorktreeRemoveText(worktreeRemoveParts.notice, sent.text);
      worktreeRemoveParts.submit.hidden = true;
      worktreeRemoveParts.cancel.textContent = "閉じる";
      return;
    }
    showWorktreeRemoveText(worktreeRemoveParts.notice, undefined);
    await inspectWorktree(target, sent.text);
  });
  worktreeRemoveParts.cancel.addEventListener("click", () => worktreeRemoveDialog.close());
  worktreeRemoveDialog.addEventListener("cancel", (event) => {
    if (removingWorktree?.sending === true) event.preventDefault();
  });
  worktreeRemoveDialog.addEventListener("close", () => {
    const target = removingWorktree;
    removingWorktree = undefined;
    if (target?.removed === true) reloadGrid();
  });`
}
