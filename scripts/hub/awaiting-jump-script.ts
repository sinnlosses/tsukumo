// 格子のページの script に差す、答え待ちの件数・次の答え待ちの部屋の選び方・頭のボタンとタブの題の描き込みの断片。
// 主の script の `roomStatuses`（`roomStatusScript`）を使い、その宣言より後ろに差す。

/**
 * `countAwaiting` は `roomStatuses` の答え待ちの数。
 * `nextAwaitingPort(ports, room)` は並び（`ports`）の順で `room` の次の答え待ちの部屋の port で、最後の次は最初へ戻る。
 * 答え待ちが `room` だけならその port、無ければ `"none"`。並びは状態で動かさない。
 * `drawAwaitingJump` は頭の `.jump-awaiting` を件数つきで出し入れし（語が隠れる幅のために `aria-label` にも件数を入れる）、タブの題を「? n · 元の題」にする。0件なら元の題。
 * 元の題は差した時点の `document.title` で、状態の語の受け取りのたびに `drawAwaitingJump` を呼ぶ。
 */
export function awaitingJumpScript(): string {
  return `  const baseTitle = document.title;
  function countAwaiting() {
    return roomStatuses.filter((entry) => entry.status === "awaiting-answer").length;
  }
  function nextAwaitingPort(ports, room) {
    const start = ports.indexOf(room);
    for (let step = 1; step <= ports.length; step++) {
      const index = (start + step) % ports.length;
      if (roomStatuses[index].status === "awaiting-answer") return ports[index];
    }
    return "none";
  }
  function drawAwaitingJump() {
    const count = countAwaiting();
    const button = document.querySelector(".jump-awaiting");
    if (button) {
      button.hidden = count === 0;
      button.querySelector(".jump-count").textContent = String(count);
      button.setAttribute("aria-label", "答え待ち " + count);
    }
    document.title = count === 0 ? baseTitle : "? " + count + " · " + baseTitle;
  }
  drawAwaitingJump();`
}
