// 格子のページの script に差す、作業ツリーの様子の読み直しと描き込みの断片。
// 主の script の後ろに差す。`refreshWorktreeStates` は操作のあとの断片（`roomActionScript`）も呼ぶ。

import { hubRoutePath } from "./room-grid.ts"

/** ページが見えているあいだの読み直しの間隔。 */
const WORKTREE_STATE_REFRESH_MS = 30_000

/**
 * 様子は `worktree-states` の口が返す作業ツリーごとの字を、行の `data-worktree-path` の `.worktree-state` に `textContent` で入れる。
 * 読めた字が空なら置き場を隠し、`unreadable` と口に届かないときは「読めない」を出す。
 * 読むのは、ページを開いたとき・ページが見えているあいだ `WORKTREE_STATE_REFRESH_MS` おき・見えるようになったとき・操作のあと。
 * 読んでいるあいだは重ねて読まない。
 */
export function worktreeStateScript(key: string): string {
  return `  const worktreeStatesHref = ${JSON.stringify(hubRoutePath("worktree-states", key)).replaceAll("<", "\\u003c")};
  let readingWorktreeStates = false;
  function drawWorktreeStates(readings) {
    document.querySelectorAll("[data-worktree-path]").forEach((row) => {
      const label = row.querySelector(".worktree-state");
      if (label === null) return;
      const reading = readings === undefined ? { kind: "unreadable" } : readings.find((entry) => entry.path === row.dataset.worktreePath);
      const text = reading === undefined ? "" : reading.kind === "ok" ? reading.text : "読めない";
      label.textContent = text;
      label.hidden = text === "";
      if (row.dataset.kind === "roomless") row.title = text === "" ? row.dataset.worktreePath : row.dataset.worktreePath + "・" + text;
    });
  }
  async function refreshWorktreeStates() {
    if (readingWorktreeStates) return;
    readingWorktreeStates = true;
    try {
      const response = await fetch(new URL(worktreeStatesHref, location.href), { cache: "no-store" });
      drawWorktreeStates((await response.json()).states);
    } catch {
      drawWorktreeStates(undefined);
    } finally {
      readingWorktreeStates = false;
    }
  }
  refreshWorktreeStates();
  setInterval(() => {
    if (document.visibilityState === "visible") refreshWorktreeStates();
  }, ${String(WORKTREE_STATE_REFRESH_MS)});
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshWorktreeStates();
  });`
}
