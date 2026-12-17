// レーンが決着する前に新しい依頼を出した直後のピル・プルダウン・「手順」の面 — 見本の場面を組み立てる。値と会話はすべて架空。
// ?scene=now|a1|a2|b|c &view=menu|board &w=wide|narrow

const query = new URLSearchParams(location.search)
const scene = query.get("scene") ?? "now"
const view = query.get("view") ?? "menu"
const phone = query.get("w") === "narrow"
const stage = document.getElementById("stage")
const boardOpen = view === "board"
/** レーンの並びが残る場面（プルダウンがある場面）。 */
const keepsLanes = ["a1", "a2", "b"].includes(scene)
const menuOpen = view === "menu" && keepsLanes
/** 新しい依頼が始まった場面（案B だけは割り込みになり、前の依頼が続く）。 */
const newRequest = scene !== "b"

const icon = (name, small = false) =>
  `<svg class="i${small ? " s" : ""}" aria-hidden="true"><use href="#i-${name}"/></svg>`
const chev = (up = false) => icon(up ? "chev-up" : "chev-down", true).replace('class="i s"', 'class="i s chev"')

/* ---------- 題材（前の依頼は 13:00 に開始、新しい依頼は 13:31、いまは 13:32） ---------- */
const LANE_A = {
  id: "T-412",
  title: "検索の索引を作り直す",
  elapsed: "30分17秒",
  stages: [
    { id: "impl-1", name: "索引の形を決める", state: "done", min: 8 },
    { id: "impl-2", name: "書き込みを差し替える", state: "done", min: 11 },
    { id: "impl-3", name: "読み出しを差し替える", state: "done", min: 6 },
    { id: "review", name: "レビュー", state: "run", min: 4, at: 40 },
    { id: "retro", name: "振り返り" },
    { id: "ship", name: "マージ" },
  ],
  agents: [
    { role: "実装役", model: "Sonnet 5.5", from: 1, span: 3, state: "done" },
    { role: "レビュー役", model: "Opus 5.5", from: 4, span: 1, state: "run" },
  ],
  statement: { dir: "src/search/", file: "query-plan.ts", sec: "6秒", kind: "read" },
}
const LANE_B = {
  id: "T-415",
  title: "結果の並び順を調整する",
  status: "waiting",
  elapsed: "28分40秒",
  stages: [
    { id: "impl-1", name: "並び順の規則を足す", state: "done", min: 7 },
    { id: "impl-2", name: "画面の並びに反映する", state: "done", min: 9 },
    { id: "review", name: "レビュー", state: "done", min: 6 },
    { id: "retro", name: "振り返り", state: "done", min: 3 },
    { id: "ship", name: "マージ", state: "wait" },
  ],
  agents: [
    { role: "実装役", model: "Sonnet 5.5", from: 1, span: 2, state: "done" },
    { role: "レビュー役", model: "Opus 5.5", from: 3, span: 1, state: "done" },
    { role: "振り返り役", model: "Sonnet 5.5", from: 4, span: 1, state: "done" },
  ],
}
const LANE_C = {
  id: "T-418",
  title: "絞り込みのチップを追加する",
  elapsed: "27分02秒",
  stages: [
    { id: "impl-1", name: "チップの部品を作る", state: "done", min: 12 },
    { id: "impl-2", name: "絞り込みに配線する", state: "run", min: 15, at: 60 },
    { id: "review", name: "レビュー" },
    { id: "retro", name: "振り返り" },
    { id: "ship", name: "マージ" },
  ],
  agents: [{ role: "実装役", model: "Sonnet 5.5", from: 1, span: 2, state: "run" }],
  statement: { dir: "src/search/filter/", file: "chip.tsx", sec: "9秒", kind: "edit" },
}
/** 新しい依頼のメインのワークプラン（2フェーズ）。 */
const MAIN = {
  id: "メイン",
  main: true,
  title: "ログの出力先を調べて",
  stages: [
    { id: "find", name: "出力先の設定を探す", state: "run", min: 1, at: 30 },
    { id: "answer", name: "まとめて答える" },
  ],
  agents: [],
  statement: { dir: "src/log/", file: "config.ts", sec: "3秒", kind: "read" },
}
/** 前の依頼のレーン。行の並びはレーンの開始の順（ADR 0130）。 */
const LANES = [LANE_A, LANE_B, LANE_C]
const OLD_REQUEST = "/next-task（並行 3 件）"
const NEW_REQUEST = "ログの出力先を調べて"

const currentIndex = (lane) => lane.stages.findIndex((s) => ["run", "stop", "wait"].includes(s.state))
const currentOf = (lane) => lane.stages[currentIndex(lane)]
const positionOf = (lane) => `${currentIndex(lane) + 1}/${lane.stages.length}`
const fractionOf = (lane) => {
  if (lane.status === "waiting") return 1
  const done = lane.stages.filter((s) => s.state === "done").length
  const cur = currentOf(lane)
  return (done + (cur && cur.state === "run" ? (cur.at ?? 0) / 100 : 0)) / lane.stages.length
}

/** ピルに表示中のレーン。案A の閉じた形は新しい依頼（メイン）、「手順」を開いた形は T-412 を選んだ形。 */
const shown = scene === "b" ? LANE_A : boardOpen ? LANE_A : MAIN
/** 場面ごとの並び。sections は見出しとレーンの組。 */
const SECTIONS = {
  a1: [{ group: true, items: [LANE_A, LANE_B, LANE_C, MAIN] }],
  a2: [
    { head: "この依頼", items: [MAIN] },
    { head: "前の依頼のレーン", sub: `${OLD_REQUEST.replace("（並行 3 件）", "")} · 13:00`, items: LANES },
  ],
  b: [{ items: LANES }],
}
const ELAPSED = newRequest ? "1分" : "32分"
const REMAINING = newRequest ? "2〜4分" : "8〜14分"

/* ---------- 下線と印 ---------- */
const track = (lane) =>
  `<div class="track">${lane.stages
    .map((s) => `<span class="${s.state ?? ""}"${s.state === "run" ? ` style="--at:${s.at}%"` : ""}></span>`)
    .join("")}</div>`
/** レーンの状態の印。動いている＝点・マージ待ち＝差し色の輪（未決の印の仮の形）。 */
const laneMark = (lane) =>
  lane.status === "waiting" ? `<span class="mark sm wait" title="マージ待ち"></span>` : `<span class="mark sm"></span>`
/** 引き金の中のほかのレーンの印（ADR 0131）。マージ待ちは輪、動いているレーンは進んだ割合の横棒。 */
const otherMark = (lane) =>
  lane.status === "waiting"
    ? `<span class="om wait" title="${lane.id} マージ待ち"></span>`
    : `<span class="om run${lane.main ? " main" : ""}" style="--f:${Math.round(fractionOf(lane) * 100)}%" title="${lane.id}"></span>`
const stepsButton = (label) =>
  `<button class="steps${label === "" ? " only" : ""}" type="button" aria-expanded="${boardOpen}" aria-label="手順">${label}${chev(boardOpen)}</button>`
const nowText = (s) =>
  `<span class="now"><span class="kind" title="${s.kind === "edit" ? "書き換え" : "読み取り"}">${icon(s.kind, true)}</span><span class="path dir">${s.dir}</span><span class="file">${s.file}</span><span class="num">${s.sec}</span></span>`
const parallelText = `<span class="now"><span>エージェント <span class="num">3</span> 件 が 並んで動いています</span></span>`
const rightEnd = (pos) =>
  `${pos ? `<span class="pos">${pos}</span><span class="dotsep">·</span><span class="meta">あと<span class="num">${REMAINING}</span></span><span class="dotsep">·</span>` : ""}<span class="meta">経過<span class="num">${ELAPSED}</span></span>`

/** 引き金の中に並べるほかのレーン。案A2 はメインとレーンの間に区切りを置く。 */
const othersOf = (lane) => {
  const all = scene === "a2" ? [MAIN, ...LANES] : scene === "a1" ? [...LANES, MAIN] : LANES
  const rest = all.filter((l) => l !== lane)
  return rest
    .map((l, i) => {
      const split = scene === "a2" && i > 0 && (rest[i - 1].main === true) !== (l.main === true)
      return `${split ? '<span class="om-split"></span>' : ""}${otherMark(l)}`
    })
    .join("")
}
const trigger = (lane) =>
  `<button class="lane-pick meter-pick" type="button" aria-haspopup="menu" aria-expanded="${menuOpen}"><span class="lid${lane.main ? " main" : ""}">${lane.id}</span><span class="others" aria-hidden="true">${othersOf(lane)}</span>${chev(menuOpen)}</button>`

/** レーンの並びのあるピル（ADR 0131 の案E の形）。 */
const pillLanes = () => {
  const lane = shown
  if (phone) {
    return `<section class="pill pick" aria-label="進み具合">${trigger(lane)}<span class="head cut">${currentOf(lane).name}</span><span class="gap"></span><span class="pos">${positionOf(lane)}</span>${stepsButton("")}${track(lane)}</section>`
  }
  return `<section class="pill e" aria-label="進み具合">
    <span class="mark"></span>${trigger(lane)}
    <span class="head">${currentOf(lane).name}</span><span class="sep"></span>${nowText(lane.statement)}
    <span class="gap"></span>${rightEnd(positionOf(lane))}${stepsButton("手順")}${track(lane)}
  </section>`
}
/** レーンの並びの無いピル。今の形はメインのワークプランも空で見出しが「作業中」、案C はメインの2フェーズだけ。 */
const pillPlain = () => {
  const head = scene === "now" ? "作業中" : currentOf(MAIN).name
  const pos = scene === "now" ? "" : positionOf(MAIN)
  if (phone) {
    return `<section class="pill plain" aria-label="進み具合"><span class="mark"></span><span class="head cut">${head}</span><span class="gap"></span>${pos ? `<span class="pos">${pos}</span>` : ""}${stepsButton("")}${pos ? track(MAIN) : ""}</section>`
  }
  return `<section class="pill" aria-label="進み具合">
    <span class="mark"></span><span class="head">${head}</span><span class="sep"></span>${parallelText}
    <span class="gap"></span>${rightEnd(pos)}${stepsButton("手順")}${pos ? track(MAIN) : ""}
  </section>`
}

/* ---------- プルダウンの一覧 ---------- */
const stateText = (lane) =>
  lane.status === "waiting"
    ? `<span class="st wait">マージ待ち</span>`
    : `<span class="st">${currentOf(lane).name}</span>`
const whoText = (lane) => {
  if (lane.main) return `<span class="who">メイン</span>`
  if (lane.status === "waiting") return `<span class="who">メインがマージする</span>`
  return `<span class="who">${lane.agents.find((a) => a.state === "run").role}</span>`
}
/** 1行のレーン。プルダウンの一覧と「手順」の面の畳んだレーンが同じ行を使う。 */
const laneRow = (lane, { selected = false, menu = false } = {}) => `
  <div class="lane-row ${lane.status ?? "run"}${selected ? " sel" : ""}${lane.main ? " main" : ""}" role="${menu ? "menuitemradio" : "button"}" tabindex="${menu ? -1 : 0}" ${menu ? `aria-checked="${selected}"` : 'aria-expanded="false"'}>
    ${laneMark(lane)}<span class="lid">${lane.id}</span><span class="ltitle">${lane.title}</span>${track(lane)}${stateText(lane)}${whoText(lane)}<span class="pos">${positionOf(lane)}</span>
  </div>`
const groupHead = (text, sub) => `<div class="group-head"><b>${text}</b>${sub ? `<span>${sub}</span>` : ""}</div>`
/** 案A1 の並び: 1つ目の要素が並行の群（前の依頼のレーン3本＋この依頼の調べ）、2つ目が「まとめて答える」。 */
const a1Head = `<div class="group-head"><span class="gpos">1/2</span><b>並行の群</b><span>前の依頼のレーン 3 本とこの依頼の調べ</span></div>`
const a1Tail = `<div class="lane-row next-step" aria-disabled="true"><span class="mark sm next"></span><span class="gpos">2/2</span><span class="ltitle">まとめて答える</span><span class="st quiet">群が全部決着してから</span></div>`

const sectionsHtml = (row) =>
  SECTIONS[scene]
    .map((section) => {
      const head = section.group ? a1Head : section.head ? groupHead(section.head, section.sub) : ""
      return `${head}${section.items.map(row).join("")}${section.group ? a1Tail : ""}`
    })
    .join("")
const laneMenu = () => `
<div class="lane-menu" role="menu" aria-label="表示するレーン">
  ${sectionsHtml((l) => laneRow(l, { selected: l === shown, menu: true }))}
</div>`

/* 狭い画面の一覧: 下から上がる板。行は2行（ID と題、今のフェーズと位置） */
const laneOpt = (lane, selected) => `
  <div class="lane-opt${selected ? " on" : ""}" role="menuitemradio" aria-checked="${selected}">${laneMark(lane)}<span class="lid${lane.main ? " main" : ""}">${lane.id}</span><span class="ltitle">${lane.title}</span><span class="check">${selected ? icon("check", true) : ""}</span><span class="sub">${stateText(lane)}<span class="pos">${positionOf(lane)}</span></span></div>`
const laneMenuSheet = () => `
<div class="veil"></div>
<div class="menu-sheet" role="menu" aria-label="レーンを選ぶ">
  <b class="menu-sheet-head">レーンを選ぶ</b>
  <div class="opts">${sectionsHtml((l) => laneOpt(l, l === shown))}</div>
</div>`

/* ---------- 「手順」の面: 選んだ1本だけ1段の図で開く（ADR 0131 の案F の形） ---------- */
const phaseCell = (s, useId) => {
  const time = s.state === "done" ? `${s.min}分` : s.state === "run" ? `${s.min}分〜` : s.state === "wait" ? "待ち" : ""
  const lead = s.state === "done" ? `<span class="ok">${icon("check", true)}</span>` : ""
  return `<div class="ph ${s.state ?? "next"}"${s.state === "run" ? ` style="--at:${s.at}%"` : ""}><i></i><span class="nm">${lead}<span>${useId ? s.id : s.name}</span></span><span class="t">${time}</span></div>`
}
const agentBar = (a) => {
  const lead = a.state === "done" ? `<span class="ok">${icon("check", true)}</span>` : `<span class="dot"></span>`
  return `<button class="agent ${a.state}${a.state === "run" ? " chosen" : ""}" type="button" style="grid-column:${a.from} / span ${a.span}">${lead}<b>${a.role}</b><span class="ty">${a.model}</span><span class="tm">${a.state === "done" ? "済み" : "作業中"}</span></button>`
}
const columnsOf = (lane) =>
  lane.stages
    .map((s) => (s.state === "run" ? "minmax(max-content, 1.3fr)" : s.state === "done" ? "minmax(0, 1fr)" : "minmax(max-content, 0.5fr)"))
    .join(" ")
const diagram = (lane, useId = false) => `
  <div class="phases" style="grid-template-columns:${columnsOf(lane)}">${lane.stages.map((s) => phaseCell(s, useId)).join("")}</div>
  <div class="agents" style="grid-template-columns:${columnsOf(lane)}">${lane.agents.map(agentBar).join("")}</div>`

const HANDS = {
  "T-412": {
    who: "レビュー役",
    type: "Opus 5.5",
    count: 17,
    rows: [
      { state: "done", tool: "Bash", dir: "", file: "git diff main...HEAD --stat", tm: "3秒" },
      { state: "done", tool: "Read", dir: "src/search/", file: "index-reader.ts" },
      { state: "done", tool: "Bash", dir: "", file: "pnpm run test test/search（212 件）", tm: "38秒" },
      { state: "run", tool: "Read", dir: "src/search/", file: "query-plan.ts", tm: "6秒" },
    ],
  },
  "T-418": {
    who: "実装役",
    type: "Sonnet 5.5",
    count: 41,
    rows: [
      { state: "done", tool: "Read", dir: "src/search/filter/", file: "filter-state.ts" },
      { state: "done", tool: "Edit", dir: "src/search/filter/", file: "filter-state.ts" },
      { state: "done", tool: "Bash", dir: "", file: "pnpm run test test/search/filter（36 件）", tm: "24秒" },
      { state: "run", tool: "Edit", dir: "src/search/filter/", file: "chip.tsx", tm: "9秒" },
    ],
  },
}
const hand = (lane) => {
  const h = HANDS[lane.id]
  return `
<div class="hand inline" aria-label="手元">
  <div class="hh"><span class="ttl">手元</span><b>${h.who}</b><span class="ty">${h.type}</span><span class="tm">操作 ${h.count}</span></div>
  <ol>${h.rows
    .map(
      (r) =>
        `<li class="${r.state === "done" ? "" : r.state}">${r.state === "run" ? '<span class="dot"></span>' : `<span class="ok">${icon("check", true)}</span>`}<span class="tool">${r.tool}</span><span class="tgt"><span class="dir">${r.dir}</span>${r.file}</span><span class="tm">${r.tm ?? ""}</span></li>`,
    )
    .join("")}</ol>
</div>`
}
const openLane = (lane) => `
<div class="lane-open">
  <section class="lane" aria-label="${lane.id} ${lane.title}">
    <div class="lane-head is-shown" role="button" tabindex="0" aria-pressed="true">
      ${laneMark(lane)}<span class="lid">${lane.id}</span><span class="ltitle">${lane.title}</span>
      <span class="shown">${icon("check", true)}ピルに表示中</span><span class="gap"></span><span class="pos">${positionOf(lane)}</span>
    </div>
    ${diagram(lane)}
  </section>
  ${hand(lane)}
</div>`
const keys = `<div class="keys"><span><kbd>↑</kbd><kbd>↓</kbd>開くレーン</span><span><kbd>←</kbd><kbd>→</kbd>エージェント</span><span><kbd>Esc</kbd>閉じる</span></div>`
const boardTop = () =>
  `<div class="board-top"><span class="ttl">依頼の手順<span class="req-name">${newRequest ? NEW_REQUEST : OLD_REQUEST}</span></span><span class="tm">経過<span class="num">${ELAPSED}</span></span></div>`
const boardLanes = () => `
<div class="board f" aria-label="依頼の手順">
  ${boardTop()}
  <div class="lane-list">${sectionsHtml((lane) => (lane === shown ? openLane(lane) : laneRow(lane)))}</div>
  ${keys}
</div>`

/* 今の形と案C: 並びが空なので、ワークフロースクリプトの実行を素の図で新しい順に並べる（開いた1本と、畳んだ1行） */
const RUNS = [
  { lane: LANE_C, open: true },
  { lane: LANE_B, agents: 1, duration: "28分40秒" },
  { lane: LANE_A, agents: 1, duration: "30分17秒" },
]
const runName = (lane) =>
  scene === "c"
    ? `<span class="lid">${lane.id}</span><span class="ltitle">${lane.title}</span><span class="wf">task-flow</span>`
    : `<span class="ltitle">task-flow</span>`
const runRow = (run) => `
  <div class="run-row" role="button" tabindex="0">${runName(run.lane)}<span class="q">エージェント ${run.agents} 件</span><span class="gap"></span><span class="tm">${run.duration}</span></div>`
const runOpen = (lane) => `
<div class="lane-open">
  <section class="lane" aria-label="${lane.id} の実行">
    <div class="lane-head">${runName(lane)}<span class="gap"></span><span class="pos">${positionOf(lane)}</span></div>
    ${diagram(lane, true)}
  </section>
  ${hand(lane)}
</div>`
const mainOneRow = () => `
<section class="lane main-plan" aria-label="この依頼のワークプラン">
  <div class="lane-head"><span class="mark sm"></span><span class="lid main">メイン</span><span class="ltitle">${NEW_REQUEST}</span><span class="gap"></span><span class="pos">${positionOf(MAIN)}</span></div>
  <div class="phases" style="grid-template-columns:${columnsOf(MAIN)}">${MAIN.stages.map((s) => phaseCell(s, false)).join("")}</div>
</section>`
const boardRaw = () => `
<div class="board f" aria-label="依頼の手順">
  ${scene === "now" ? `<div class="board-top"><span class="ttl">依頼の手順</span><span class="tm">経過<span class="num">${ELAPSED}</span></span></div>` : boardTop()}
  ${scene === "c" ? mainOneRow() : ""}
  <div class="lane-list">${RUNS.map((run) => (run.open ? runOpen(run.lane) : runRow(run))).join("")}</div>
  ${keys}
</div>`

/* 狭い画面の板: レーンを縦に重ねたフェーズの一覧（図は出さない。ADR 0081 の狭い画面の決定のまま）。開くのは選んだ1本だけ */
const stepItem = (lane, s, useId = false) => {
  const name = useId ? s.id : s.name
  if (s.state === "done") return `<li>${icon("check", true)}<span class="n">${name}</span><span class="tm">${s.min}分</span></li>`
  if (s.state === "wait") return `<li class="now wait"><span class="mark sm wait"></span><span class="n">${name}</span><span class="who">メインのマージ待ち</span></li>`
  if (s.state === "run") {
    const who = lane.main ? "メイン" : lane.agents.find((a) => a.state === "run").role
    return `<li class="now"><span class="mark"></span><span class="n">${name}</span><span class="who">${who}</span><span class="tm">${s.min}分〜</span></li>`
  }
  return `<li class="next"><span class="mark next"></span><span class="n">${name}</span></li>`
}
const sheetLaneOpen = (lane, head, useId = false) => `
<section class="sheet-lane open">
  <div class="sheet-lane-head">${head}<span class="tm">${positionOf(lane)}</span></div>
  <ol class="step-list">${lane.stages.map((s) => stepItem(lane, s, useId)).join("")}</ol>
</section>`
const sheetRow = (lane) => `
<div class="sheet-row" role="button" tabindex="0">${laneMark(lane)}<span class="lid${lane.main ? " main" : ""}">${lane.id}</span><span class="ltitle">${lane.title}</span><span class="pos">${positionOf(lane)}</span><span class="sub">${stateText(lane)}${whoText(lane)}</span></div>`
const sheetLanes = () =>
  sectionsHtml((lane) =>
    lane === shown
      ? sheetLaneOpen(lane, `${laneMark(lane)}<span class="mono">${lane.id}</span><span class="t">${lane.title}</span><span class="shown">${icon("check", true)}表示中</span>`)
      : sheetRow(lane),
  )
const sheetRaw = () => {
  const mainPart = scene === "c" ? sheetLaneOpen(MAIN, `<span class="mark sm"></span><span class="mono main">メイン</span><span class="t">${NEW_REQUEST}</span>`) : ""
  const runs = RUNS.map((run) => {
    const name =
      scene === "c"
        ? `<span class="mono">${run.lane.id}</span><span class="t">${run.lane.title}</span>`
        : `<span class="t">task-flow</span>`
    if (run.open) return sheetLaneOpen(run.lane, name, true)
    return `<div class="sheet-row run" role="button" tabindex="0">${scene === "c" ? `<span class="lid">${run.lane.id}</span><span class="ltitle">${run.lane.title}</span>` : '<span class="ltitle wide">task-flow</span>'}<span class="pos">${run.duration}</span><span class="sub"><span class="who">${scene === "c" ? "task-flow · " : ""}エージェント ${run.agents} 件</span></span></div>`
  }).join("")
  return `${mainPart}${runs}`
}
const sheet = () =>
  `<div class="veil"></div><div class="sheet" role="dialog" aria-label="依頼の手順"><div class="sheet-head"><b>依頼の手順</b><span class="tm">経過<span class="num">${ELAPSED}</span></span></div><div class="sheet-body">${keepsLanes ? sheetLanes() : sheetRaw()}</div></div>`

/* ---------- 流れ・声・知らせ・やり取りの一覧・サイドバー ---------- */
const interim = `
<article class="interim">
  <div class="interim-head"><span>中間レポート</span><b><span class="lid">T-415</span> · 4/5 振り返り</b><span class="tm">所要 <span class="num">3分</span></span></div>
  <p>並び順の調整を振り返り、マージを待つところまで進んだ。</p>
</article>`
const request = (text, at, tag = "") =>
  phone
    ? `<div class="req">${tag}<p>${text}</p><time>${at}</time></div>`
    : `<div class="req">${tag}<time>${at}</time><p>${text}</p></div>`
const interjectTag = `<span class="tag">割り込み</span>`
const stream = `
<div class="stream">
  ${request(OLD_REQUEST, "13:00")}
  ${interim}
  ${request(NEW_REQUEST, "13:31", scene === "b" ? interjectTag : "")}
</div>`
const LINE =
  scene === "b"
    ? "ログの出力先ですね。レーンを進めながら調べますよ。"
    : "ログの出力先を調べますね。3本のレーンはそのまま進めています。"
const voice = `
<div class="voice">
  <p><svg class="tail" viewBox="0 0 21 18" aria-hidden="true"><path class="fill" d="M21 2 L1 1 L13 16.5 L21 16.5 Z"/><path class="edge" d="M19.6 2 L1 1 L13 16.5 L19.6 16.5"/></svg>${LINE}</p>
  <time>13:31</time>
</div>`
const balloon = `
<div class="balloon">
  <p><svg class="tail" viewBox="0 0 13 12" aria-hidden="true"><path class="fill" d="M13 1 L0 6 L13 11 Z"/><path class="edge" d="M12.6 1 L0 6 L12.6 11"/></svg>${LINE}</p>
  <time>13:31</time>
</div>`
/** 案B: 入力欄のすぐ上の知らせ。決着していないレーンがあるあいだだけ出る。 */
const notice = `<p class="notice" role="status">${icon("info", true)}<span>レーン <span class="num">2</span> 本が決着するまで、送った依頼は<b>割り込み</b>として今の依頼に届きます</span></p>`

const turns = newRequest ? [OLD_REQUEST, NEW_REQUEST] : [OLD_REQUEST]
const outline = `
<nav class="outline" aria-label="やり取り">
  <div class="outline-tabs" role="tablist">
    <span class="outline-tab" role="tab" aria-selected="true">やり取り <span class="num">${turns.length}</span></span>
    <span class="outline-tab" role="tab" aria-selected="false">セッション <span class="num">1</span></span>
    <span class="outline-fold">${icon("chev-up")}</span>
  </div>
  ${turns.map((t, i) => `<div class="turn${i === turns.length - 1 ? " on" : ""}">${t}</div>`).join("")}
</nav>`
const level = (n) => `<span class="level">${[1, 2, 3].map((i) => `<i class="${i <= n ? "on" : ""}"></i>`).join("")}</span>`
const taskRow = (id, title, state, lv) =>
  `<div class="task">${state === "run" ? '<span class="ic run"></span>' : `<span class="ic">${icon("circle")}</span>`}<span class="t">${title}</span><span class="m"><span class="mono">${id}</span>${level(lv)}<span class="loop">${icon("loop", true)}</span></span></div>`
const side = `
<div class="side">
  <div class="side-tabs" role="tablist"><span class="side-tab" role="tab" aria-selected="true">タスク</span><span class="side-tab" role="tab" aria-selected="false">地図</span><span class="side-tab" role="tab" aria-selected="false">記憶</span></div>
  <div class="side-bar"><span>タスク <span class="num">4</span></span><span class="gap"></span>${icon("refresh")}<span class="all">一覧を見る</span></div>
  <div class="side-find">${icon("search")}ID・言葉で探す</div>
  <div class="side-group">作業中<span class="num">3</span></div>
  ${taskRow("T-412", "検索の索引を作り直す", "run", 2)}
  ${taskRow("T-415", "結果の並び順を調整する", "run", 2)}
  ${taskRow("T-418", "絞り込みのチップを追加する", "run", 2)}
  <div class="side-group">つぎ<span class="num">1</span></div>
  ${taskRow("T-425", "検索の条件を保存する", "ready", 2)}
</div>
<div class="side-foot">${[["ctx", 48], ["5h", 55], ["7d", 64], ["Fable", 47]]
  .map(([name, value]) => `<div class="meter"><div class="row"><span>${name}</span><span class="num">${value}%</span></div><div class="bar"><i style="width:${value}%"></i></div></div>`)
  .join("")}</div>`

/* ---------- 組み立て ---------- */
const pill = keepsLanes ? pillLanes() : pillPlain()
const wide = () => `
${outline}
${side}
${stream}
${voice}
${scene === "b" ? notice : ""}
${pill}
${boardOpen ? (keepsLanes ? boardLanes() : boardRaw()) : ""}
${menuOpen ? laneMenu() : ""}`
const narrow = () => `
${pill}
${stream}
${balloon}
${scene === "b" ? notice : ""}
${boardOpen ? sheet() : ""}
${menuOpen ? laneMenuSheet() : ""}`

stage.classList.toggle("phone", phone)
stage.classList.toggle("interject", scene === "b")
stage.dataset.scene = `${scene}-${view}`
stage.innerHTML = phone ? narrow() : wide()

/** 狭い画面の板は中身の高さで伸ばし、舞台もその下端まで伸ばす。 */
const sheetEl = stage.querySelector(".sheet")
if (sheetEl) {
  const bottom = sheetEl.offsetTop + sheetEl.scrollHeight
  if (bottom > 844) stage.style.height = `${bottom}px`
}
