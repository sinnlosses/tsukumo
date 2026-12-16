// 「手順」の面の1段の図（上段にフェーズの段・下段にエージェントの帯）で、差し戻し・並列・済んだフェーズの畳み・
// レーンの無い依頼をどう描くかの見本の場面を組み立てる。値と会話はすべて架空。
// ?scene=r1|r2|r3（差し戻し）・pa3|pa6|pb3|pb6|pc3|pc6（並列）・m1|m2（済んだフェーズの畳み）・n1|n2（レーンの無い依頼）

const scene = new URLSearchParams(location.search).get("scene") ?? "r1"
const stage = document.getElementById("stage")
const group = scene[0]

const icon = (name, small = false) =>
  `<svg class="i${small ? " s" : ""}" aria-hidden="true"><use href="#i-${name}"/></svg>`
const chev = (up = false) => icon(up ? "chev-up" : "chev-down", true).replace('class="i s"', 'class="i s chev"')

/* ---------- 題材（依頼は 13:00 に開始、いまは 13:20） ---------- */
const LANE_R = {
  id: "T-412",
  title: "検索の索引を作り直す",
  stages: [
    { name: "索引の形を決める", state: "done", min: 6 },
    { name: "書き込みを差し替える", state: "done", min: 8 },
    { name: "読み出しを差し替える", state: "done", min: 5 },
    { name: "レビュー", state: "run", min: 7, at: 70 },
    { name: "振り返り" },
    { name: "マージ" },
  ],
  role: "直し 1",
  statement: { dir: "src/search/", file: "index-reader.ts", sec: "12秒", kind: "edit" },
}
const LANE_P = {
  id: "T-415",
  title: "結果の並び順を調整する",
  stages: [
    { name: "並び順の規則を足す", state: "done", min: 5 },
    { name: "画面の並びに反映する", state: "done", min: 7 },
    { name: "レビュー", state: "run", min: 3, at: 40 },
    { name: "振り返り" },
    { name: "マージ" },
  ],
  role: "レビュー役",
  statement: { dir: "src/search/", file: "sort-rule.ts", sec: "8秒", kind: "read" },
}
const LANE_M = {
  id: "T-430",
  title: "会話の保存先を分割する",
  stages: [
    { name: "型を足す", state: "done", min: 4 },
    { name: "読み込みを分ける", state: "done", min: 7 },
    { name: "書き込みを分ける", state: "done", min: 8 },
    { name: "索引を張る", state: "done", min: 5 },
    { name: "移行を書く", state: "done", min: 9 },
    { name: "古い口を消す", state: "done", min: 5 },
    { name: "呼び出しを替える", state: "run", min: 4, at: 40 },
    { name: "レビュー" },
    { name: "振り返り" },
    { name: "マージ" },
  ],
  role: "実装役",
  statement: { dir: "src/store/", file: "session-store.ts", sec: "6秒", kind: "edit" },
}
/** 畳んだ行に出すほかのレーン。 */
const LANE_IDLE_A = {
  id: "T-412",
  title: "検索の索引を作り直す",
  stages: [
    { name: "索引の形を決める", state: "done" },
    { name: "書き込みを差し替える", state: "done" },
    { name: "読み出しを差し替える", state: "run", at: 55 },
    { name: "レビュー" },
    { name: "振り返り" },
    { name: "マージ" },
  ],
  role: "実装役",
}
const LANE_IDLE_B = {
  id: "T-415",
  title: "結果の並び順を調整する",
  stages: [
    { name: "並び順の規則を足す", state: "done" },
    { name: "画面の並びに反映する", state: "done" },
    { name: "レビュー", state: "run", at: 35 },
    { name: "振り返り" },
    { name: "マージ" },
  ],
  role: "レビュー役",
}
/** レーンの無い依頼のメインのワークプラン。実装 1 からレビュー・振り返りまでを task-flow に委譲した。 */
const PLAN_N = {
  stages: [
    { name: "着手", state: "done", min: 1, main: true },
    { name: "索引の形を決める", state: "done", min: 6 },
    { name: "書き込みを差し替える", state: "run", min: 4, at: 50 },
    { name: "レビュー" },
    { name: "振り返り" },
    { name: "マージ", main: true },
  ],
  statement: { dir: "src/search/", file: "index-writer.ts", sec: "9秒", kind: "edit" },
}

const SHOWN = { r: LANE_R, p: LANE_P, m: LANE_M, n: PLAN_N }[group]
const OTHERS = { r: [LANE_IDLE_B], p: [LANE_IDLE_A], m: [LANE_IDLE_A], n: [] }[group]
/** 開始の順の並び。開いたレーンは2本目（あとから始めた側）。 */
const LANES = SHOWN === PLAN_N ? [] : [...OTHERS, SHOWN]
const REQUEST_ELAPSED = "20分"
const REMAINING = group === "m" ? "14〜22分" : "9〜15分"

const currentIndex = (lane) => lane.stages.findIndex((s) => s.state === "run" || s.state === "stop")
const currentOf = (lane) => lane.stages[currentIndex(lane)]
const positionOf = (lane) => `${currentIndex(lane) + 1}/${lane.stages.length}`
const fractionOf = (lane) => {
  const done = lane.stages.filter((s) => s.state === "done").length
  const cur = currentOf(lane)
  return (done + (cur.at ?? 0) / 100) / lane.stages.length
}

/* ---------- ピル（ADR 0131 の形: ほかのレーンの印・相対パス・位置・あと・経過・手順） ---------- */
const track = (lane) =>
  `<div class="track">${lane.stages
    .map((s) => `<span class="${s.state ?? ""}"${s.state === "run" ? ` style="--at:${s.at}%"` : ""}></span>`)
    .join("")}</div>`
const otherMark = (lane) => `<span class="om run" style="--f:${Math.round(fractionOf(lane) * 100)}%"></span>`
const KIND_WORD = { edit: "書き換え", read: "読み取り" }
const pill = () => {
  const s = SHOWN.statement
  const pick =
    LANES.length > 1
      ? `<button class="lane-pick meter-pick" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="${SHOWN.id}（ほかに ${OTHERS.length} レーン）">${SHOWN.id}<span class="others" aria-hidden="true">${OTHERS.map(otherMark).join("")}</span>${chev()}</button>`
      : ""
  return `<section class="pill e" aria-label="進み具合" style="padding-left:12px">
    <span class="mark"></span>
    ${pick}
    <span class="head">${currentOf(SHOWN).name}</span>
    <span class="sep"></span>
    <span class="now"><span class="kind" title="${KIND_WORD[s.kind]}">${icon(s.kind, true)}</span><span class="path dir">${s.dir}</span><span class="file">${s.file}</span><span class="num">${s.sec}</span></span>
    <span class="gap"></span>
    <span class="pos">${positionOf(SHOWN)}</span>
    <span class="dotsep">·</span>
    <span class="meta">あと<span class="num">${REMAINING}</span></span>
    <span class="dotsep">·</span>
    <span class="meta">経過<span class="num">${REQUEST_ELAPSED}</span></span>
    <button class="steps" type="button" aria-expanded="true">手順${chev(true)}</button>
    ${track(SHOWN)}
  </section>`
}

/* ---------- 1段の図の部品 ---------- */
const dot = (state = "") => `<span class="dot ${state}"></span>`
const laneMark = () => `<span class="mark sm"></span>`
const phaseCell = (s, { bare = false, col } = {}) => {
  const time = s.state === "done" ? `${s.min}分` : s.state === "run" ? `${s.min}分〜` : ""
  const lead = s.state === "done" ? `<span class="ok">${icon("check", true)}</span>` : ""
  const style = [s.state === "run" ? `--at:${s.at}%` : "", col ? `grid-column:${col}` : ""].filter(Boolean).join(";")
  const styleAttr = style ? ` style="${style}"` : ""
  if (bare) return `<div class="ph ${s.state} bare" title="${s.name} · ${time}"${styleAttr}><i></i></div>`
  return `<div class="ph ${s.state ?? "next"}${s.main ? " main" : ""}"${styleAttr}><i></i><span class="nm">${lead}<span>${s.name}</span></span><span class="t">${time}</span></div>`
}
/** 列の幅: いまのフェーズは名前を切らない幅、これからは名前の幅、済みは残りを分ける（ADR 0131 論点 5）。 */
const columnOf = (s, { current = 1.3, done = 1 } = {}) =>
  s.state === "run"
    ? `minmax(max-content, ${current}fr)`
    : s.state === "done"
      ? `minmax(0, ${done}fr)`
      : "minmax(max-content, 0.5fr)"
const columnsOf = (stages, weights) => stages.map((s) => columnOf(s, weights)).join(" ")

const LEAD = {
  run: () => dot(),
  done: () => `<span class="ok">${icon("check", true)}</span>`,
  back: () => `<span class="ok">${icon("check", true)}</span>`,
  wait: () => dot("wait"),
  fail: () => `<span class="mark sm stop"></span>`,
}
const tailOf = (a) =>
  ({ run: "作業中", wait: "待ち", done: a.min, back: "差し戻し", fail: a.reason })[a.state]
/** エージェントの帯。`col`・`span`・`row` で格子の位置を決める。種類の全名は title。 */
const band = (a) => {
  const redo = a.redo ? `<span class="redo" title="差し戻しのやり直し">${icon("undo", true)}</span>` : ""
  return `<button class="agent ${a.state}${a.chosen ? " chosen" : ""}" type="button" title="${a.type}" style="grid-column:${a.col} / span ${a.span ?? 1};grid-row:${a.row ?? 1}">${LEAD[a.state]()}${redo}<b>${a.label}</b>${a.model ? `<span class="ty">${a.model}</span>` : ""}<span class="tm ${a.state}">${tailOf(a)}</span></button>`
}
/** 名前だけの小さな札（案2 の連なり・案C の折り返し）。 */
const chip = (a) =>
  `<button class="agent chip ${a.state}${a.chosen ? " chosen" : ""}" type="button" title="${a.type} · ${a.model}">${LEAD[a.state]()}<b>${a.label}</b>${a.state === "fail" ? `<span class="tm fail">${a.reason}</span>` : ""}</button>`

const laneHead = (lane) => `
  <div class="lane-head is-shown" role="button" tabindex="0" aria-pressed="true">
    ${laneMark()}<span class="lid">${lane.id}</span><span class="ltitle">${lane.title}</span>
    <span class="shown">${icon("check", true)}ピルに表示中</span>
    <span class="gap"></span><span class="pos">${positionOf(lane)}</span>
  </div>`
const diagram = ({ cols, phases, agents, phasesClass = "" }) => `
  <div class="phases${phasesClass}" style="grid-template-columns:${cols}">${phases}</div>
  <div class="agents" style="grid-template-columns:${cols}">${agents}</div>`

/* ---------- 手元 ---------- */
const TOOL_KIND = { Read: "read", Edit: "edit", Bash: "terminal" }
const HANDS = {
  redo: {
    who: "直し 1",
    type: "Sonnet 5.5",
    count: 9,
    rows: [
      { tool: "Read", dir: "src/search/", file: "index-reader.ts" },
      { tool: "Edit", dir: "src/search/", file: "index-reader.ts" },
      { tool: "Bash", file: "pnpm run test test/search（212 件）", tm: "38秒" },
      { tool: "Edit", dir: "src/search/", file: "index-reader.ts", tm: "12秒", run: true },
    ],
  },
  redo2: {
    who: "直し 2",
    type: "Sonnet 5.5",
    count: 5,
    rows: [
      { tool: "Read", dir: "src/search/", file: "index-reader.ts" },
      { tool: "Bash", file: "pnpm run test test/search（212 件）", tm: "37秒" },
      { tool: "Read", dir: "src/search/", file: "query-plan.ts" },
      { tool: "Edit", dir: "src/search/", file: "query-plan.ts", tm: "5秒", run: true },
    ],
  },
  perf: {
    who: "性能",
    type: "Opus 5.5",
    count: 14,
    rows: [
      { tool: "Bash", file: "git diff main...HEAD --stat", tm: "3秒" },
      { tool: "Read", dir: "src/search/", file: "sort.ts" },
      { tool: "Bash", file: "pnpm run bench search（12 件）", tm: "41秒" },
      { tool: "Read", dir: "src/search/", file: "sort-rule.ts", tm: "8秒", run: true },
    ],
  },
  long: {
    who: "実装役",
    type: "Sonnet 5.5",
    count: 61,
    rows: [
      { tool: "Read", dir: "src/store/", file: "caller.ts" },
      { tool: "Edit", dir: "src/store/", file: "caller.ts" },
      { tool: "Bash", file: "pnpm run test test/store（88 件）", tm: "24秒" },
      { tool: "Edit", dir: "src/store/", file: "session-store.ts", tm: "6秒", run: true },
    ],
  },
  plain: {
    who: "実装役",
    type: "Sonnet 5.5",
    count: 23,
    rows: [
      { tool: "Read", dir: "src/search/", file: "index-writer.ts" },
      { tool: "Edit", dir: "src/search/", file: "index-writer.ts" },
      { tool: "Bash", file: "pnpm run test test/search（212 件）", tm: "36秒" },
      { tool: "Edit", dir: "src/search/", file: "index-writer.ts", tm: "9秒", run: true },
    ],
  },
}
const hand = (key, sub = "") => {
  const h = HANDS[key]
  return `
<div class="hand inline" aria-label="手元">
  <div class="hh"><span class="ttl">手元</span><b>${h.who}</b>${sub ? `<span class="sub">${sub}</span>` : ""}<span class="ty">${h.type}</span><span class="tm">操作 ${h.count}</span></div>
  <ol>${h.rows
    .map(
      (r) =>
        `<li class="${r.run ? "run" : ""}">${r.run ? dot() : `<span class="ok">${icon("check", true)}</span>`}<span class="tool">${r.tool}</span><span class="tgt">${r.dir ? `<span class="dir">${r.dir}</span>` : ""}${r.file}</span><span class="tm">${r.tm ?? ""}</span></li>`,
    )
    .join("")}</ol>
</div>`
}

/* ---------- 畳んだレーンの1行（ADR 0131 論点 3） ---------- */
const laneRow = (lane) => `
  <div class="lane-row run" role="button" tabindex="0" aria-expanded="false">
    ${laneMark()}<span class="lid">${lane.id}</span><span class="ltitle">${lane.title}</span>${track(lane)}<span class="st">${currentOf(lane).name}</span><span class="who">${lane.role}</span><span class="pos">${positionOf(lane)}</span>
  </div>`

/* ---------- 差し戻し（場面 R: 実装 1〜3 は実装役1本で済み。レビューで差し戻され、直しが作業中、2回目のレビューが待ち） ---------- */
const IMPL_R = { label: "実装役", model: "Sonnet 5.5", type: "tsukumo-workflow:implementer", state: "done", min: "19分", col: 1, span: 3 }
const REVIEW_1 = { label: "レビュー役 1", model: "Opus 5.5", type: "tsukumo-workflow:acceptor", state: "back" }
const REDO_1 = { label: "直し 1", model: "Sonnet 5.5", type: "tsukumo-workflow:implementer", state: "run", chosen: true }
const REVIEW_2 = { label: "レビュー役 2", model: "Opus 5.5", type: "tsukumo-workflow:acceptor", state: "wait" }

const sendBackR = {
  /** 案1 縦に重ねる: 同じ列に回の順で縦に積み、直しの帯の頭に戻りの印。 */
  r1: () =>
    diagram({
      cols: columnsOf(LANE_R.stages),
      phases: LANE_R.stages.map((s) => phaseCell(s)).join(""),
      agents: [
        band(IMPL_R),
        band({ ...REVIEW_1, col: 4, row: 1 }),
        band({ ...REDO_1, col: 4, row: 2, redo: true }),
        band({ ...REVIEW_2, col: 4, row: 3 }),
      ].join(""),
    }),
  /** 案1 を差し戻しの上限（task-flow の2回）まで回した形。帯は5本になる。 */
  r1max: () =>
    diagram({
      cols: columnsOf(LANE_R.stages),
      phases: LANE_R.stages.map((s) => phaseCell(s)).join(""),
      agents: [
        band(IMPL_R),
        band({ ...REVIEW_1, col: 4, row: 1 }),
        band({ ...REDO_1, state: "done", min: "4分", chosen: false, col: 4, row: 2, redo: true }),
        band({ ...REVIEW_2, state: "back", col: 4, row: 3 }),
        band({ ...REDO_1, label: "直し 2", col: 4, row: 4, redo: true }),
        band({ ...REVIEW_2, label: "レビュー役 3", col: 4, row: 5 }),
      ].join(""),
    }),
  /** 案2 横に連ねる: 今のフェーズの列の中で、回の順に名前だけの札を1行に連ねる。差し戻しは戻りの印の継ぎ目。 */
  r2: () =>
    diagram({
      cols: columnsOf(LANE_R.stages, { current: 2.4 }),
      phases: LANE_R.stages.map((s) => phaseCell(s)).join(""),
      agents: [
        band(IMPL_R),
        `<div class="chain" style="grid-column:4">${chip(REVIEW_1)}<span class="link back" title="差し戻し">${icon("undo", true)}</span>${chip(REDO_1)}<span class="link">${icon("arrow-right", true)}</span>${chip(REVIEW_2)}</div>`,
      ].join(""),
    }),
  /** 案3 戻りの矢印: 段の上にレビューから実装の範囲へ戻る弧を引き、直しの帯は実装の範囲の2行目に置く。 */
  r3: () =>
    diagram({
      cols: columnsOf(LANE_R.stages),
      phases: LANE_R.stages.map((s) => phaseCell(s)).join("") + `<svg class="arc" aria-hidden="true"></svg><span class="arc-label">${icon("undo", true)}差し戻し 1回</span>`,
      phasesClass: " with-arc",
      agents: [
        band(IMPL_R),
        band({ ...REVIEW_1, col: 4, row: 1 }),
        band({ ...REDO_1, col: 1, span: 3, row: 2, redo: true }),
        band({ ...REVIEW_2, col: 4, row: 2 }),
      ].join(""),
    }),
}

/* ---------- 並列（場面 P: レビューで観点ごとのレビューが並んで回る） ---------- */
const IMPL_P = { label: "実装役", model: "Sonnet 5.5", type: "tsukumo-workflow:implementer", state: "done", min: "12分", col: 1, span: 2 }
const REVIEWER = (label, state, extra = {}) => ({ label, model: "Opus 5.5", type: "review-changes:reviewer", state, ...extra })
/** 並びは ADR 0081 論点 5 の残す順（作業中・失敗・待ち・済み、同じ種の中は新しい順）。 */
const PAR = {
  3: [
    REVIEWER("性能", "run", { chosen: true }),
    REVIEWER("CSS", "fail", { reason: "応答が止まった" }),
    REVIEWER("不具合", "done", { min: "2分" }),
  ],
  6: [
    REVIEWER("性能", "run", { chosen: true }),
    REVIEWER("型", "run"),
    REVIEWER("CSS", "fail", { reason: "応答が止まった" }),
    REVIEWER("テスト", "wait"),
    REVIEWER("不具合", "done", { min: "2分" }),
    REVIEWER("文言", "done", { min: "1分" }),
  ],
}
const parCount = Number(scene.slice(2)) || 3
const parAgents = PAR[parCount]
const countWords = (agents) => {
  const n = (state) => agents.filter((a) => a.state === state).length
  return [
    ["作業中", n("run")],
    ["失敗", n("fail")],
    ["待ち", n("wait")],
    ["済み", n("done")],
  ]
    .filter(([, count]) => count > 0)
    .map(([word, count]) => `${word} ${count}`)
    .join(" · ")
}
const parallelP = {
  /** 案A 縦に積む: 今の列に帯を縦に積む。帯は4本まで、5本目の場所を「ほか n 件」にする（今の図の上限5つを写す）。 */
  pa: () => {
    const shown = parAgents.length > 5 ? parAgents.slice(0, 4) : parAgents
    const rest = parAgents.length - shown.length
    return diagram({
      cols: columnsOf(LANE_P.stages),
      phases: LANE_P.stages.map((s) => phaseCell(s)).join(""),
      agents: [
        band(IMPL_P),
        ...shown.map((a, i) => band({ ...a, col: 3, row: i + 1 })),
        rest > 0
          ? `<button class="agent more" type="button" style="grid-column:3;grid-row:${shown.length + 1}">ほか ${rest} 件<span class="tm">済み ${rest}</span></button>`
          : "",
      ].join(""),
    })
  },
  /** 案B 1本の帯にまとめる: 帯は1本で、中にエージェントごとの印を並べる。印を押すと手元がそのエージェントに替わる。 */
  pb: () =>
    diagram({
      cols: columnsOf(LANE_P.stages),
      phases: LANE_P.stages.map((s) => phaseCell(s)).join(""),
      agents: [
        band(IMPL_P),
        `<button class="agent bundle run" type="button" style="grid-column:3"><span class="pips">${parAgents
          .map((a) => `<span class="pip ${a.state}${a.chosen ? " sel" : ""}" title="${a.label}"></span>`)
          .join("")}</span><b>レビュー ${parAgents.length}件</b><span class="tm">${countWords(parAgents)}</span></button>`,
      ].join(""),
    }),
  /** 案B の末尾で失敗したエージェントを名前で示す形（ADR 0081 論点 5: 並んで回るときに知りたいのは走っているものと落ちたもの）。 */
  pd: () => {
    const failed = parAgents.filter((a) => a.state === "fail")
    const rest = countWords(parAgents.filter((a) => a.state !== "fail"))
    return diagram({
      cols: columnsOf(LANE_P.stages),
      phases: LANE_P.stages.map((s) => phaseCell(s)).join(""),
      agents: [
        band(IMPL_P),
        `<button class="agent bundle run" type="button" style="grid-column:3"><span class="pips">${parAgents
          .map((a) => `<span class="pip ${a.state}${a.chosen ? " sel" : ""}" title="${a.label}"></span>`)
          .join("")}</span><b>レビュー ${parAgents.length}件</b><span class="tm">${failed
          .map((a) => `<span class="fail-name">${a.label} ${a.reason}</span>`)
          .join("")}${rest}</span></button>`,
      ].join(""),
    })
  },
  /** 案C 札を折り返す: 今の列に名前だけの札を折り返して並べる（8つまで、9つ目から「ほか n 件」）。モデルは title。 */
  pc: () =>
    diagram({
      cols: columnsOf(LANE_P.stages, { current: 2 }),
      phases: LANE_P.stages.map((s) => phaseCell(s)).join(""),
      agents: [band(IMPL_P), `<div class="chips" style="grid-column:3">${parAgents.map(chip).join("")}</div>`].join(""),
    }),
}

/* ---------- 済んだフェーズの畳み（場面 M: 実装 1〜6 が済み、実装 7 がいま、10区間） ---------- */
const doneM = LANE_M.stages.filter((s) => s.state === "done")
const doneMinutes = doneM.reduce((sum, s) => sum + s.min, 0)
const IMPL_M = { label: "実装役", model: "Sonnet 5.5", type: "tsukumo-workflow:implementer", state: "run", chosen: true }
const foldM = {
  /** 案1 線だけに縮める: 済んだ区間は線だけ残し、名前は title へ。区間の下に「済んだ 6 フェーズ」と所要の合計を1つ置く。 */
  m1: () =>
    diagram({
      cols: LANE_M.stages.map((s) => (s.state === "done" ? "minmax(0, 0.42fr)" : columnOf(s))).join(" "),
      phases:
        LANE_M.stages.map((s, i) => phaseCell(s, { bare: s.state === "done", col: i + 1 })).join("") +
        `<span class="ph-sum" style="grid-column:1 / span ${doneM.length}"><span class="ok">${icon("check", true)}</span>済んだ ${doneM.length} フェーズ<span class="num">${doneMinutes}分</span></span>`,
      phasesClass: " one-row",
      agents: band({ ...IMPL_M, col: 1, span: doneM.length + 1 }),
    }),
  /** 案2 1区画に畳む: 済んだ区間を「済んだ 6 フェーズ」の1区画にまとめ、押すと開く。帯は区画からまたがる。 */
  m2: () => {
    const rest = LANE_M.stages.filter((s) => s.state !== "done")
    return diagram({
      cols: ["minmax(max-content, 0.7fr)", ...rest.map((s) => columnOf(s))].join(" "),
      phases:
        `<button class="ph done fold" type="button" aria-expanded="false" title="${doneM.map((s) => s.name).join("・")}"><i></i><span class="nm"><span class="ok">${icon("check", true)}</span><span>済んだ ${doneM.length} フェーズ</span>${icon("chev-right", true)}</span><span class="t">${doneMinutes}分</span></button>` +
        rest.map((s) => phaseCell(s)).join(""),
      agents: band({ ...IMPL_M, col: 1, span: 2 }),
    })
  },
}

/* ---------- レーンの無い依頼（場面 N: メインのワークプランの実装 1〜振り返りを task-flow に委譲） ---------- */
const IMPL_N = { label: "実装役", model: "Sonnet 5.5", type: "tsukumo-workflow:implementer", state: "run", chosen: true }
const flowHead = (position) => `
  <div class="lane-head flow-head">
    ${laneMark()}<span class="wf">ワークフロー</span><span class="lid">task-flow</span>
    <span class="gap"></span><span class="pos">${position}</span>
  </div>`
const planN = {
  /** 案1 段はワークプラン全部: メインのフェーズも段に並べ（ピルの区間と1対1）、帯の行には「メイン」と薄く書く。下のフェーズの一覧は出さない。 */
  n1: () => `
  <div class="flow-open">
    <section class="lane" aria-label="ワークフロー task-flow">
      ${flowHead(positionOf(PLAN_N))}
      ${diagram({
        cols: columnsOf(PLAN_N.stages),
        phases: PLAN_N.stages.map((s) => phaseCell(s)).join(""),
        agents: [
          `<span class="main-note" style="grid-column:1">メイン</span>`,
          band({ ...IMPL_N, col: 2, span: 2 }),
          `<span class="main-note" style="grid-column:6">メイン</span>`,
        ].join(""),
      })}
    </section>
    ${hand("plain")}
  </div>`,
  /** 案2 段は委譲の範囲だけ: 段はワークフローが受け持つ4つ。メインのフェーズは手元の下のフェーズの一覧に今の形で残す。位置はピルと同じくワークプラン全体で数える。 */
  n2: () => {
    const range = PLAN_N.stages.filter((s) => !s.main)
    return `
  <div class="flow-open">
    <section class="lane" aria-label="ワークフロー task-flow">
      ${flowHead(positionOf(PLAN_N))}
      ${diagram({
        cols: columnsOf(range),
        phases: range.map((s) => phaseCell(s)).join(""),
        agents: band({ ...IMPL_N, col: 1, span: 2 }),
      })}
    </section>
    ${hand("plain")}
  </div>
  <ol class="main-list" aria-label="メインのフェーズ">
    <li class="done"><span class="ok">${icon("check", true)}</span><span>着手</span><span class="tm">1分</span></li>
    <li><span class="n">6</span><span>マージ</span><span class="tm"></span></li>
  </ol>`
  },
}

/* ---------- 面 ---------- */
const keys = (lanes) =>
  `<div class="keys">${lanes ? `<span><kbd>↑</kbd><kbd>↓</kbd>開くレーン</span>` : ""}<span><kbd>←</kbd><kbd>→</kbd>エージェント</span><span><kbd>Esc</kbd>閉じる</span></div>`
const openLane = (lane, inner, handHtml) => `
  <div class="lane-open">
    <section class="lane" aria-label="${lane.id} ${lane.title}">
      ${laneHead(lane)}
      ${inner}
    </section>
    ${handHtml}
  </div>`
const BODY = {
  r1: () => openLane(LANE_R, sendBackR.r1(), hand("redo")),
  r1max: () => openLane(LANE_R, sendBackR.r1max(), hand("redo2")),
  r2: () => openLane(LANE_R, sendBackR.r2(), hand("redo")),
  r3: () => openLane(LANE_R, sendBackR.r3(), hand("redo")),
  pa: () => openLane(LANE_P, parallelP.pa(), hand("perf")),
  pb: () => openLane(LANE_P, parallelP.pb(), hand("perf", `レビュー ${parAgents.length}件の1つ`)),
  pc: () => openLane(LANE_P, parallelP.pc(), hand("perf")),
  pd: () => openLane(LANE_P, parallelP.pd(), hand("perf", `レビュー ${parAgents.length}件の1つ`)),
  m1: () => openLane(LANE_M, foldM.m1(), hand("long")),
  m2: () => openLane(LANE_M, foldM.m2(), hand("long")),
  n1: () => planN.n1(),
  n2: () => planN.n2(),
}
const bodyKey = group === "p" ? scene.slice(0, 2) : scene
const board = () => `
<div class="board f" aria-label="依頼の手順">
  <div class="board-top"><span class="ttl">依頼の手順</span></div>
  <div class="lane-list">
    ${LANES.filter((l) => l !== SHOWN).map(laneRow).join("")}
    ${BODY[bodyKey]()}
  </div>
  ${keys(LANES.length > 1)}
</div>`

/* ---------- 流れ・声・やり取りの一覧・サイドバー ---------- */
const VOICE = {
  r: "T-412 はレビューで差し戻されて、いまは直しの番ですよ。",
  p: parCount > 3 ? "レビューが6つ並んでいて、CSS の1つが止まりました。" : "観点ごとのレビューが3つ並んで動いていますよ。",
  m: "T-430 は7つめのフェーズに入りましたよ。",
  n: "実装役が2つめの実装に入りましたよ。",
}
const stream = `
<div class="stream">
  <div class="req"><time>13:00</time><p>${group === "n" ? "/next-task T-412" : "/next-task"}</p></div>
  <article class="interim">
    <div class="interim-head"><span>中間レポート</span><b>${group === "n" ? "2/6 索引の形を決める" : `<span class="lid">${OTHERS[0].id}</span> · 2/${OTHERS[0].stages.length} ${OTHERS[0].stages[1].name}`}</b><span class="tm">所要 <span class="num">7分</span></span></div>
    <p>${group === "n" ? "索引の項目と並びの形を決め、読み書きの型にした。" : "前のフェーズの変更が入り、次のフェーズに進んだ。"}</p>
  </article>
</div>`
const voice = `
<div class="voice">
  <p><svg class="tail" viewBox="0 0 21 18" aria-hidden="true"><path class="fill" d="M21 2 L1 1 L13 16.5 L21 16.5 Z"/><path class="edge" d="M19.6 2 L1 1 L13 16.5 L19.6 16.5"/></svg>${VOICE[group]}</p>
  <time>13:18</time>
</div>`
const outline = `
<nav class="outline" aria-label="やり取り">
  <div class="outline-tabs" role="tablist">
    <span class="outline-tab" role="tab" aria-selected="true">やり取り <span class="num">1</span></span>
    <span class="outline-tab" role="tab" aria-selected="false">セッション <span class="num">1</span></span>
    <span class="outline-fold">${icon("chev-up")}</span>
  </div>
  <div class="turn">${group === "n" ? "/next-task T-412" : "/next-task（並行 2 件）"}</div>
</nav>`
const level = (n) => `<span class="level">${[1, 2, 3].map((i) => `<i class="${i <= n ? "on" : ""}"></i>`).join("")}</span>`
const taskRow = (id, title, state, lv) =>
  `<div class="task">${state === "run" ? '<span class="ic run"></span>' : `<span class="ic">${icon("circle")}</span>`}<span class="t">${title}</span><span class="m"><span class="mono">${id}</span>${level(lv)}<span class="loop">${icon("loop", true)}</span></span></div>`
const running = group === "n" ? [["T-412", "検索の索引を作り直す"]] : LANES.map((l) => [l.id, l.title])
const side = `
<div class="side">
  <div class="side-tabs" role="tablist"><span class="side-tab" role="tab" aria-selected="true">タスク</span><span class="side-tab" role="tab" aria-selected="false">地図</span><span class="side-tab" role="tab" aria-selected="false">記憶</span></div>
  <div class="side-bar"><span>タスク <span class="num">${running.length + 2}</span></span><span class="gap"></span>${icon("refresh")}<span class="all">一覧を見る</span></div>
  <div class="side-find">${icon("search")}ID・言葉で探す</div>
  <div class="side-group">作業中<span class="num">${running.length}</span></div>
  ${running.map(([id, title]) => taskRow(id, title, "run", 2)).join("")}
  <div class="side-group">つぎ<span class="num">2</span></div>
  ${taskRow("T-418", "絞り込みのチップを追加する", "ready", 2)}
  ${taskRow("T-421", "検索の履歴を表示する", "ready", 1)}
</div>
<div class="side-foot">${[["ctx", 46], ["5h", 52], ["7d", 63], ["Fable", 45]]
  .map(([name, value]) => `<div class="meter"><div class="row"><span>${name}</span><span class="num">${value}%</span></div><div class="bar"><i style="width:${value}%"></i></div></div>`)
  .join("")}</div>`

stage.innerHTML = `
  ${outline}
  ${side}
  ${stream}
  ${voice}
  ${pill()}
  ${board()}
`

/* 案3 の弧: レビューの区間から実装の範囲の中ほどへ戻る。段の位置は描いたあとに測る */
const arc = document.querySelector(".phases.with-arc .arc")
if (arc) {
  const box = arc.parentElement.getBoundingClientRect()
  const cells = [...arc.parentElement.querySelectorAll(".ph")]
  const implLeft = cells[0].getBoundingClientRect().left - box.left
  const implRight = cells[2].getBoundingClientRect().right - box.left
  const review = cells[3].getBoundingClientRect()
  const xs = Math.round(review.left - box.left + 18)
  const xe = Math.round((implLeft + implRight) / 2)
  const y = 17
  arc.setAttribute("viewBox", `0 0 ${Math.round(box.width)} 20`)
  arc.innerHTML = `<path d="M${xs} ${y} C ${xs} 3, ${xe} 3, ${xe} ${y}"/><path d="M${xe - 4} ${y - 5} L${xe} ${y} L${xe + 4} ${y - 5}"/>`
  const label = arc.parentElement.querySelector(".arc-label")
  label.style.left = `${Math.round((xs + xe) / 2)}px`
}
