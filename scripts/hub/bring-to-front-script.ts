// 格子のページの script に差す、「元のタブへ」の POST の断片。

import { PORT_QUERY_NAME } from "../../src/browser/components/page/hub/domain/hub-route.ts"

/**
 * `href`（鍵入り）があるときだけ、マスの頭と行のメニューに出る「元のタブへ」（`.room-bring-to-front`）を押すと、
 * 押したボタンの器（`[data-port]`）の port を足して POST する。
 * 前に出せなかったときは応答の本文（タブが見つからない・失敗の理由）を器の置き場（マスは `.room-bring-to-front-result`、
 * 行は `.row-result`）に出す。開いているあいだも押せる。
 */
export function bringToFrontScript(href?: string): string {
  if (href === undefined) {
    return ""
  }
  return `  const bringToFrontHref = ${JSON.stringify(href).replaceAll("<", "\\u003c")};
  document.querySelectorAll(".room-bring-to-front").forEach((button) => {
    const holder = button.closest("[data-port]");
    const result = holder.querySelector(".room-bring-to-front-result, .row-result");
    button.addEventListener("click", async () => {
      button.disabled = true;
      const target = new URL(bringToFrontHref, location.href);
      target.searchParams.set(${JSON.stringify(PORT_QUERY_NAME)}, holder.dataset.port);
      let message;
      try {
        const response = await fetch(target, { method: "POST" });
        message = response.ok ? "" : await response.text();
      } catch {
        message = "格子のサーバに届かなかった";
      }
      result.textContent = message;
      result.hidden = message === "";
      button.disabled = false;
    });
  });`
}
