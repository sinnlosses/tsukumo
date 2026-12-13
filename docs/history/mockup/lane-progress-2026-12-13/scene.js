// 1つの会話の2つのレーンの進み具合 — 見本の場面を組み立てる。値と会話はすべて架空。
// ?scene=<案>-<場面>  案 a|b|c|d、場面 run|board|stop|run-390|board-390（案 d は menu|menu-390 も）
//                     中間レポートの2パターンは r1|r2、場面 run|run-390（ピルは案 d の閉じた形）

const query = new URLSearchParams(location.search)
const scene = query.get("scene") ?? "a-run"
const [plan, ...rest] = scene.split("-")
const moment = rest.join("-")
const phone = moment.endsWith("390")
const stage = document.getElementById("stage")

const icon = (name, small = false) =>
  `<svg class="i${small ? " s" : ""}" aria-hidden="true"><use href="#i-${name}"/></svg>`

/* ---------- 題材（レーン A・B の段と所要） ---------- */
const laneA = (stopScene) => ({
  id: "T-412",
  title: "検索の索引を作り直す",
  model: "sonnet",
  elapsed: stopScene ? "24分" : "18分",
  impl: 3,
  role: "実装役",
  type: "implementer",
  kind: "実装",
  stages: [
    { name: "索引の形を決める", state: "done", time: "6分" },
    { name: "書き込みを差し替える", state: "done", time: "9分" },
    { name: "読み出しを差し替える", state: "run", time: stopScene ? "9分" : "4分", at: stopScene ? 80 : 50 },
    { name: "レビュー" },
    { name: "振り返り" },
    { name: "マージ" },
  ],
})
const laneB = (stopScene) => ({
  id: "T-415",
  title: "結果の並び順を調整する",
  model: "sonnet",
  elapsed: stopScene ? "20分" : "14分",
  impl: 2,
  role: "レビュー役",
  type: "acceptor",
  kind: "レビュー",
  stopped: stopScene,
  stages: [
    { name: "並び順の規則を足す", state: "done", time: "5分" },
    { name: "画面の並びに反映する", state: "done", time: "7分" },
    { name: "レビュー", state: stopScene ? "stop" : "run", time: stopScene ? "8分" : "2分", at: 35 },
    { name: "振り返り" },
    { name: "マージ" },
  ],
})

const stopScene = moment === "stop"
const LANES = [laneA(stopScene), laneB(stopScene)]
const ELAPSED = stopScene ? "25分" : "18分"
const STEP_COUNT = stopScene ? 97 : 64
const open = moment.startsWith("board")
const menuOpen = moment.startsWith("menu")
const reports = plan === "r1" || plan === "r2"

const currentIndex = (lane) => lane.stages.findIndex((s) => s.state === "run" || s.state === "stop")
const positionOf = (lane) => `${currentIndex(lane) + 1}/${lane.stages.length}`
const currentOf = (lane) => lane.stages[currentIndex(lane)]
const markOf = (lane) => (lane.stopped ? "stop" : "")

/* ---------- 共有の部品 ---------- */
const track = (lane) =>
  `<div class="track">${lane.stages
    .map((s) => `<span class="${s.state ?? ""}"${s.state === "run" ? ` style="--at:${s.at}%"` : ""}></span>`)
    .join("")}</div>`
const chev = () => icon("chev-down", true).replace('class="i s"', 'class="i s chev"')
const stepsButton = (label = `手順 ${STEP_COUNT}件`) =>
  `<button class="steps${label === "" ? " only" : ""}" type="button" aria-expanded="${open}"${label === "" ? ` aria-label="手順 ${STEP_COUNT}件"` : ""}>${label}${chev()}</button>`
const tab = (lane, selected) =>
  `<button class="lane-tab" type="button" role="tab" aria-selected="${selected}"><span class="mark ${markOf(lane)}"></span>${lane.id}</button>`
const elapsedMeta = `<span class="meta">経過<span class="num">${ELAPSED}</span></span>`

/* ---------- ピル（案ごと） ---------- */
const pillA = () => {
  const row = (lane) => {
    const now = currentOf(lane)
    const note = lane.stopped ? `<span class="lnote">差し戻しの上限で止めた</span>` : ""
    return `
    <div class="lane-row">
      <span class="mark ${markOf(lane)}"></span>
      <div class="lane-line"><span class="lid">${lane.id}</span><span class="ltitle">${lane.title}</span><span class="sep"></span><span class="lstage">${now.name}</span>${note}<span class="gap"></span><span class="pos">${positionOf(lane)}</span></div>
      ${track(lane)}
    </div>`
  }
  return `<section class="pill rows" aria-label="進み具合"><div class="lane-rows">${LANES.map(row).join("")}</div><div class="pill-side">${elapsedMeta}${stepsButton()}</div></section>`
}
const pillB = () => {
  const [a, b] = LANES
  const tail = b.stopped
    ? `${b.id} は<b>レビュー</b>で<b>止めた</b>`
    : `${b.id} は<b>レビュー</b><span class="num">${positionOf(b)}</span>`
  const now = `${a.id} は<b>実装</b><span class="num">${positionOf(a)}</span>、${tail}`
  return `<section class="pill" aria-label="進み具合"><span class="mark"></span><span class="head">並行の実行</span><span class="sep"></span><span class="now">${now}</span><span class="gap"></span>${elapsedMeta}${stepsButton()}<div class="tracks">${LANES.map(track).join("")}</div></section>`
}
/* 選んだレーン（T-412）の今の形の右側: 一文と秒・位置・目安の残り */
const STATEMENT = stopScene
  ? `<b>index-store.ts</b> を編集しています<span class="num">8秒</span>`
  : `<b>query-plan.ts</b> を編集しています<span class="num">12秒</span>`
const REMAINING = stopScene ? "6〜11分" : "9〜15分"
const pillC = () => {
  const [a, b] = LANES
  return `<section class="pill" aria-label="進み具合" style="padding-left:12px;gap:8px"><div class="lane-tabs" role="tablist">${tab(a, true)}${tab(b, false)}</div><span class="sep"></span><span class="head">${currentOf(a).name}</span><span class="sep"></span><span class="now">${STATEMENT}</span><span class="gap"></span><span class="pos">${positionOf(a)}</span><span class="meta">あと<span class="num">${REMAINING}</span></span>${stepsButton()}${track(a)}</section>`
}
/* 案D: 頭にレーンを選ぶプルダウンの引き金（選んだレーンの印・ID・ほかのレーンの数「+1」・山形）。残りは案C と同じ選んだレーンの今の形 */
const moreChip = (selected) => {
  const rest = LANES.filter((lane) => lane !== selected)
  const stopped = rest.some((lane) => lane.stopped)
  return `<span class="lane-more${stopped ? " stop" : ""}" aria-label="ほかのレーン ${rest.length}件${stopped ? "（止めた）" : ""}">+${rest.length}</span>`
}
const lanePick = (selected, withMark) =>
  `<button class="lane-pick" type="button" aria-haspopup="menu" aria-expanded="${menuOpen}">${withMark ? `<span class="mark ${markOf(selected)}"></span>` : ""}<span class="lid">${selected.id}</span>${moreChip(selected)}${chev()}</button>`
const pillD = () => {
  const [a] = LANES
  return `<section class="pill pick" aria-label="進み具合">${lanePick(a, true)}<span class="sep"></span><span class="head">${currentOf(a).name}</span><span class="sep"></span><span class="now">${STATEMENT}</span><span class="gap"></span><span class="pos">${positionOf(a)}</span><span class="meta">あと<span class="num">${REMAINING}</span></span>${stepsButton()}${track(a)}</section>`
}

/* 狭い画面の頭のピル */
const pillA390 = () => {
  const row = (lane) => `
    <div class="lane-row">
      <span class="mark ${markOf(lane)}"></span>
      <div class="lane-line"><span class="pos">${positionOf(lane)}</span><span class="lid">${lane.id}</span><span class="lstage">${currentOf(lane).name}</span></div>
      ${track(lane)}
    </div>`
  return `<section class="pill rows" aria-label="進み具合"><div class="lane-rows">${LANES.map(row).join("")}</div>${stepsButton("")}</section>`
}
const pillB390 = () =>
  `<section class="pill" aria-label="進み具合"><span class="mark"></span><span class="head">並行 2件</span><span class="gap"></span><span class="meta">${ELAPSED}</span>${stepsButton()}<div class="tracks">${LANES.map(track).join("")}</div></section>`
const pillC390 = () => {
  const [a, b] = LANES
  return `<section class="pill" aria-label="進み具合" style="padding-left:8px"><div class="lane-tabs" role="tablist">${tab(a, true)}${tab(b, false)}</div><span class="pos">${positionOf(a)}</span><span class="gap"></span>${stepsButton("")}${track(a)}</section>`
}
const pillD390 = () => {
  const [a] = LANES
  return `<section class="pill pick" aria-label="進み具合">${lanePick(a, false)}<span class="head cut">${currentOf(a).name}</span><span class="gap"></span><span class="pos">${positionOf(a)}</span>${stepsButton("")}${track(a)}</section>`
}

/* 案D のプルダウンの一覧（今の Menu の面: 地・角丸 12・内側 4px・行の角丸 8）。広い画面は引き金の下、狭い画面は今の Menu と同じく下から上がる板 */
const laneStageText = (lane) => (lane.stopped ? `${currentOf(lane).name}で止めた` : currentOf(lane).name)
const laneMenu = () => `
<ul class="lane-menu" role="menu" aria-label="レーン">${LANES.map(
  (lane, i) =>
    `<li class="lane-opt${i === 0 ? " on" : ""}" role="menuitemradio" aria-checked="${i === 0}"><span class="mark ${markOf(lane)}"></span><span class="lid">${lane.id}</span><span class="ltitle">${lane.title}</span><span class="lstage">${laneStageText(lane)}</span><span class="pos">${positionOf(lane)}</span><span class="check">${i === 0 ? icon("check", true) : ""}</span></li>`,
).join("")}
</ul>`
const laneMenuSheet = () => `
<div class="veil"></div>
<div class="menu-sheet" role="menu" aria-label="レーンを選ぶ">
  <b class="menu-sheet-head">レーンを選ぶ</b>
  <ul>${LANES.map(
    (lane, i) =>
      `<li class="lane-opt${i === 0 ? " on" : ""}" role="menuitemradio" aria-checked="${i === 0}"><span class="mark ${markOf(lane)}"></span><span class="lid">${lane.id}</span><span class="ltitle">${lane.title}</span><span class="check">${i === 0 ? icon("check", true) : ""}</span><span class="sub"><span class="lstage">${laneStageText(lane)}</span><span class="pos">${positionOf(lane)}</span></span></li>`,
  ).join("")}</ul>
</div>`

/* ---------- 流れ・声・やり取りの一覧・サイドバー ---------- */
const request = (text, at) => `<div class="req"><time>${at}</time><p>${text}</p></div>`
const requestPhone = (text, at) => `<div class="req"><p>${text}</p><time>${at}</time></div>`
const say = (text, at) => `<div class="say"><p>${text}</p><time>${at}</time></div>`
const voice = (text, at) => `
<div class="voice">
  <p><svg class="tail" viewBox="0 0 21 18" aria-hidden="true"><path class="fill" d="M21 2 L1 1 L13 16.5 L21 16.5 Z"/><path class="edge" d="M19.6 2 L1 1 L13 16.5 L19.6 16.5"/></svg>${text}</p>
  <time>${at}</time>
</div>`
const balloon = (text, at) => `
<div class="balloon">
  <p><svg class="tail" viewBox="0 0 13 12" aria-hidden="true"><path class="fill" d="M13 1 L0 6 L13 11 Z"/><path class="edge" d="M12.6 1 L0 6 L12.6 11"/></svg>${text}</p>
  <time>${at}</time>
</div>`
const interim = `
<article class="interim">
  <div class="interim-head"><span>中間レポート</span><b>T-415 · 2/5 画面の並びに反映する</b><span class="tm">所要 <span class="num">7分</span></span></div>
  <p>検索の結果が、新しい並び順の規則どおりに並ぶようになった。</p>
</article>`
const LINE_START = "2件を並行で始めたぞ。T-415 はもうレビューに入ったのだ。"
const LINE_STOP = "T-415 はレビューの差し戻しが上限で止まったのだ。T-412 は実装を続けているぞ。"

/* 中間レポートの2パターン: 段が済んだ順（T-412 は 13:02 に、T-415 は 13:06 に始めた） */
const REPORTS = [
  { lane: "T-412", pos: "1/6", name: "索引の形を決める", time: "6分", body: "索引の項目を、語・位置・文書の3つに決めた。" },
  { lane: "T-415", pos: "1/5", name: "並び順の規則を足す", time: "5分", body: "並び順に、新しさと一致度の2つの規則を足した。" },
  { lane: "T-412", pos: "2/6", name: "書き込みを差し替える", time: "9分", body: "索引への書き込みを、新しい形に差し替えた。" },
  { lane: "T-415", pos: "2/5", name: "画面の並びに反映する", time: "7分", body: "一覧が新しい規則どおりに並ぶようになった。" },
]
const LINE_BEGIN = "2件を並行で始めるぞ。段が済むたびに知らせるのだ。"
const LINE_LATEST = `<span class="nobr">T-415</span> はレビューに入ったぞ。<span class="nobr">T-412</span> は3つめの段なのだ。`
/** パターン1: 段ごとに1枚。見出しの頭に ID、左の縁の線（T-412 は実線・T-415 は点線）でレーンを見分ける。 */
const laneReport = (r) => `
<article class="interim lane-line-${r.lane === LANES[0].id ? "a" : "b"}">
  <div class="interim-head"><span>中間レポート</span><b><span class="lid">${r.lane}</span> · ${r.pos} ${r.name}</b><span class="tm">所要 <span class="num">${r.time}</span></span></div>
  <p>${r.body}</p>
</article>`
/** パターン2: 並行の依頼1つに1枚。列（狭い画面は節）＝レーンに済んだ段を積み、更新するたびに流れの末尾へ移る。 */
const mergedReport = () => {
  const column = (lane) => `
    <section class="merged-col">
      <h4><span class="lid">${lane.id}</span><span class="t">${lane.title}</span></h4>
      <ol>${REPORTS.filter((r) => r.lane === lane.id)
        .map((r) => `<li><div class="merged-row"><span class="p">${r.pos}</span><b>${r.name}</b><span class="tm">${r.time}</span></div><p>${r.body}</p></li>`)
        .join("")}</ol>
    </section>`
  return `
<article class="interim merged">
  <div class="interim-head"><span>中間レポート · 並行 <span class="num">2</span> 件</span><span class="tm">更新 <span class="num">13:18</span></span></div>
  <div class="merged-cols">${LANES.map(column).join("")}</div>
</article>`
}
const REPORT_FLOW = { r1: () => REPORTS.map(laneReport).join(""), r2: mergedReport }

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

/* ---------- 「手順」の面の部品 ---------- */
const tick = (state, label) => `<span class="tick ${state}"><i></i><span>${label}</span></span>`
const scaleOf = (lane, numbered) => {
  const implStages = lane.stages.slice(0, lane.impl)
  return `<div class="scale" style="--steps:${lane.impl}">${implStages
    .map((s, i) => {
      const mark = s.state === "done" ? "✓" : s.state === "run" ? "いま" : ""
      return tick(s.state === "done" ? "done" : s.state === "run" ? "now" : "", numbered ? `${i + 1} ${mark}` : mark)
    })
    .join("")}</div>`
}
const implTime = (lane) => {
  const implStages = lane.stages.slice(0, lane.impl)
  return implStages.some((s) => s.state === "run") ? lane.elapsed : "12分"
}
const dot = (state) => `<span class="dot ${state ?? ""}"></span>`
const upcomingBox = (name, column) =>
  `<div class="box next" style="grid-column:${column}"><div class="box-row"><b>${name}</b></div><span>これから</span></div>`

/** 今の形のワークフローの図1本（列=フェーズ・箱=エージェント。実装は範囲の箱に目盛り）。 */
const diagram = (lane, { pressed, withName }) => {
  const now = currentIndex(lane)
  const heads = lane.stages
    .map((s, i) => {
      const time = s.state === "done" ? s.time : s.state === "run" ? `${s.time}〜` : ""
      return `<p class="col-head${i === now ? " cur" : ""}" style="grid-column:${i + 1}"><span class="n">${s.name}</span><span class="t">${time}</span></p>`
    })
    .join("")
  const implRunning = now < lane.impl
  const implBox = `
    <div class="box${implRunning ? " run" : ""}${pressed && implRunning ? " pressed" : ""}" style="grid-column:1 / span ${lane.impl}">
      <div class="box-row">${dot(implRunning ? "" : "done")}<b>実装役</b><span class="tm">${implTime(lane)}</span></div>
      <div class="box-row"><span class="badge">implementer</span>${implRunning ? "" : "<span>済み</span>"}</div>
      ${scaleOf(lane, false)}
    </div>`
  const after = lane.stages.slice(lane.impl).map((s, offset) => {
    const column = lane.impl + offset + 1
    if (s.state === "run") {
      return `<div class="box run" style="grid-column:${column}"><div class="box-row">${dot()}<b>${lane.role}</b><span class="tm">${s.time}</span></div><div class="box-row"><span class="badge">acceptor</span></div></div>`
    }
    return upcomingBox(s.name, column)
  })
  const running = lane.stages.some((s) => s.state === "run") ? 1 : 0
  const doneAgents = implRunning ? 0 : 1
  return `
  <section class="dia-block">
    <h3 class="dia-head">${withName ? `<span class="mark ${markOf(lane)}"></span><span class="id-chip">${lane.id}</span><span class="name">${lane.title}</span>` : `<span class="name">${lane.title}</span>`}<span class="chip run">動いている ${running}</span>${doneAgents > 0 ? `<span class="chip ok">済み ${doneAgents}</span>` : ""}<span class="gap"></span><span class="tm">経過 ${lane.elapsed}</span></h3>
    <div class="dia" style="--impl:${lane.impl};--after:${lane.stages.length - lane.impl};--impl-fr:${lane.impl > 2 ? "1.35fr" : "1fr"}" data-dia>${heads}${implBox}${after.join("")}<svg class="arrows" aria-hidden="true"></svg></div>
  </section>`
}
const hand = `
<div class="hand">
  <div class="hand-head">${dot()}<b>T-412 の実装役</b><span class="badge">tsukumo-workflow:implementer · sonnet</span><span class="total">手順 38</span></div>
  <ol>
    <li>${icon("check", true)}<span class="tool">Read</span>src/search/index-reader.ts</li>
    <li>${icon("check", true)}<span class="tool">Edit</span>src/search/index-reader.ts</li>
    <li>${icon("check", true)}<span class="tool">Bash</span>pnpm run test test/search（212 件）<span class="tm">38秒</span></li>
    <li class="run">${dot()}<span class="tool">Edit</span>src/search/query-plan.ts<span class="tm">12秒</span></li>
  </ol>
</div>`

const boardA = () => `
<div class="board" id="board" aria-label="依頼の手順">
  <div class="board-top"><span>依頼の手順</span><span class="chip">2 レーン</span></div>
  ${diagram(LANES[0], { pressed: true, withName: true })}
  ${diagram(LANES[1], { pressed: false, withName: true })}
  ${hand}
</div>`

const boardB = () => {
  const [a, b] = LANES
  const next = `<td><div class="cell next">これから</div></td>`
  const header = (lane) =>
    `<th scope="row"><span class="lane-name"><span class="mono">${lane.id}</span><span class="t">${lane.title}</span></span><span class="lane-tag">${lane.model} · ${lane.elapsed}</span></th>`
  return `
<div class="board" id="board" aria-label="依頼の手順">
  <div class="board-top"><span>依頼の手順</span><span class="chip">2 レーン</span></div>
  <table class="lanes">
    <caption class="sr" hidden>レーンごとの段の進み具合</caption>
    <colgroup><col class="lane-col"><col class="impl-col"><col><col><col></colgroup>
    <thead><tr><th scope="col">タスク</th><th scope="col">実装</th><th scope="col">レビュー</th><th scope="col">振り返り</th><th scope="col">マージ</th></tr></thead>
    <tbody>
      <tr>${header(a)}
        <td><div class="cell run pressed"><div class="box-row">${dot()}<b>実装役</b><span class="tm">${a.elapsed}</span></div>${scaleOf(a, true)}</div></td>
        ${next}${next}${next}
      </tr>
      <tr>${header(b)}
        <td><div class="cell"><div class="box-row"><span class="ok">${icon("check", true)}</span><b>済み</b><span class="tm">12分</span></div>${scaleOf(b, true)}</div></td>
        <td><div class="cell run"><div class="box-row">${dot()}<b>レビュー役</b></div><span class="mono">2分</span></div></td>
        ${next}${next}
      </tr>
    </tbody>
  </table>
  ${hand}
</div>`
}

const boardC = () => {
  const [a, b] = LANES
  return `
<div class="board" id="board" aria-label="依頼の手順">
  <div class="board-top"><div class="lane-tabs" role="tablist">${tab(a, true)}${tab(b, false)}</div><span class="chip">${a.stages.length} フェーズ</span></div>
  ${diagram(a, { pressed: true, withName: false })}
  ${hand}
</div>`
}

/* ---------- 狭い画面の板 ---------- */
const stepItem = (lane, s) => {
  if (s.state === "done") return `<li>${icon("check", true)}<span class="n">${s.name}</span><span class="tm">${s.time}</span></li>`
  if (s.state === "run")
    return `<li class="now"><span class="mark"></span><span class="n">${s.name}</span><span class="who">${lane.role}</span><span class="tm">${s.time}〜</span></li>`
  return `<li class="next"><span class="mark next"></span><span class="n">${s.name}</span></li>`
}
const sheetLane = (lane, withHead = true) => `
<section class="sheet-lane">
  ${withHead ? `<div class="sheet-lane-head"><span class="mark ${markOf(lane)}"></span><span class="mono">${lane.id}</span><span class="t">${lane.title}</span><span class="tm">${lane.elapsed}</span></div>` : `<div class="sheet-lane-head"><span class="t">${lane.title}</span><span class="tm">${lane.elapsed}</span></div>`}
  <ol class="step-list">${lane.stages.map((s) => stepItem(lane, s)).join("")}</ol>
</section>`
const sheet = (chip, body) =>
  `<div class="veil"></div><div class="sheet" role="dialog" aria-label="依頼の手順"><div class="sheet-head"><b>依頼の手順</b><span class="chip">${chip}</span></div><div class="sheet-body">${body}</div></div>`
const sheetA = () => sheet("2 レーン", LANES.map((lane) => sheetLane(lane)).join(""))
const sheetB = () => {
  const card = (lane) => {
    const implStages = lane.stages.slice(0, lane.impl)
    const implDone = implStages.filter((s) => s.state === "done").length
    const implRunning = implDone < lane.impl
    const chip = (state, label) => {
      const lead = state === "done" ? icon("check", true) : `<span class="mark ${state === "now" ? "" : "next"}"></span>`
      return `<span class="stage-chip ${state}">${lead}${label}</span>`
    }
    const after = lane.stages.slice(lane.impl).map((s) => chip(s.state === "run" ? "now" : "next", s.name))
    return `
    <div class="lane-card">
      <span class="lane-name"><span class="mono">${lane.id}</span><span class="t">${lane.title}</span></span>
      <span class="lane-tag">${lane.model} · ${lane.elapsed}</span>
      <div class="stage-chips">${chip(implRunning ? "now" : "done", `実装 <span class="num">${implDone}/${lane.impl}</span>`)}${after.join("")}</div>
    </div>`
  }
  return sheet("2 レーン", LANES.map(card).join(""))
}
const sheetC = () => {
  const [a, b] = LANES
  return sheet(`${a.stages.length} フェーズ`, `<div class="lane-tabs" role="tablist">${tab(a, true)}${tab(b, false)}</div>${sheetLane(a, false)}`)
}

/* ---------- 場面の組み立て ---------- */
const PILLS = { a: pillA, b: pillB, c: pillC, d: pillD, r1: pillD, r2: pillD }
const PILLS_390 = { a: pillA390, b: pillB390, c: pillC390, d: pillD390, r1: pillD390, r2: pillD390 }
/* 案D の「手順」の面と板は、案A と同じくレーンを縦に並べる */
const BOARDS = { a: boardA, b: boardB, c: boardC, d: boardA }
const SHEETS = { a: sheetA, b: sheetB, c: sheetC, d: sheetA }

const wideStream = () =>
  reports
    ? `${request("/next-task", "13:02")}${say(LINE_BEGIN, "13:03")}${REPORT_FLOW[plan]()}`
    : `${request("/next-task", "13:02")}${interim}${stopScene ? say(LINE_START, "13:17") : ""}`
const wideVoice = () => {
  if (reports) return voice(LINE_LATEST, "13:18")
  return stopScene ? voice(LINE_STOP, "13:25") : voice(LINE_START, "13:17")
}
const wide = () => `
${outline}
${PILLS[plan]()}
<div class="stream">${wideStream()}</div>
${wideVoice()}
${side}
${open ? BOARDS[plan]() : ""}
${menuOpen ? laneMenu() : ""}`

const narrow = () => `
${PILLS_390[plan]()}
<div class="stream${reports ? " full" : ""}">
  ${requestPhone("/next-task", "13:02")}
  ${reports ? `${say(LINE_BEGIN, "13:03")}${REPORT_FLOW[plan]()}` : interim}
</div>
${reports ? balloon(LINE_LATEST, "13:18") : balloon(LINE_START, "13:17")}
${open ? SHEETS[plan]() : ""}
${menuOpen ? laneMenuSheet() : ""}`

stage.classList.toggle("phone", phone)
stage.classList.toggle("tall", phone && plan === "a")
stage.dataset.scene = scene
stage.innerHTML = phone ? narrow() : wide()

/** ピルの下端から流れと「手順」の面を置く（2行のピルでは下へずれる）。 */
function place() {
  const pill = stage.querySelector(".pill")
  const bottom = pill.offsetTop + pill.offsetHeight
  stage.style.setProperty("--stream-top", `${bottom + (phone ? (plan === "a" ? 23 : 25) : 8)}px`)
  stage.style.setProperty("--board-top", `${bottom + 8}px`)
  const pick = pill.querySelector(".lane-pick")
  if (pick) stage.style.setProperty("--menu-left", `${pill.offsetLeft + pick.offsetLeft}px`)
}

/** 図の箱を、並びの順に左の箱の右端から右の箱の左端へ矢印で結ぶ（これからの箱へは破線）。 */
function drawArrows() {
  for (const box of stage.querySelectorAll("[data-dia]")) {
    const origin = box.getBoundingClientRect()
    const svg = box.querySelector("svg.arrows")
    const boxes = [...box.querySelectorAll(".box")]
    svg.innerHTML = boxes
      .slice(1)
      .map((to, i) => {
        const a = boxes[i].getBoundingClientRect()
        const b = to.getBoundingClientRect()
        const x1 = a.right - origin.left + 3
        const y1 = a.top + Math.min(a.height / 2, 28) - origin.top
        const x2 = b.left - origin.left - 7
        const y2 = b.top + Math.min(b.height / 2, 28) - origin.top
        const mid = (x1 + x2) / 2
        const dashed = to.classList.contains("next") || to.classList.contains("main")
        return `<path class="arrow${dashed ? " dash" : ""}" d="M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}"/><path class="arrow-end" d="M${x2 + 6} ${y2} l-7 -3.5 v7 z"/>`
      })
      .join("")
  }
}

place()
drawArrows()
document.fonts?.ready.then(() => {
  place()
  drawArrows()
})
