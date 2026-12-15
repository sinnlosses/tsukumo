// レーンが2本走るときの進み具合のピルと「手順」の面 — 見本の場面を組み立てる。値と会話はすべて架空。
// ?scene=now-run|now-board|a-run|b-run|b-tip|c-board|c-switch|d-board

const scene = new URLSearchParams(location.search).get("scene") ?? "now-run"
const stage = document.getElementById("stage")

const icon = (name, small = false) =>
  `<svg class="i${small ? " s" : ""}" aria-hidden="true"><use href="#i-${name}"/></svg>`
const chev = (up = false) => icon(up ? "chev-up" : "chev-down", true).replace('class="i s"', 'class="i s chev"')

/* ---------- 題材（依頼は 13:00 に開始、いまは 13:20） ---------- */
const LANE_A = {
  id: "T-412",
  title: "検索の索引を作り直す",
  dir: "t-412",
  started: 2,
  elapsed: "18分",
  impl: 3,
  stages: [
    { id: "impl-1", name: "索引の形を決める", state: "done", min: 6 },
    { id: "impl-2", name: "書き込みを差し替える", state: "done", min: 8 },
    { id: "impl-3", name: "読み出しを差し替える", state: "run", min: 4, at: 55 },
    { id: "review", name: "レビュー" },
    { id: "retro", name: "振り返り" },
    { id: "ship", name: "マージ" },
  ],
  agents: [
    { role: "実装役", type: "implementer", model: "Sonnet 5.5", from: 1, span: 3, state: "run" },
  ],
  statement: { dir: "src/search/", file: "query-plan.ts", sec: "12秒", kind: "edit" },
  eta: [29, 35],
}
const LANE_B = {
  id: "T-415",
  title: "結果の並び順を調整する",
  dir: "t-415",
  started: 6,
  elapsed: "14分",
  impl: 2,
  stages: [
    { id: "impl-1", name: "並び順の規則を足す", state: "done", min: 5 },
    { id: "impl-2", name: "画面の並びに反映する", state: "done", min: 7 },
    { id: "review", name: "レビュー", state: "run", min: 2, at: 35 },
    { id: "retro", name: "振り返り" },
    { id: "ship", name: "マージ" },
  ],
  agents: [
    { role: "実装役", type: "implementer", model: "Sonnet 5.5", from: 1, span: 2, state: "done" },
    { role: "レビュー役", type: "acceptor", model: "Opus 5.5", from: 3, span: 1, state: "run" },
  ],
  statement: { dir: "src/search/", file: "sort-rule.ts", sec: "8秒", kind: "read" },
  eta: [26, 30],
}
const LANES = [LANE_A, LANE_B]
const REQUEST_ELAPSED = "20分"
const REMAINING = "9〜15分"
const MAIN_STEP_COUNT = 64

const currentIndex = (lane) => lane.stages.findIndex((s) => s.state === "run")
const positionOf = (lane) => `${currentIndex(lane) + 1}/${lane.stages.length}`
const currentOf = (lane) => lane.stages[currentIndex(lane)]

const shownLane = scene === "c-switch" ? LANE_B : LANE_A
const boardOpen = scene.endsWith("board") || scene === "c-switch"

/* ---------- ピル ---------- */
const track = (lane, other = false, hoverIndex = -1) =>
  `<div class="track${other ? " other" : ""}">${lane.stages
    .map(
      (s, i) =>
        `<span class="${s.state ?? ""}${i === hoverIndex ? " hover" : ""}"${s.state === "run" ? ` style="--at:${s.at}%"` : ""}></span>`,
    )
    .join("")}</div>`
const stepsButton = (label) =>
  `<button class="steps" type="button" aria-expanded="${boardOpen}">${label}${chev(boardOpen)}</button>`

/** 今の形: 状態の印・引き金（点・ID・点つきの +1・山形）・見出し・絶対パスの一文・位置・あと・経過・手順 n件。 */
const pillNow = () => {
  const lane = LANE_A
  const s = lane.statement
  return `<section class="pill now-form" aria-label="進み具合">
    <span class="mark"></span>
    <button class="lane-pick" type="button" aria-haspopup="menu" aria-expanded="false"><span class="mark sm"></span>${lane.id}<span class="lane-more">+1</span>${chev()}</button>
    <span class="sep"></span>
    <span class="head">${currentOf(lane).name}</span>
    <span class="sep"></span>
    <span class="now"><span class="path">/Users/you/workspaces/search-app/${lane.dir}/${s.dir}</span><span class="file">${s.file}</span><span class="num">${s.sec}</span></span>
    <span class="gap"></span>
    <span class="pos">${positionOf(lane)}</span>
    <span class="meta">あと<span class="num">${REMAINING}</span></span>
    <span class="meta">経過<span class="num">${REQUEST_ELAPSED}</span></span>
    ${stepsButton(`手順 ${MAIN_STEP_COUNT}件`)}
    ${track(lane)}
  </section>`
}

/** 案A・B: 点は左端の状態の印1つ。引き金は ID と字だけの +1。一文は作業ツリーからの相対パス。経過と手順の数を外す。 */
const pillTidy = (withOther, { hoverOther = -1, lane = shownLane } = {}) => {
  const other = LANES.find((l) => l !== lane)
  const s = lane.statement
  const tracks = withOther
    ? `<div class="tracks">${track(lane)}${track(other, true, hoverOther)}</div>`
    : track(lane)
  return `<section class="pill${withOther ? " two" : ""}" aria-label="進み具合" style="padding-left:12px">
    <span class="mark"></span>
    <button class="lane-pick" type="button" aria-haspopup="menu" aria-expanded="false">${lane.id}<span class="lane-more plain">+1</span>${chev()}</button>
    <span class="head">${currentOf(lane).name}</span>
    <span class="sep"></span>
    <span class="now"><span class="kind" title="${s.kind === "edit" ? "書き換え" : "読み取り"}">${icon(s.kind, true)}</span><span class="path dir">${s.dir}</span><span class="file">${s.file}</span><span class="num">${s.sec}</span></span>
    <span class="gap"></span>
    <span class="pos">${positionOf(lane)}</span>
    <span class="dotsep">·</span>
    <span class="meta">あと<span class="num">${REMAINING}</span></span>
    ${stepsButton("手順")}
    ${tracks}
  </section>`
}

/** 案B: ほかのレーンの区間に触れたときの札。 */
const tipOther = () => {
  const lane = LANE_B
  const i = currentIndex(lane)
  // 下線の左端 296+30=326、幅 771-56=715、区間は5つ・すき間 4px
  const segW = (715 - 4 * 4) / 5
  const segX = 326 + i * (segW + 4)
  return `<div class="tip" style="left:${Math.round(segX - 8)}px;top:108px;--tip-x:${Math.round(segW / 2)}px">
    <b>${lane.id} · ${positionOf(lane)} ${currentOf(lane).name}</b>
    <span>レビュー役が作業中 · <span class="num">${currentOf(lane).min}分〜</span></span>
    <span>押すとこのレーンをピルに表示</span>
  </div>`
}

/* ---------- 流れ・声・やり取りの一覧・サイドバー ---------- */
const stream = `
<div class="stream">
  <div class="req"><time>13:00</time><p>/next-task</p></div>
  <article class="interim">
    <div class="interim-head"><span>中間レポート</span><b><span class="lid">T-415</span> · 2/5 画面の並びに反映する</b><span class="tm">所要 <span class="num">7分</span></span></div>
    <p>検索の結果が、新しい並び順の規則どおりに並ぶようになった。</p>
  </article>
</div>`
const voice = `
<div class="voice">
  <p><svg class="tail" viewBox="0 0 21 18" aria-hidden="true"><path class="fill" d="M21 2 L1 1 L13 16.5 L21 16.5 Z"/><path class="edge" d="M19.6 2 L1 1 L13 16.5 L19.6 16.5"/></svg>T-415 はレビューに入りましたよ。T-412 は3つめのフェーズです。</p>
  <time>13:18</time>
</div>`
const outline = `
<nav class="outline" aria-label="やり取り">
  <div class="outline-tabs" role="tablist">
    <span class="outline-tab" role="tab" aria-selected="true">やり取り <span class="num">1</span></span>
    <span class="outline-tab" role="tab" aria-selected="false">セッション <span class="num">1</span></span>
    <span class="outline-fold">${icon("chev-up")}</span>
  </div>
  <div class="turn">/next-task（並行 2 件）</div>
</nav>`
const level = (n) => `<span class="level">${[1, 2, 3].map((i) => `<i class="${i <= n ? "on" : ""}"></i>`).join("")}</span>`
const taskRow = (id, title, state, lv) =>
  `<div class="task">${state === "run" ? '<span class="ic run"></span>' : `<span class="ic">${icon("circle")}</span>`}<span class="t">${title}</span><span class="m"><span class="mono">${id}</span>${level(lv)}<span class="loop">${icon("loop", true)}</span></span></div>`
const side = `
<div class="side">
  <div class="side-tabs" role="tablist"><span class="side-tab" role="tab" aria-selected="true">タスク</span><span class="side-tab" role="tab" aria-selected="false">地図</span><span class="side-tab" role="tab" aria-selected="false">記憶</span></div>
  <div class="side-bar"><span>タスク <span class="num">4</span></span><span class="gap"></span>${icon("refresh")}<span class="all">一覧を見る</span></div>
  <div class="side-find">${icon("search")}ID・言葉で探す</div>
  <div class="side-group">作業中<span class="num">2</span></div>
  ${taskRow("T-412", "検索の索引を作り直す", "run", 2)}
  ${taskRow("T-415", "結果の並び順を調整する", "run", 2)}
  <div class="side-group">つぎ<span class="num">2</span></div>
  ${taskRow("T-418", "絞り込みのチップを追加する", "ready", 2)}
  ${taskRow("T-421", "検索の履歴を表示する", "ready", 1)}
</div>
<div class="side-foot">${[["ctx", 46], ["5h", 52], ["7d", 63], ["Fable", 45]]
  .map(([name, value]) => `<div class="meter"><div class="row"><span>${name}</span><span class="num">${value}%</span></div><div class="bar"><i style="width:${value}%"></i></div></div>`)
  .join("")}</div>`

/* ---------- 今の「手順」の面: 段の行（id）・空き・図の箱・手元（絶対パス）・目安の残り ---------- */
const dot = (state) => `<span class="dot ${state ?? ""}"></span>`
const tick = (state, label) => `<span class="tick ${state}"><i></i><span>${label}</span></span>`
const nowDiagram = (lane) => {
  const now = currentIndex(lane)
  const heads = lane.stages
    .map((s, i) => {
      const time = s.state === "done" ? `${s.min}分` : s.state === "run" ? `${s.min}分〜` : ""
      return `<p class="col-head${i === now ? " cur" : ""}" style="grid-column:${i + 1}"><span class="n">${s.id}</span><span class="t">${time}</span></p>`
    })
    .join("")
  const implRunning = now < lane.impl
  const scale = `<div class="scale" style="--steps:${lane.impl}">${lane.stages
    .slice(0, lane.impl)
    .map((s) => tick(s.state === "done" ? "done" : s.state === "run" ? "now" : "", s.state === "done" ? "✓" : s.state === "run" ? "いま" : ""))
    .join("")}</div>`
  const implBox = `
    <div class="box${implRunning ? " run" : ""}" style="grid-column:1 / span ${lane.impl}">
      <div class="box-row">${dot(implRunning ? "" : "done")}<b>実装</b><span class="tm">${implRunning ? lane.elapsed : "12分"}</span></div>
      <div class="box-row"><span class="badge">implementer</span>${implRunning ? "" : "<span>済み</span>"}</div>
      ${scale}
    </div>`
  const after = lane.stages.slice(lane.impl).map((s, offset) => {
    const column = lane.impl + offset + 1
    if (s.state === "run") {
      return `<div class="box run" style="grid-column:${column}"><div class="box-row">${dot()}<b>レビュー</b><span class="tm">${s.min}分</span></div><div class="box-row"><span class="badge">acceptor</span></div></div>`
    }
    return `<div class="box next" style="grid-column:${column}"><div class="box-row"><b>${s.id}</b></div><span>これから</span></div>`
  })
  return `
  <section class="dia-block">
    <h3 class="dia-head"><span class="mark sm"></span><span class="id-chip">${lane.id}</span><span class="name">${lane.title}</span><span class="chip run">動いている 1</span>${implRunning ? "" : '<span class="chip ok">済み 1</span>'}<span class="gap"></span><span class="tm">経過 ${lane.elapsed}</span></h3>
    <div class="dia" style="--cols:${lane.stages.length}">${heads}<div class="spacer"></div>${implBox}${after.join("")}</div>
  </section>`
}
const boardNow = () => `
<div class="board" aria-label="依頼の手順">
  <div class="board-top"><span class="ttl">依頼の手順</span><span class="chip">2 レーン</span></div>
  ${nowDiagram(LANE_A)}
  ${nowDiagram(LANE_B)}
  <div class="hand-now">
    <div class="hand-head">${dot()}<b>T-412 の 実装</b><span class="badge">tsukumo-workflow:implementer · claude-sonnet-5-5</span><span class="total">手順 38</span></div>
    <ol>
      <li class="run">${dot()}<span class="clock">13:19:48</span>Edit /Users/you/workspaces/search-app/t-412/src/search/query-plan.ts<span class="tm">12秒</span></li>
      <li>${dot("done")}<span class="clock">13:19:10</span>Bash pnpm run test test/search<span class="tm">38秒</span></li>
    </ol>
  </div>
  <div class="board-foot"><span class="chip">目安の残り ${REMAINING}</span></div>
</div>`

/* ---------- 案C: 1段の図 ---------- */
const phaseCell = (s) => {
  const time = s.state === "done" ? `${s.min}分` : s.state === "run" ? `${s.min}分〜` : ""
  const lead = s.state === "done" ? `<span class="ok">${icon("check", true)}</span>` : ""
  return `<div class="ph ${s.state ?? "next"}"${s.state === "run" ? ` style="--at:${s.at}%"` : ""}><i></i><span class="nm">${lead}<span>${s.name}</span></span><span class="t">${time}</span></div>`
}
const agentBar = (a, chosen) => {
  const lead = a.state === "done" ? `<span class="ok">${icon("check", true)}</span>` : dot()
  const tail = a.state === "done" ? `<span class="tm">済み</span>` : `<span class="tm">作業中</span>`
  return `<button class="agent ${a.state}${chosen ? " chosen" : ""}" type="button" title="${a.type}" style="grid-column:${a.from} / span ${a.span}">${lead}<b>${a.role}</b><span class="ty">${a.model}</span>${tail}</button>`
}
/** 列の幅: いまのフェーズは名前を切らない幅、これからは名前の幅、済みは残りを等分。段と帯で同じ並びを使い、帯の範囲を列にそろえる。 */
const columnsOf = (lane) =>
  lane.stages
    .map((s) =>
      s.state === "run" ? "minmax(max-content, 1.3fr)" : s.state === "done" ? "minmax(0, 1fr)" : "minmax(max-content, 0.5fr)",
    )
    .join(" ")
const laneSection = (lane, { shown, chosenAgent }) => `
<section class="lane" aria-label="${lane.id} ${lane.title}">
  <div class="lane-head${shown ? " is-shown" : ""}" role="button" tabindex="0" aria-pressed="${shown}">
    <span class="mark sm"></span><span class="lid">${lane.id}</span><span class="ltitle">${lane.title}</span>
    ${shown ? `<span class="shown">${icon("check", true)}ピルに表示中</span>` : ""}
    <span class="gap"></span><span class="pos">${positionOf(lane)}</span>
  </div>
  <div class="phases" style="grid-template-columns:${columnsOf(lane)}">${lane.stages.map(phaseCell).join("")}</div>
  <div class="agents" style="grid-template-columns:${columnsOf(lane)}">${lane.agents.map((a) => agentBar(a, a === chosenAgent)).join("")}</div>
</section>`

const HANDS = {
  "T-412": {
    who: "実装役",
    type: "Sonnet 5.5",
    count: 38,
    rows: [
      { state: "done", tool: "Read", dir: "src/search/", file: "index-reader.ts" },
      { state: "done", tool: "Edit", dir: "src/search/", file: "index-reader.ts" },
      { state: "done", tool: "Bash", dir: "", file: "pnpm run test test/search（212 件）", tm: "38秒" },
      { state: "run", tool: "Edit", dir: "src/search/", file: "query-plan.ts", tm: "12秒" },
    ],
  },
  "T-415": {
    who: "レビュー役",
    type: "Opus 5.5",
    count: 14,
    rows: [
      { state: "done", tool: "Bash", dir: "", file: "git diff main...HEAD --stat", tm: "3秒" },
      { state: "done", tool: "Read", dir: "src/search/", file: "sort.ts" },
      { state: "done", tool: "Bash", dir: "", file: "pnpm run test test/search/sort（48 件）", tm: "21秒" },
      { state: "run", tool: "Read", dir: "src/search/", file: "sort-rule.ts", tm: "8秒" },
    ],
  },
}
/** 手元。案C は持ち主のレーンの直下に差し込み（inline）、案D は面の下に置く。 */
const hand = (lane, inline = false) => {
  const h = HANDS[lane.id]
  return `
<div class="hand${inline ? " inline" : ""}" aria-label="手元">
  <div class="hh"><span class="ttl">手元</span>${inline ? "" : `<span class="lid mono">${lane.id}</span>`}<b>${h.who}</b><span class="ty">${h.type}</span><span class="tm">操作 ${h.count}</span></div>
  <ol>${h.rows
    .map(
      (r) =>
        `<li class="${r.state === "run" ? "run" : ""}">${r.state === "run" ? dot() : `<span class="ok">${icon("check", true)}</span>`}<span class="tool">${r.tool}</span><span class="tgt"><span class="dir">${r.dir}</span>${r.file}</span><span class="tm">${r.tm ?? ""}</span></li>`,
    )
    .join("")}</ol>
</div>`
}
const keys = `<div class="keys"><span><kbd>↑</kbd><kbd>↓</kbd>レーン</span><span><kbd>←</kbd><kbd>→</kbd>エージェント</span><span><kbd>Esc</kbd>閉じる</span></div>`
const boardC = () => {
  const chosen = shownLane.agents.find((a) => a.state === "run")
  return `
<div class="board" aria-label="依頼の手順">
  <div class="board-top"><span class="ttl">依頼の手順</span><span class="tm">経過<span class="num">${REQUEST_ELAPSED}</span></span></div>
  ${LANES.map(
    (lane) =>
      laneSection(lane, { shown: lane === shownLane, chosenAgent: lane === shownLane ? chosen : undefined }) +
      (lane === shownLane ? hand(lane, true) : ""),
  ).join("")}
  ${keys}
</div>`
}

/* ---------- 案D: 時間の帯（13:00〜13:36 を面の内側の幅 733px に） ---------- */
const PX = 733 / 36
const x = (min) => Math.round(min * PX)
const timeline = (lane, chosen) => {
  let t = lane.started
  const segs = lane.stages
    .filter((s) => s.state === "done" || s.state === "run")
    .map((s) => {
      const from = t
      t += s.min
      return `<div class="seg ${s.state}${s.state === "run" && chosen ? " chosen" : ""}" style="left:${x(from)}px;width:${x(t) - x(from) - 2}px" title="${s.name}"><span>${s.state === "run" ? "" : s.name}</span></div>`
    })
  const rest = lane.stages.filter((s) => !s.state).map((s) => s.name).join(" · ")
  const [low, high] = lane.eta
  const restSeg = `<div class="seg rest" style="left:${x(t)}px;width:${x(low) - x(t) - 2}px"><span>${rest}</span></div>`
  const eta = `<div class="eta" style="left:${x(low)}px;width:${x(high) - x(low)}px">〜13:${high}</div>`
  const agent = lane.agents.find((a) => a.state === "run")
  return `
  <div class="tl-lane">
    <div class="tl-head"><span class="mark sm"></span><span class="lid">${lane.id}</span><span class="ltitle">${lane.title}</span><span class="gap"></span><span class="cur"><b>${currentOf(lane).name}</b> · ${agent.role}</span><span class="pos">${positionOf(lane)}</span></div>
    <div class="tl-bar">${segs.join("")}${restSeg}${eta}</div>
  </div>`
}
const boardD = () => `
<div class="board" aria-label="依頼の手順">
  <div class="board-top"><span class="ttl">依頼の手順</span><span class="tm">経過<span class="num">${REQUEST_ELAPSED}</span></span></div>
  <div class="axis">${[0, 10, 30]
    .map((m) => `<span style="left:${x(m)}px">13:${String(m).padStart(2, "0")}</span>`)
    .join("")}<span class="at-now" style="left:${x(20)}px">いま 13:20</span></div>
  <div class="tl-wrap">
    ${timeline(LANE_A, true)}
    ${timeline(LANE_B, false)}
    <div class="nowline" style="left:${x(20)}px"></div>
  </div>
  ${hand(LANE_A)}
</div>`

/* ---------- 組み立て ---------- */
const PILLS = {
  "now-run": pillNow,
  "now-board": pillNow,
  "a-run": () => pillTidy(false),
  "b-run": () => pillTidy(true),
  "b-tip": () => pillTidy(true, { hoverOther: currentIndex(LANE_B) }),
  "c-board": () => pillTidy(true),
  "c-switch": () => pillTidy(true, { lane: LANE_B }),
  "d-board": () => pillTidy(true),
}
const BOARDS = { "now-board": boardNow, "c-board": boardC, "c-switch": boardC, "d-board": boardD }

stage.innerHTML = `
  ${outline}
  ${side}
  ${stream}
  ${voice}
  ${(PILLS[scene] ?? pillNow)()}
  ${BOARDS[scene] ? BOARDS[scene]() : ""}
  ${scene === "b-tip" ? tipOther() : ""}
`
