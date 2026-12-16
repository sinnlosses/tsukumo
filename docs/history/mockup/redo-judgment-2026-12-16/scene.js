// 「手順」の面の1段の図で、どの帯を差し戻しのやり直しとみなすかの判定の候補を、同じ並びで描き分ける見本の場面。
// 描き方（帯を縦に積む・やり直しの帯の頭に戻りの印・差し戻した帯の末尾に「差し戻し」）は ADR 0132 のまま。変えるのは判定だけ。
// ?scene=<並び>-<判定>  並び: ps（pstack 流・直し1回）・tf（task-flow・差し戻し1回）・ln（同じ種類が段を分けて順に回る）
//                       判定: now（今）・a1（案1 段の頭と違う種類だけ）・a2（案2 名札の「直し」）
// タスク・数値はすべて架空。

const [flow, rule] = (new URLSearchParams(location.search).get("scene") ?? "ps-now").split("-")
const stage = document.getElementById("stage")

const icon = (name) => `<svg class="i s" aria-hidden="true"><use href="#i-${name}"/></svg>`
const dot = (state = "") => `<span class="dot ${state}"></span>`
const LEAD = {
  run: () => dot(),
  done: () => `<span class="ok">${icon("check")}</span>`,
  back: () => `<span class="ok">${icon("check")}</span>`,
  wait: () => dot("wait"),
}
const tailOf = (a) => ({ run: "作業中", wait: "待ち", done: a.min, back: "差し戻し" })[a.state]
const band = (a) => {
  const redo = a.redo ? `<span class="redo" title="差し戻しのやり直し">${icon("undo")}</span>` : ""
  return `<button class="agent ${a.state}${a.chosen ? " chosen" : ""}" type="button" title="${a.type}" style="grid-column:${a.col} / span ${a.span ?? 1};grid-row:${a.row ?? 1}">${LEAD[a.state]()}${redo}<b>${a.label}</b><span class="ty">${a.model}</span><span class="tm ${a.state}">${tailOf(a)}</span></button>`
}
const phaseCell = (s) => {
  const time = s.state === "done" ? `${s.min}分` : s.state === "run" ? `${s.min}分〜` : ""
  const lead = s.state === "done" ? `<span class="ok">${icon("check")}</span>` : ""
  const style = s.state === "run" ? ` style="--at:${s.at}%"` : ""
  return `<div class="ph ${s.state ?? "next"}"${style}><i></i><span class="nm">${lead}<span>${s.name}</span></span><span class="t">${time}</span></div>`
}
const columnOf = (s) =>
  s.state === "run" ? "minmax(max-content, 1.3fr)" : s.state === "done" ? "minmax(0, 1fr)" : "minmax(max-content, 0.5fr)"

/* ---------- 並び ---------- */
const P = "pstack:poteto-agent"
const FLOWS = {
  /** pstack 流: 設計・実装・検証・直しが全部同じ種類。検証 1 が FAIL で直し 1 が回り、検証 2 が作業中。 */
  ps: {
    id: "T-512",
    title: "通知の設定を利用者ごとに分ける",
    stages: [
      { name: "設計", state: "done", min: 6 },
      { name: "型を足す", state: "done", min: 8 },
      { name: "画面を替える", state: "done", min: 7 },
      { name: "検証", state: "run", min: 12, at: 70 },
      { name: "マージ" },
    ],
    agents: [
      { label: "設計", model: "Opus 5.5", type: P, state: "done", min: "6分", col: 1 },
      { label: "実装", model: "Opus 5.5", type: P, state: "done", min: "15分", col: 2, span: 2 },
      { label: "検証 1", model: "Opus 5.5", type: P, state: "done", min: "5分", col: 4, row: 1 },
      { label: "直し 1", model: "Opus 5.5", type: P, state: "done", min: "4分", col: 4, row: 2 },
      { label: "検証 2", model: "Opus 5.5", type: P, state: "run", col: 4, row: 3, chosen: true },
    ],
    // 判定ごとの辺（`from` が差し戻した帯、`to` がやり直しの帯。添字は agents の並び）。probe の表と同じ
    edges: {
      now: [[0, 1], [1, 2], [2, 3], [3, 4]],
      a1: [],
      a2: [[2, 3]],
    },
  },
  /** task-flow: 実装役が実装 1〜3 を回し、レビューで差し戻されて直し 1、レビュー 2 が作業中。 */
  tf: {
    id: "T-412",
    title: "検索の索引を作り直す",
    stages: [
      { name: "索引の形を決める", state: "done", min: 6 },
      { name: "書き込みを差し替える", state: "done", min: 8 },
      { name: "読み出しを差し替える", state: "done", min: 5 },
      { name: "レビュー", state: "run", min: 9, at: 70 },
      { name: "振り返り" },
      { name: "マージ" },
    ],
    agents: [
      { label: "実装役", model: "Sonnet 5.5", type: "tsukumo-workflow:implementer", state: "done", min: "19分", col: 1, span: 3 },
      { label: "レビュー役 1", model: "Opus 5.5", type: "tsukumo-workflow:acceptor", state: "done", min: "3分", col: 4, row: 1 },
      { label: "直し 1", model: "Sonnet 5.5", type: "tsukumo-workflow:implementer", state: "done", min: "4分", col: 4, row: 2 },
      { label: "レビュー役 2", model: "Opus 5.5", type: "tsukumo-workflow:acceptor", state: "run", col: 4, row: 3, chosen: true },
    ],
    edges: { now: [[1, 2]], a1: [[1, 2]], a2: [[1, 2]] },
  },
  /** 同じ種類が段を分けて順に回る: フェーズごとに別の実装役を起こすワークフロー（疑似セッションの work-strip-lanes-five の T-a の形）。 */
  ln: {
    id: "T-431",
    title: "設定の画面を2つに分ける",
    stages: [
      { name: "表示を分ける", state: "done", min: 7 },
      { name: "保存を分ける", state: "done", min: 9 },
      { name: "レビュー", state: "run", min: 4, at: 40 },
      { name: "マージ" },
    ],
    agents: [
      { label: "実装役", model: "Sonnet 5.5", type: "fake-plugin:implementer", state: "done", min: "7分", col: 1 },
      { label: "実装役", model: "Sonnet 5.5", type: "fake-plugin:implementer", state: "done", min: "9分", col: 2 },
      { label: "レビュー役", model: "Opus 5.5", type: "fake-plugin:reviewer", state: "run", col: 3, chosen: true },
    ],
    edges: { now: [[0, 1]], a1: [], a2: [] },
  },
}

const shown = FLOWS[flow]
const edges = shown.edges[rule]
const sendsBack = new Set(edges.map(([from]) => from))
const redoes = new Set(edges.map(([, to]) => to))
const agents = shown.agents.map((a, i) => ({
  ...a,
  state: sendsBack.has(i) && a.state === "done" ? "back" : a.state,
  redo: redoes.has(i),
}))
const cols = shown.stages.map(columnOf).join(" ")
const done = shown.stages.filter((s) => s.state === "done").length

stage.innerHTML = `
<div class="board f solo" aria-label="依頼の手順">
  <div class="board-top"><span class="ttl">依頼の手順</span></div>
  <div class="lane-list">
    <div class="lane-open">
      <section class="lane" aria-label="${shown.id} ${shown.title}">
        <div class="lane-head is-shown" role="button" tabindex="0" aria-pressed="true">
          <span class="mark sm"></span><span class="lid">${shown.id}</span><span class="ltitle">${shown.title}</span>
          <span class="shown">${icon("check")}ピルに表示中</span>
          <span class="gap"></span><span class="pos">${done + 1}/${shown.stages.length}</span>
        </div>
        <div class="phases" style="grid-template-columns:${cols}">${shown.stages.map(phaseCell).join("")}</div>
        <div class="agents" style="grid-template-columns:${cols}">${agents.map(band).join("")}</div>
      </section>
    </div>
  </div>
</div>`
