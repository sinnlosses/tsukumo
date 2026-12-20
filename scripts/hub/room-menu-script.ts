// 格子のページの script に差す、サイドバーの行の「⋯」のメニュー（`.room-menu`。`popover`）のキーとフォーカスの断片。
// 開閉は `popovertarget` と、Esc・外のクリックのブラウザの軽い閉じ方に任せ、置き場は CSS のアンカー配置が決める。

/**
 * `nextMenuItemIndex(key, index, count)` は、↑↓（端で折り返す）・Home・End で移る先の項目の位置を返し、扱わないキーは `undefined`。
 * 開いたら最初の項目へフォーカスを移し、項目を押したら閉じる。フォーカスがメニューから「⋯」以外へ出たら（Tab など）閉じる。
 * 閉じたときにフォーカスがメニューの中か `body` にあれば「⋯」へ戻す（外のクリックで移った先は奪わない）。
 * 修飾キー（⌃・⌥・⌘）付きのキーは扱わずに通し、主の script の keydown が受ける。
 */
export function roomMenuScript(): string {
  return `  function nextMenuItemIndex(key, index, count) {
    if (count === 0) return undefined;
    switch (key) {
      case "ArrowDown":
        return index < 0 || index >= count - 1 ? 0 : index + 1;
      case "ArrowUp":
        return index <= 0 ? count - 1 : index - 1;
      case "Home":
        return 0;
      case "End":
        return count - 1;
      default:
        return undefined;
    }
  }
  document.querySelectorAll(".room-menu").forEach((menu) => {
    const more = menu.closest(".sidebar-row").querySelector(".row-more");
    const items = [...menu.querySelectorAll("[role='menuitem']")];
    menu.addEventListener("toggle", (event) => {
      if (event.newState === "open") {
        items[0]?.focus();
      } else if (menu.contains(document.activeElement) || document.activeElement === document.body) {
        more.focus();
      }
    });
    menu.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest("[role='menuitem']") !== null) menu.hidePopover();
    });
    menu.addEventListener("keydown", (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      const next = nextMenuItemIndex(event.key, items.indexOf(document.activeElement), items.length);
      if (next === undefined) return;
      event.preventDefault();
      items[next].focus();
    });
    menu.addEventListener("focusout", (event) => {
      const to = event.relatedTarget;
      if (!menu.matches(":popover-open") || to === more || (to instanceof Node && menu.contains(to))) return;
      menu.hidePopover();
    });
  });`
}
