// 格子のページの script に差す、サイドバーの幅（`--list-width`）の断片。
// `listWidthScript` は可動域と localStorage への写しで DOM に触れず、`listResizerScript` がつまみの操作をつなぐ。

/** localStorage にサイドバーの幅（px の数の文字列）を写す鍵。格子を開き直しても残す。 */
const LIST_WIDTH_STORAGE_KEY = "tsukumo-hub-list-width"

const LIST_MIN_WIDTH_PX = 240

/** 覚えた幅が無いときの幅。ビューポートの幅に掛ける率と、その下限・上限。 */
const LIST_DEFAULT_RATIO = 0.24
const LIST_DEFAULT_MIN_PX = 280
const LIST_DEFAULT_MAX_PX = 400

/**
 * 選んだ部屋の iframe に残す幅の下限。部屋の画面は 760px 以下で狭い画面の並びに切り替わる
 * （docs/requirements.md「画面レイアウト」）。
 */
const ROOM_WIDE_MIN_WIDTH_PX = 761

/** 舞台 `.hub-stage` の余白。一覧の表示の `.room[data-selected]` の `inset` も同じ幅にする（`roomGridCss`）。 */
export const HUB_STAGE_PADDING_PX = 10

/** 部屋の枠（`.room` の `border`）の太さ。 */
const ROOM_BORDER_PX = 1

/**
 * ビューポートの幅のうち、サイドバー（`--list-width`。右の線を含む）と部屋の iframe のどちらにも入らない幅。
 * 舞台の左右の余白と、部屋の枠の左右。
 */
const LIST_VIEW_GUTTER_PX = 2 * HUB_STAGE_PADDING_PX + 2 * ROOM_BORDER_PX

/** ←→ で動かす幅。タスクのモーダルの一覧の仕切りと同じ。 */
const LIST_WIDTH_STEP_PX = 24

/** 覚えた幅が無いときの `--list-width`。script が動く前の幅で、`listWidthRange` の既定と同じ式。 */
export const LIST_DEFAULT_WIDTH_CSS = `clamp(${String(LIST_DEFAULT_MIN_PX)}px, ${String(LIST_DEFAULT_RATIO * 100)}vw, ${String(LIST_DEFAULT_MAX_PX)}px)`

/**
 * `listWidthRange(saved, viewportWidth)` は、覚えた幅（無ければ既定）を可動域に収めた今の幅と、可動域の下限・上限を返す。
 * 部屋に `ROOM_WIDE_MIN_WIDTH_PX` を残せないビューポートでは上限が下限と同じになり、サイドバーは下限まで詰まる。
 * 格子のあいだも同じ式で、舞台に `ROOM_WIDE_MIN_WIDTH_PX` 以上が残るのでマスの列の下限を割らない。
 * `readSavedListWidth()` は写した幅を読み、無い・読めない・正の数でなければ `undefined`。
 * `saveListWidth(width)` は幅を写し、`undefined` なら鍵を消す。ストレージが使えなくても投げない。
 */
export function listWidthScript(): string {
  return `  const listWidthStorageKey = ${JSON.stringify(LIST_WIDTH_STORAGE_KEY)};
  function listWidthRange(saved, viewportWidth) {
    const min = ${String(LIST_MIN_WIDTH_PX)};
    const max = Math.max(min, viewportWidth - ${String(LIST_VIEW_GUTTER_PX + ROOM_WIDE_MIN_WIDTH_PX)});
    const wanted = saved ?? Math.min(${String(LIST_DEFAULT_MAX_PX)}, Math.max(${String(LIST_DEFAULT_MIN_PX)}, viewportWidth * ${String(LIST_DEFAULT_RATIO)}));
    return { now: Math.round(Math.min(max, Math.max(min, wanted))), min, max };
  }
  function readSavedListWidth() {
    try {
      const saved = Number(localStorage.getItem(listWidthStorageKey) ?? "");
      return Number.isFinite(saved) && saved > 0 ? saved : undefined;
    } catch {
      return undefined;
    }
  }
  function saveListWidth(width) {
    try {
      if (width === undefined) {
        localStorage.removeItem(listWidthStorageKey);
      } else {
        localStorage.setItem(listWidthStorageKey, String(width));
      }
    } catch {}
  }`
}

/**
 * つまみ（サイドバーの右の縁の `.list-resizer`）の操作。主の script の後ろに差し、`listWidthScript` の関数を使う。
 * 今の幅は `body` の `--list-width` に書き、つまみの `aria-valuenow`・`aria-valuemin`・`aria-valuemax` と `data-width` に載せる。
 * ドラッグのあいだは `body` に `is-resizing-list` を付け、離したときに幅を写す。
 * ダブルクリックで覚えた幅を忘れて既定に戻し、フォーカスしたつまみの ←→・Home・End でも動かす。
 * ビューポートの幅が変わったら、覚えた幅はそのままに今の可動域へ収め直す。
 */
export function listResizerScript(): string {
  return `  const listResizer = document.querySelector(".list-resizer");
  let listWidth = readSavedListWidth();
  function drawListWidth() {
    const range = listWidthRange(listWidth, innerWidth);
    document.body.style.setProperty("--list-width", range.now + "px");
    if (listResizer !== null) {
      listResizer.setAttribute("aria-valuenow", String(range.now));
      listResizer.setAttribute("aria-valuemin", String(range.min));
      listResizer.setAttribute("aria-valuemax", String(range.max));
      listResizer.dataset.width = range.now + "px";
    }
    return range;
  }
  function setListWidth(width) {
    listWidth = listWidthRange(width, innerWidth).now;
    drawListWidth();
  }
  drawListWidth();
  addEventListener("resize", () => {
    drawListWidth();
  });
  if (listResizer !== null) {
    let resizeFrom;
    listResizer.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      resizeFrom = { x: event.clientX, width: drawListWidth().now };
      listResizer.setPointerCapture(event.pointerId);
      document.body.classList.add("is-resizing-list");
      event.preventDefault();
    });
    listResizer.addEventListener("pointermove", (event) => {
      if (resizeFrom === undefined) return;
      setListWidth(resizeFrom.width + event.clientX - resizeFrom.x);
    });
    const endResize = () => {
      if (resizeFrom === undefined) return;
      resizeFrom = undefined;
      document.body.classList.remove("is-resizing-list");
      saveListWidth(listWidth);
    };
    listResizer.addEventListener("pointerup", endResize);
    listResizer.addEventListener("pointercancel", endResize);
    listResizer.addEventListener("dblclick", () => {
      listWidth = undefined;
      saveListWidth(undefined);
      drawListWidth();
    });
    listResizer.addEventListener("keydown", (event) => {
      const range = drawListWidth();
      const next = {
        ArrowLeft: range.now - ${String(LIST_WIDTH_STEP_PX)},
        ArrowRight: range.now + ${String(LIST_WIDTH_STEP_PX)},
        Home: range.min,
        End: range.max,
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      setListWidth(next);
      saveListWidth(listWidth);
    });
  }`
}
