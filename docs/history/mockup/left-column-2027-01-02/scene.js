const params = new URLSearchParams(location.search)
const state = {
  design: params.get("design") ?? "a",
  turns: Number(params.get("turns") ?? 5),
  run: params.get("run") === "1",
  viewing: params.get("viewing") ?? "",
  finding: params.get("finding") === "1",
  query: params.get("q") ?? "",
  at: { turn: 0, head: -1 },
}
const app = document.getElementById("app")
const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  pin: '<path d="M12 17v5M9 3h6l-1 7 4 4H6l4-4z"/>',
  stopped: '<path d="M9 7v10M15 7v10"/>',
  failed: '<path d="M18 6 6 18M6 6l12 12"/>',
  ask: '<path d="M8.5 9a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1-1.5 2.3M12 18.5v.1"/>',
  play: '<path d="m7 4 12 8-12 8z"/>',
  file: '<path d="M14 3H6v18h12V7zM14 3v4h4M9 12h6M9 16h6"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  switch: '<path d="m8 9 4-4 4 4M8 15l4 4 4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
}
const STATE_LABELS = { done: "完了", stopped: "止めた", failed: "失敗", ask: "答え待ち", run: "作業中" }
const icon = (name, cls = "") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`

/** 見出し: 終わったら書き手の付けた題、それまではタスクの名前、無ければ依頼の1行目。 */
const nameOf = (turn) => turn.name || TASK_NAMES[/^\/\S+ (T-\d+)$/.exec(turn.ask)?.[1]] || turn.ask
const shown = () => PAST.find((past) => past.id === state.viewing)
const liveTurns = () => turnsOf(state.turns, state.run)
const currentTurns = () => shown()?.turns ?? liveTurns()

function node(turn) {
  if (turn.state === "done") return '<span class="node"></span>'
  return `<span class="node mark ${turn.state}">${turn.state === "run" ? "" : icon(turn.state)}</span>`
}

function thread() {
  const turns = currentTurns()
  if (!turns.length) return '<p class="blank">依頼を送ると、ここに並ぶ</p>'
  const rows = turns.map((turn, t) => {
    const open = t === state.at.turn
    const heads = open && turn.heads
      ? `<ol class="heads">${turn.heads.map((head, h) => `<li data-head="${h}"><button class="name" data-go="${t}:${h}">${head.text}</button></li>`).join("")}</ol>`
      : ""
    return `<li class="turn ${turn.state} ${open ? "open" : ""} ${heads ? "long" : ""}" data-turn="${t}">${node(turn)}<button class="name" data-go="${t}:-1" aria-label="${STATE_LABELS[turn.state]}: ${nameOf(turn)}" title="${turn.at ?? ""} ${turn.ask}">${nameOf(turn)}</button>${heads}</li>`
  })
  return `<nav class="thread" aria-label="やり取り"><ol>${rows.join("")}</ol><span class="lit"></span><span class="bead"></span></nav>`
}

function head(search) {
  const past = shown(), session = past ?? NOW
  const started = Boolean(state.turns || past)
  const meta = started
    ? `<p class="meta"><span>${past ? `${past.day} ${past.when} – ${past.until}` : `${NOW.when}〜`}</span><span>${session.task}</span>${session.tree === NOW.tree ? "" : `<span>${session.tree}</span>`}</p>`
    : ""
  return `<header class="head"><h2>${started ? session.title : "新しいセッション"}</h2>${search ? `<button class="icon" data-do="find" aria-label="すべてのセッションから探す（⌘J）" title="⌘J">${icon("search")}</button>` : ""}${meta}</header>`
}

const pastRow = (past, meta) => `<li><button class="past ${past.id === state.viewing ? "picked" : ""}" data-past="${past.id}" ${past.id === state.viewing ? 'aria-current="true"' : ""}>${past.pin ? icon("pin", "pin") : ""}${past.title} <small>${meta}</small></button></li>`

const SHELF_MAX = 6, SHELF_MIN = 3, SHELF_MIN_SHORT = 1
/** ピンの新しい1件と、ほかの新しい順。出す件数は fitShelf が決める。 */
const recent = () => [...PAST.filter((past) => past.pin).slice(0, 1), ...PAST.filter((past) => !past.pin)].slice(0, SHELF_MAX)
/** やり取りがスクロールせずに収まるところまで、古い行から減らす。表示中の行は残す。 */
function fitShelf() {
  const rows = [...app.querySelectorAll(".shelf li")], box = app.querySelector(".thread")
  for (const row of rows) row.hidden = false
  const least = innerHeight < 700 ? SHELF_MIN_SHORT : SHELF_MIN
  for (const row of rows.slice(least).toReversed()) {
    if (!box || box.scrollHeight <= box.clientHeight + 1) break
    if (!row.querySelector(".picked")) row.hidden = true
  }
}
const shelf = () => `<section class="shelf" aria-label="これまでのセッション"><header><h3>これまで</h3><button class="all" data-do="find" aria-label="すべてのセッションを開く">すべて${icon("next")}</button></header><ul>${recent().map((past) => pastRow(past, past.day)).join("")}</ul></section>`

const foldText = (text) => text.normalize("NFKC").toLowerCase()
function pastList() {
  const hit = PAST.filter((past) => foldText(`${past.id} ${past.title} ${past.task} ${past.tree}`).includes(foldText(state.query)))
  const rowOf = (past) => pastRow(past, `<span>${past.when}</span><span>${past.task}</span>${past.tree === NOW.tree ? "" : `<span>${past.tree}</span>`}`)
  const days = [...new Set(hit.map((past) => past.day))]
  return days.map((day) => `<section><h3>${day}</h3><ul>${hit.filter((past) => past.day === day).map(rowOf).join("")}</ul></section>`).join("") || '<p class="blank">当てはまるセッションは無い</p>'
}
const finder = (close) => `<div class="find">${icon("search")}<input aria-label="セッションを探す" placeholder="題・タスク番号で探す" />${close ? `<button class="icon" data-do="close" aria-label="一覧を閉じる">${icon("close")}</button>` : ""}</div>`

function nowCard() {
  const rows = liveTurns().map((turn, t) => {
    const open = t === state.at.turn
    const row = `<button class="row" data-go="${t}:-1"><i>${open ? "●" : { done: "✓", stopped: "‖", run: "…" }[turn.state]}</i><span>${turn.ask}</span></button>`
    return open ? `<div class="open">${row}${(turn.heads ?? []).map((h, i) => `<button class="sub" data-go="${t}:${i}" data-head="${i}">${h.text}</button>`).join("")}</div>` : row
  })
  return `<div class="card"><button class="title"><span>${NOW.title}</span>${icon("switch")}</button><div class="rows">${rows.join("")}</div></div>`
}

function leftColumn() {
  if (state.design === "now") return nowCard()
  if (state.design === "a" && state.finding) return `<div class="flow">${finder(true)}<div class="list">${pastList()}</div></div>`
  if (state.design === "a") return `<div class="flow">${head(true)}${thread()}${shelf()}</div>`
  if (state.design === "b") return `<div class="flow">${head(false)}${thread()}</div>`
  return `<div class="flow">${head(false)}${finder(false)}<div class="list">${pastList()}</div></div>`
}

const FIGURES = {
  rows: '<div class="figure"><div>売上の一覧</div><div class="off">在庫の一覧<small>読み込みが終わるまで押せない</small></div><div class="off">返品の一覧<small>別の画面で編集中</small></div></div>',
  steps: '<div class="figure steps"><div>名前</div><div>状態</div><div>理由</div></div>',
  bars: '<div class="figure bars"><div style="--w:38%">1440px・1行</div><div style="--w:38%">820px・1行</div><div style="--w:72%">390px・2行</div></div>',
}

/** いまのセッションの状態。過去のセッションを読んでいるあいだも替えない。 */
const statusLine = () => !liveTurns().length ? "依頼を待っている" : state.run ? '<span class="node mark run"></span>折り返しの位置を調べている' : `${icon("check")}できました`

function pastMain(past) {
  const log = past.turns.map((turn, t) => `<li data-anchor="${t}:-1"><b>${turn.name}</b><p>${turn.end}</p><span class="was">${turn.ask}</span><button class="chip">${icon("file")}レポート</button></li>`)
  return `<div class="strip">${statusLine()}<button class="chip end" data-do="now">${icon("back")}いまへ戻る</button></div>
  <div class="stream" tabindex="0" role="region" aria-label="${past.title}"><article class="paper"><div class="lead"><p>${past.about}</p>${past.rest ? `<p class="rest"><b>残り</b>${past.rest}</p>` : ""}<div class="said"><span class="face"></span><p>${past.last}</p></div></div><ol class="log">${log.join("")}</ol></article></div>
  <div class="write resume"><span>${state.run ? "いまの作業が終わると続けられる" : "依頼は、このセッションの続きとして届く"}</span><button class="go" data-do="resume" ${state.run ? "disabled" : ""}>${icon("play")}ここから続ける</button></div>`
}

function ticks(turns) {
  const marks = turns.map((turn, t) => `<i data-tick="${t}:-1"></i>${(t === state.at.turn && turn.heads ? turn.heads : []).map((_, h) => `<i class="sub" data-tick="${t}:${h}"></i>`).join("")}`)
  return `<div class="ticks ${params.get("sheet") ? "pinned" : ""}"><div class="marks" tabindex="0" aria-label="やり取り">${marks.join("")}</div><div class="sheet">${thread()}</div></div>`
}

function main() {
  const past = shown()
  if (past) return pastMain(past)
  const turns = liveTurns(), last = turns.findLastIndex((turn) => turn.heads)
  const body = turns.map((turn, t) => {
    if (turn.state === "run") return `<p class="asked" data-anchor="${t}:-1">${turn.ask}</p><div class="paper"><p class="blank">作業中</p></div>`
    if (t < last) return `<section class="fold" data-anchor="${t}:-1"><b>${nameOf(turn)}</b><span>${turn.at}</span><p>${turn.end}</p></section>`
    return `<p class="asked" data-anchor="${t}:-1">${turn.ask}</p><article class="paper"><h2>${turn.end}</h2>${turn.heads.map((h, i) => `<section data-anchor="${t}:${i}"><h3>${h.text}</h3><p>${h.body}</p>${FIGURES[h.figure]}</section>`).join("")}</article>`
  })
  return `${state.design === "c" && turns.length ? ticks(turns) : ""}<div class="strip">${statusLine()}<button class="chip end">手順</button></div>
  <div class="stream" tabindex="0" role="region" aria-label="会話">${body.join("")}<div class="tail"></div></div>
  <div class="write">白鈴への依頼を書く<div><span>Opus</span><span>High</span><span>自動判定</span><button class="chip">${icon("plus")}新規</button></div></div>`
}

const side = () => state.design === "b"
  ? `<aside class="side">${finder(false)}<div class="list"><section><h3>開いている</h3><button class="live ${shown() ? "" : "picked"}" data-do="now"><span class="face"></span><span>空色の間</span><small>${state.run ? "作業中" : "完了"}</small></button><button class="live"><span class="face"></span><span>若葉の間</span><small>作業中 1/4</small></button></section>${pastList()}</div></aside>`
  : '<aside class="dock"><span class="face"></span><span class="face"></span></aside>'

function render(target) {
  const keep = app.querySelector(".stream")?.scrollTop ?? 0, listTop = app.querySelector(".list")?.scrollTop ?? 0
  const typing = document.activeElement?.matches(".find input")
  document.documentElement.style.setProperty("--side", state.design === "b" ? "264px" : "56px")
  app.className = state.design
  app.innerHTML = `${side()}<div class="bar"><span class="face"></span><b>atelier</b><span class="on">仕事</span><span>雑談</span><span>キャラ</span><span>トークン</span><span>成果</span><span>レポート</span></div>
  <div class="stage"><section class="left" aria-label="セッションとやり取り">${leftColumn()}<img class="portrait" src="art/portrait.webp" alt="" /></section><main class="main">${main()}</main><aside class="right">${[70, 92, 84, 60, 88, 46].map((w) => `<i style="width:${w}%"></i>`).join("")}</aside></div>`
  const portrait = app.querySelector("img.portrait")
  portrait.onerror = () => { const shape = document.createElement("div"); shape.className = "portrait"; portrait.replaceWith(shape) }
  const input = app.querySelector(".find input")
  if (input) { input.value = state.query; if (typing || state.finding) input.focus() }
  const list = app.querySelector(".list")
  if (list) list.scrollTop = listTop
  const stream = app.querySelector(".stream")
  stream.onscroll = spy
  for (const type of ["wheel", "touchmove", "keydown"]) stream.addEventListener(type, () => { held = false }, { passive: true })
  if (target) go(target.turn, target.head, true); else stream.scrollTop = keep
  fitShelf()
  watchThread()
  placeBead(true)
}

let held = false
/** 押した場所は、次に利用者がスクロールするまで保つ。 */
function go(turn, h, still) {
  const target = app.querySelector(`[data-anchor="${turn}:${h}"]`), stream = app.querySelector(".stream")
  if (target) {
    held = true
    const calm = still || matchMedia("(prefers-reduced-motion: reduce)").matches
    stream.scrollTo({ top: target.getBoundingClientRect().top - stream.getBoundingClientRect().top + stream.scrollTop - (h < 0 ? 0 : 8), behavior: calm ? "instant" : "smooth" })
  }
  setAt(turn, h)
}
function spy() {
  if (held) return
  const line = app.querySelector(".stream").getBoundingClientRect().top + 12, anchors = [...app.querySelectorAll("[data-anchor]")]
  const passed = anchors.filter((el) => el.getBoundingClientRect().top <= line).at(-1) ?? anchors[0]
  if (passed) setAt(...passed.dataset.anchor.split(":").map(Number))
}
function setAt(turn, h) {
  const moved = state.at.turn !== turn
  state.at = { turn, head: h }
  if (moved) {
    for (const [selector, html] of [[".card", nowCard], [".thread", thread]]) { const old = app.querySelector(selector); if (old) old.outerHTML = html() }
    fitShelf()
    watchThread()
  }
  placeBead(moved)
  for (const tick of app.querySelectorAll("[data-tick]")) tick.classList.toggle("at", tick.dataset.tick === `${turn}:${h}`)
}
/** 玉をいま読んでいる見出しへ移し、やり取りの頭からそこまでの糸を染める。 */
function placeBead(still) {
  const { turn, head: h } = state.at
  for (const el of app.querySelectorAll("[data-head]")) {
    const at = Number(el.dataset.head) === h
    el.classList.toggle("at", at)
    if (at) el.setAttribute("aria-current", "location"); else el.removeAttribute("aria-current")
  }
  const box = app.querySelector(".thread"), row = box?.querySelector(`[data-turn="${turn}"]`)
  if (!row) return
  row.classList.toggle("reading", h >= 0)
  const bead = box.querySelector(".bead"), lit = box.querySelector(".lit")
  bead.hidden = lit.hidden = h < 0 && row.querySelector(":scope > .node.mark") !== null
  const origin = box.getBoundingClientRect().top - box.scrollTop
  const mid = (el) => { const style = getComputedStyle(el); return el.getBoundingClientRect().top - origin + parseFloat(style.paddingTop) + parseFloat(style.lineHeight) / 2 }
  const from = mid(row.querySelector(":scope > .name")), to = h < 0 ? from : mid(row.querySelector(`[data-head="${h}"] .name`))
  box.classList.toggle("still", Boolean(still))
  lit.style.top = `${from}px`
  lit.style.height = `${to - from}px`
  bead.style.translate = `0 ${to - 5}px`
  if (still) requestAnimationFrame(() => box.classList.remove("still"))
  const low = to + 34 - box.scrollTop - box.clientHeight, high = to - 30 - box.scrollTop
  if (low > 0) box.scrollTop += low; else if (high < 0) box.scrollTop += high
  fadeThread()
}
function watchThread() {
  const box = app.querySelector(".thread")
  if (box) box.onscroll = fadeThread
}
/** 続きがある側の端だけを薄くする。 */
function fadeThread() {
  const box = app.querySelector(".thread")
  if (!box) return
  box.style.setProperty("--fade-top", `${Math.min(20, box.scrollTop)}px`)
  box.style.setProperty("--fade-end", `${Math.min(20, box.scrollHeight - box.clientHeight - box.scrollTop)}px`)
}

const latest = () => ({ turn: Math.max(0, currentTurns().length - 1), head: -1 })
let spot = null
function open(id) {
  if (!state.viewing) spot = { ...state.at }
  state.viewing = id
  state.at = { turn: 0, head: -1 }
  render(state.at)
  app.querySelector(".stream").scrollTop = 0
}
function backToNow() {
  Object.assign(state, { viewing: "", finding: false, query: "" })
  state.at = spot ?? state.at
  spot = null
  render(state.at)
}
function openList() {
  if (state.design === "a") { state.finding = true; render() }
  app.querySelector(".find input")?.focus()
}
app.addEventListener("click", (event) => {
  const at = event.target.closest("[data-go],[data-past],[data-do]")
  if (!at) return
  if (at.dataset.go) go(...at.dataset.go.split(":").map(Number))
  else if (at.dataset.past) open(at.dataset.past)
  else if (at.dataset.do === "find") openList()
  else if (at.dataset.do === "close") { Object.assign(state, { finding: false, query: "" }); render() }
  else if (at.dataset.do === "now") backToNow()
})
app.addEventListener("input", (event) => {
  state.query = event.target.value
  if (state.design === "b") render(); else app.querySelector(".list").innerHTML = pastList()
})
addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === "j") { event.preventDefault(); openList() }
  if (event.key === "Escape" && (state.viewing || state.finding)) backToNow()
  if (event.target.matches?.(".find input") && ["ArrowDown", "ArrowUp"].includes(event.key)) {
    event.preventDefault()
    const ids = [...app.querySelectorAll(".list [data-past]")].map((el) => el.dataset.past), i = ids.indexOf(state.viewing)
    const next = ids[event.key === "ArrowDown" ? Math.min(ids.length - 1, i + 1) : Math.max(0, i - 1)]
    if (!next) return
    open(next)
    app.querySelector(".find input").focus()
    app.querySelector(".past.picked")?.scrollIntoView({ block: "nearest" })
  }
})
addEventListener("resize", () => { fitShelf(); placeBead(true) })
addEventListener("message", (event) => {
  if (event.data?.to !== "left-column") return
  Object.assign(state, event.data.state, { viewing: "", finding: false, query: "" })
  spot = null
  state.at = latest()
  render(state.at)
})

const start = params.get("at")?.split(":").map(Number)
state.at = start ? { turn: start[0], head: start[1] } : state.viewing ? { turn: 0, head: -1 } : latest()
render(state.at)
