// 動く見本。URL の引数か、親のページからの postMessage で形と場面を替える。
// design: now（今の形）| tree（1本の木）| title（いまの題を頭に）| tabs（タブを残す）
// wide: sheet（大きな画面）| grow（カードが右へ伸びる）。今の形では、今の切り替え画面が開く。
const query = new URLSearchParams(location.search)
const state = {
  design: query.get("design") ?? "tree",
  wide: query.get("wide") ?? "sheet",
  turns: Number(query.get("turns") ?? 12),
  sessions: Number(query.get("sessions") ?? 20),
  col: Number(query.get("col") ?? 258),
  busy: query.get("busy") === "1",
}
const fresh = () => ({
  currentId: "FA", side: "turns", folded: false, reading: undefined, allTurns: false,
  opened: new Set(), picked: undefined, pickedTurn: undefined,
  menu: false, big: query.get("big") === "1", drawer: false, axis: "day", scope: "all", word: "", pins: new Set(SESSIONS.filter((s) => s.pin).map((s) => s.id)),
})
let ui = fresh()
const app = document.getElementById("app")
if (query.get("bare") === "1") document.documentElement.classList.add("bare")

const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', right: '<path d="m9 6 6 6-6 6"/>', up: '<path d="m6 15 6-6 6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
  both: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>', pin: '<path d="M12 17v5M8 3h8l-1 7 3 4H6l3-4z"/>', close: '<path d="M6 6l12 12M18 6 6 18"/>', wide: '<path d="M15 3h6v6M21 3l-7 7M9 21H3v-6M3 21l7-7"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', back: '<path d="M15 6l-6 6 6 6"/>', plus: '<path d="M12 5v14M5 12h14"/>',
}
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`
const act = (name, value = "") => `data-act="${name}" data-value="${value}"`
const iconButton = (name, label, action, value, extra = "") => `<button class="icon ${extra}" aria-label="${label}" title="${label}" ${act(action, value)}>${icon(name)}</button>`

const old = () => state.design === "now"
const narrow = () => innerWidth <= 760 && query.get("bare") !== "1"
const all = () => (state.sessions === 1 ? SESSIONS.slice(0, 1) : SESSIONS)
const listed = () => (old() ? all().slice(0, 20) : all())
const byId = (id) => SESSIONS.find((s) => s.id === id)
const current = () => byId(ui.currentId)
const turnsOf = (s) => (s.id !== "FA" ? s.turns : state.turns === 0 ? [] : s.turns.slice(0, state.turns))
const readingIndex = () => Math.min(ui.reading ?? Infinity, turnsOf(current()).length - 1)
const sameTitle = (s) => all().filter((other) => nameOf(other) === nameOf(s)).length > 1
/** 今の形は SDK の題のまま。案では、コマンドだけの題と題なしを、タスクの題・レポートの結論・最初の依頼に替える。 */
function nameOf(s) {
  if (old()) return s.title || "（題なし）"
  return s.alt ?? s.title
}
const dayName = (day) => (day === TODAY ? "今日" : day === YESTERDAY ? "昨日" : day)
const whenOf = (s) => (s.day === TODAY || s.day === YESTERDAY ? s.end : `${s.day} ${s.end}`)
function metaOf(s, { tree = false, day = true } = {}) {
  const parts = [`<span class="mono">${day ? whenOf(s) : s.end}</span>`]
  if (s.id === ui.currentId) parts[0] = '<span class="now">いま</span>'
  for (const id of s.tasks) parts.push(`<span class="mono">${id}</span>`)
  if (sameTitle(s)) parts.push(`<span class="mono">${s.id}</span>`)
  if (tree) parts.push(`<span>${s.tree}</span>`)
  if (s.occupied) parts.push("<span>別のウィンドウで使用中</span>")
  if (s.expire) parts.push(`<span class="late">${s.expire}で消える</span>`)
  if (s.gone) parts.push("<span>レポートだけ残る</span>")
  return `<span class="meta">${parts.join("")}</span>`
}

/* やり取りの並び */
function turnRows(s, { limit = Infinity, live = true } = {}) {
  const turns = turnsOf(s)
  if (turns.length === 0) return '<p class="empty">依頼を送ると、ここに並ぶ</p>'
  const from = ui.allTurns || turns.length <= limit + 1 ? 0 : turns.length - limit
  const rows = turns.slice(from).map((turn, i) => {
    const index = from + i
    const reading = live ? index === readingIndex() : ui.picked === s.id && ui.pickedTurn === index
    const row = `<button class="turn ${reading ? "reading" : ""}" ${live ? act("read", index) : act("peek", `${s.id}:${index}`)}><span class="mark">${live && reading ? "●" : "✓"}</span><span>${turn.ask}</span></button>`
    const kids = live && reading ? `<button class="heading first" ${act("none")}>${turn.answer.slice(0, 22)}</button><button class="heading" ${act("none")}>確かめたこと</button>` : ""
    return row + kids
  })
  const before = from > 0 ? `<button class="more" ${act("allTurns")}>${icon("up")}前の ${from} 件</button>` : ""
  return before + rows.join("")
}

/* セッションの行 */
function sessionRow(s, { twist = false, tree = false, day = true } = {}) {
  const isCurrent = s.id === ui.currentId, open = isCurrent ? !ui.opened.has("closed") : ui.opened.has(s.id)
  const classes = ["row", isCurrent && "current", ui.picked === s.id && ui.pickedTurn === undefined && "picked", ui.pins.has(s.id) && "pinned", s.occupied && "busy"].filter(Boolean).join(" ")
  const mark = twist && !s.occupied ? `<button class="twist" aria-label="${open ? "やり取りを畳む" : "やり取りを開く"}" aria-expanded="${open}" ${act("twist", s.id)}>${icon("right")}</button>` : twist ? '<span class="twist"></span>' : ""
  const pin = tree || isCurrent ? "" : `<button class="icon pin" aria-label="${ui.pins.has(s.id) ? "ピンを外す" : "ピン留めする"}" ${act("pin", s.id)}>${icon("pin")}</button>`
  const row = `<div class="${classes}" data-session="${s.id}">${mark}<button class="open ${twist ? "" : "wide"}" ${s.occupied ? "disabled" : ""} ${act("pick", s.id)}><span class="name">${nameOf(s)}</span>${metaOf(s, { tree, day })}</button>${pin}</div>`
  if (!twist || !open || s.occupied) return row
  return `${row}<div class="kids">${turnRows(s, { limit: isCurrent ? 3 : Infinity, live: isCurrent })}</div>`
}
function oldRow(s) {
  const isCurrent = s.id === ui.currentId
  return `<div class="row ${isCurrent ? "current" : ""} ${ui.picked === s.id ? "picked" : ""}" data-session="${s.id}"><button class="open" ${act("pick", s.id)}><i class="dot"></i><span class="name">${nameOf(s)}</span><span class="mono">${isCurrent ? "いま" : ui.pins.has(s.id) ? s.expire ?? "" : s.end}</span></button></div>`
}
const label = (text, name) => `<div class="label">${name ? icon(name) : ""}${text}</div>`
/** この作業ツリーの、いま・ピン留め・今日・昨日。それより前は拡大した画面で見る。 */
function hereRows(render) {
  const here = listed().filter((s) => s.tree === HERE && s.id !== ui.currentId)
  const pinned = here.filter((s) => ui.pins.has(s.id)), rest = here.filter((s) => !ui.pins.has(s.id))
  const block = (text, rows, name) => (rows.length ? label(text, name) + rows.map(render).join("") : "")
  return { pinned: block("ピン留め", pinned, "pin"), today: block("今日", rest.filter((s) => s.day === TODAY)), yesterday: block("昨日", rest.filter((s) => s.day === YESTERDAY)), count: 1 + pinned.length + rest.filter((s) => s.day === TODAY || s.day === YESTERDAY).length }
}
const restCount = (shown) => all().length - shown
const restRow = (shown) => (restCount(shown) > 0 ? `<button class="more" ${act("big")}>${icon("wide")}ほかの ${restCount(shown)} 件</button>` : "")

/* カードの4つの形 */
const foldButton = () => iconButton(ui.folded ? "down" : "up", ui.folded ? "開く" : "畳む", "fold")
const findButton = () => iconButton("search", "すべてのセッションから探す（⌘J）", "big")
function card() {
  if (ui.big && state.wide === "grow" && !old() && !narrow()) return `<section class="card grown" aria-label="すべてのセッション">${browser(true)}</section>`
  return { now: cardNow, tree: cardTree, title: cardTitle, tabs: cardTabs }[state.design]()
}
const shell = (head, body, extra = "") => `<nav class="card ${extra}" aria-label="やり取りとセッション"><div class="head">${head}</div>${ui.folded ? "" : `<div class="list" data-scroll="card">${body}</div>`}</nav>`
// 探すボタンを足すと件数が1行に収まらないので、タブを残す案では件数を出さない。
const tabCount = (count) => (old() ? `<span class="count">${count}</span>` : "")
const tabHead = (count) => `<div class="tabs" role="tablist"><button class="tab" role="tab" aria-selected="${ui.side === "turns"}" ${act("side", "turns")}>やり取り${tabCount(turnsOf(current()).length)}</button><button class="tab" role="tab" aria-selected="${ui.side === "sessions"}" ${act("side", "sessions")}>セッション${tabCount(count)}</button></div>`
function cardNow() {
  const groups = hereRows(oldRow)
  const body = ui.side === "turns" ? turnRows(current()) : `${groups.pinned}${label("今日")}${oldRow(current())}${groups.today.replace(/^<div class="label">.*?<\/div>/, "")}${groups.yesterday}<button class="more" ${act("big")}>ほかの作業ツリー・探す<span class="mono">⌘J</span></button>`
  return shell(tabHead(groups.count) + foldButton(), body, "old")
}
function cardTabs() {
  const groups = hereRows((s) => sessionRow(s))
  const body = ui.side === "turns" ? turnRows(current()) : sessionRow(current()) + groups.pinned + groups.today + groups.yesterday + restRow(groups.count)
  return shell(tabHead(groups.count) + findButton() + foldButton(), body)
}
function cardTree() {
  const groups = hereRows((s) => sessionRow(s, { twist: true }))
  return shell(`<h2>セッション<span class="count">${groups.count}</span></h2>${findButton()}${foldButton()}`, sessionRow(current(), { twist: true }) + groups.pinned + groups.today + groups.yesterday + restRow(groups.count))
}
function cardTitle() {
  const head = `<button class="title-button" aria-expanded="${ui.menu}" aria-label="セッションを選ぶ" ${act("menu")}><span>${nameOf(current())}</span>${icon("both")}</button>${foldButton()}`
  return shell(head, turnRows(current()))
}

/* セッション1件のまとめ。今の「短縮IDを押すと出る欄」の中身（題・期間・要約・残り・最後のひとこと）を、カードと大きな画面で同じ形に詰める。 */
const LINES = ["できたよ。あとで見てみてね", "ここまで動いたよ。押して試してみて", "原因、見つけたよ", "3つ並べたから、見比べてみて"]
function digest(s, { inline = false, close = false, steps = false } = {}) {
  const turns = turnsOf(s), isCurrent = s.id === ui.currentId
  const summary = s.gone ? "会話の記録は消えている。タスクの最終レポートだけを読める。" : turns.length ? `${turns.slice(-2).map((t) => t.answer).join("。")}。` : "依頼を送ると、ここに要約が出る。"
  const reason = s.gone ? "記録が消えたので切り替えられない" : isCurrent ? "いま開いている" : state.busy ? "作業が終わると切り替えられる" : ""
  const go = `<div class="go">${reason ? `<span>${reason}</span>` : ""}${s.gone ? `<button class="plain" ${act("none")}>レポートを開く</button>` : isCurrent ? "" : `<button class="primary" ${reason ? "disabled" : ""} ${act("switch", s.id)}>切り替える</button>`}</div>`
  const facts = [s.id, `${s.day} ${s.start} – ${s.end}`, `依頼 ${turns.length}`, ...s.tasks, s.tree]
  const head = inline ? "" : `<div class="digest-head"><button class="icon back" aria-label="一覧へ戻る" ${act("unpick")}>${icon("back")}</button><h3>${nameOf(s)}</h3>${steps ? go : ""}${close ? iconButton("close", "閉じる", "unpick") : ""}</div><p class="facts mono">${facts.map((fact) => `<span>${fact}</span>`).join("")}</p>`
  const say = s.gone || turns.length === 0 ? "" : `<p class="say"><i class="face" role="img" aria-label="つくもの精霊"></i><span>「${LINES[s.index % LINES.length]}」</span></p>`
  const list = steps ? `<h4>${s.gone ? "最終レポート" : "やり取り"}</h4><div class="steps">${turns.map((t) => `<div class="step"><span class="mark">✓</span><span>${s.gone ? t.answer : t.ask}</span>${s.gone ? "" : `<small>${t.answer}</small>`}</div>`).join("")}</div>` : ""
  return `<div class="digest">${head}<p class="soft">${summary}</p>${s.rest ? `<p class="rest">残り：${s.rest}</p>` : ""}${say}${steps ? "" : go}</div>${list}`
}

/* 今の形の欄と、木の途中のやり取りを1件だけ見る欄 */
function detailBody(s, { steps = false, close = true } = {}) {
  const chosen = ui.picked === s.id && ui.pickedTurn !== undefined ? turnsOf(s)[ui.pickedTurn] : undefined
  const last = turnsOf(s).at(-1)
  const summary = s.gone ? "会話の記録は消えている。タスクの最終レポートだけを読める。" : `${turnsOf(s).slice(-2).map((t) => t.answer).join("。")}。`
  const list = steps ? `<div class="steps">${turnsOf(s).map((t, i) => `<button class="step ${ui.pickedTurn === i ? "reading" : ""}" ${act("peek", `${s.id}:${i}`)}><span class="mark">✓</span><span>${s.gone ? t.answer : t.ask}</span>${s.gone ? "" : `<small>${t.answer}</small>`}</button>`).join("")}</div>` : ""
  const isCurrent = s.id === ui.currentId
  const reason = s.gone ? "記録が消えたので切り替えられない" : isCurrent ? "いま開いている" : state.busy ? "作業が終わると切り替えられる" : ""
  return `<div class="detail-head"><button class="icon back" aria-label="一覧へ戻る" ${act("unpick")}>${icon("back")}</button><span class="id-big">${s.id}</span><span class="mono soft">${s.day} ${s.start} – ${s.end} · 依頼 ${turnsOf(s).length}</span>${close ? iconButton("close", "閉じる", "unpick") : ""}</div>
<h3>${nameOf(s)}</h3>${chosen ? `<div class="box"><b>${chosen.ask}</b>${chosen.answer}</div>` : `<p class="soft">${summary}</p>`}${list}${!steps && !chosen && last ? `<div class="box"><b>最後のひとこと</b>「${last.answer}ですよ」</div>` : ""}
<div class="go">${reason ? `<span>${reason}</span>` : ""}${s.gone ? `<button class="plain" ${act("none")}>レポートを開く</button>` : `<button class="primary" ${reason ? "disabled" : ""} ${act("switch", s.id)}>切り替える</button>`}</div>`
}
function popover() {
  if (ui.big || narrow() || ui.folded) return ""
  const left = 28 + state.col - 4, width = Math.min(468, innerWidth - left - 90)
  const place = `style="top:28px;left:${left}px;width:${width}px;max-height:${Math.min(660, innerHeight - 100)}px"`
  if (state.design === "title" && ui.menu) {
    const groups = hereRows(menuRow)
    // 幅があるので、ほかの作業ツリーの今日の分もここに並べる。
    const others = listed().filter((s) => s.tree !== HERE && s.day === TODAY)
    if (others.length) { groups.yesterday += label("ほかの作業ツリーの今日") + others.map(menuRow).join(""); groups.count += others.length }
    return `<section class="pop" ${place} aria-label="セッションを選ぶ">${searchField()}<div class="list" data-scroll="menu" style="padding:4px 8px 10px">${ui.word ? found().map(menuRow).join("") || '<p class="empty">当たるセッションが無い</p>' : menuRow(current()) + groups.pinned + groups.today + groups.yesterday + restRow(groups.count)}</div></section>`
  }
  if (ui.picked === undefined || state.design === "title") return ""
  return `<section class="pop detail" ${place} aria-label="セッションの詳細">${old() || ui.pickedTurn !== undefined ? detailBody(byId(ui.picked)) : digest(byId(ui.picked), { close: true })}</section>`
}
const menuRow = (s) => sessionRow(s, { tree: s.tree !== HERE }) + (ui.picked === s.id ? `<div class="detail" style="padding:4px 12px 14px 10px">${digest(s, { inline: true })}</div>` : "")

/* すべてのセッション */
const searchField = () => `<label class="search">${icon("search")}<input id="word" aria-label="セッションを探す" placeholder="題・依頼・タスク番号で探す" value="${ui.word}" /></label>`
const found = () => listed().filter((s) => (ui.scope === "all" || s.tree === HERE) && (ui.word === "" || `${s.id}${nameOf(s)}${s.title}${s.tree}${s.tasks.join()}`.toLowerCase().includes(ui.word.toLowerCase())))
function grouped(rows) {
  const keyOf = { day: (s) => dayName(s.day), tree: (s) => s.tree, task: (s) => (s.tasks[0] ? `${s.tasks[0]} ${TASK_NAMES[s.tasks[0]]}` : "タスクなし") }[ui.axis]
  const sorted = [...rows].sort((a, b) => b.day.localeCompare(a.day) || b.end.localeCompare(a.end))
  return Object.entries(Object.groupBy(sorted, keyOf)).map(([key, items]) => label(`${key}<span class="count">${items.length}</span>`) + items.map((s) => sessionRow(s, { tree: ui.axis !== "tree", day: ui.axis !== "day" })).join("")).join("") || '<p class="empty">当たるセッションが無い</p>'
}
function browser(grown) {
  const s = byId(ui.picked ?? found()[0]?.id ?? ui.currentId)
  const pick = (name, value, text) => `<button aria-pressed="${ui[name]}" ${act("set", `${name}:${value}`)}>${text}</button>`.replace(`aria-pressed="${ui[name]}"`, `aria-pressed="${ui[name] === value}"`)
  return `<div style="display:flex;border-bottom:1px solid var(--edge)"><div style="flex:1;min-width:0">${searchField().replace('class="search"', 'class="search" style="border:0"')}</div><div style="display:flex;align-items:center;gap:6px;padding-right:10px">${grown || narrow() ? "" : `<button class="plain" ${state.busy ? "disabled" : ""} ${act("none")}>＋ 新しいセッション</button>`}${iconButton("close", "閉じる", "small")}</div></div>
<div class="tools"><div class="segment" role="group" aria-label="並べる軸">${pick("axis", "day", "日付")}${pick("axis", "tree", "作業ツリー")}${pick("axis", "task", "タスク")}</div><div class="segment" role="group" aria-label="範囲">${pick("scope", "all", "すべて")}${pick("scope", "here", grown ? "ここだけ" : "この作業ツリー")}</div><span class="mono">${found().length}件</span></div>
<div class="columns ${ui.picked ? "reading" : ""}"><div class="list" data-scroll="all">${grouped(found())}</div><div class="detail" style="display:${narrow() && !ui.picked ? "none" : "flex"};flex-direction:column">${digest(s, { steps: true })}</div></div>`
}
function switcher() {
  const rows = found(), s = byId(ui.picked ?? rows[1]?.id ?? ui.currentId)
  const block = (text, items) => (items.length ? label(text) + items.map((x) => `<div class="row ${ui.picked === x.id ? "picked" : ""}" data-session="${x.id}"><button class="open wide" ${act("pick", x.id)}><span class="name"><span class="mono">${x.id}</span>　${nameOf(x)}</span><span class="meta"><span class="mono">${x.tree}</span><span class="mono">${whenOf(x)}</span></span></button></div>`).join("") : "")
  return `${searchField()}<div class="columns ${ui.picked ? "reading" : ""}"><div class="list" data-scroll="all">${block("この作業ツリー", rows.filter((x) => x.tree === HERE))}${block("ほかの作業ツリー", rows.filter((x) => x.tree !== HERE))}</div><div class="detail" style="display:${narrow() && !ui.picked ? "none" : "flex"};flex-direction:column">${detailBody(s, { close: false })}</div></div>`
}

/* 画面 */
function draw() {
  const scroll = new Map([...app.querySelectorAll("[data-scroll]")].map((e) => [e.dataset.scroll, e.scrollTop]))
  const typing = document.activeElement?.id === "word"
  const s = current(), turns = turnsOf(s), turn = turns[readingIndex()]
  const sheet = ui.big && (old() || state.wide === "sheet" || narrow())
  const portrait = Math.min(420, Math.max(260, innerHeight * 0.38))
  app.style.setProperty("--col", `${state.col}px`)
  app.style.setProperty("--card-max", `${query.get("bare") === "1" ? 398 : Math.max(128, innerHeight - 40 - 52 - portrait - 64)}px`)
  app.style.setProperty("--grown", `${Math.min(860, innerWidth - 56 - 28 - 330)}px`)
  app.style.setProperty("--grown-height", `${Math.max(320, innerHeight - 40 - 28 - portrait + 20)}px`)
  app.innerHTML = `<aside class="dock ${innerWidth >= 1760 ? "full" : ""}">${innerWidth >= 1760 ? `<p>${HERE}</p><p>atelier-2</p><p>atelier-3</p>` : "<i></i>"}</aside>
<header class="bar"><b>${HERE}</b>${old() || narrow() ? `<button class="id-tag" aria-label="セッション ${s.id}" ${act("big")}>${s.id}</button>` : ""}<span class="on">仕事</span><span class="place">雑談　キャラ　トークン　成果　レポート</span><button class="icon menu" aria-label="メニュー" ${act("drawer")}>${icon("menu")}</button></header>
<main class="stage"><div class="left">${card()}<div class="ghost"></div></div>
<div class="center"><div class="strip">${state.busy ? "作業中 — 見た目を確かめている" : "✓ できました"}</div><div class="stream">${turn ? `<p class="ask">${turn.ask}</p><article class="paper"><h2>${turn.answer}</h2><div class="bone" style="width:92%"></div><div class="bone" style="width:84%"></div><div class="bone" style="width:60%"></div></article>` : '<h2 style="margin:auto;font-size:20px">何から始める？</h2>'}</div><div class="write">依頼を書く</div></div>
<aside class="right">タスク　地図　記憶</aside>${popover()}</main>
${ui.drawer && narrow() && !ui.big ? `<aside class="drawer"><div class="head"><h2>やり取り<span class="count">${turns.length}</span></h2>${old() ? "" : findButton()}${iconButton("close", "閉じる", "drawer")}</div>${turnRows(s)}</aside>` : ""}
${sheet ? `<div class="veil" ${act("small")}><section class="sheet ${old() ? "switcher" : ""}" role="dialog" aria-label="すべてのセッション">${old() ? switcher() : browser(false)}</section></div>` : ""}`
  for (const e of app.querySelectorAll("[data-scroll]")) e.scrollTop = scroll.get(e.dataset.scroll) ?? 0
  const word = document.getElementById("word")
  if (word && (typing || ui.focusWord)) { word.focus(); word.setSelectionRange(word.value.length, word.value.length) }
  ui.focusWord = false
  if (!scroll.has("card")) {
    const list = app.querySelector(".card:not(.grown) .list"), last = [...(list?.querySelectorAll(".heading") ?? [])].at(-1)
    if (last) list.scrollTop += Math.max(0, last.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom)
  }
  const lists = app.querySelector(".card .list")
  if (parent !== window) parent.postMessage({ from: "left-card", design: state.design, seen: lists ? visibleRows(lists) : 0 }, "*")
}
function visibleRows(list) {
  const box = list.getBoundingClientRect()
  return [...list.querySelectorAll(".row, .turn")].filter((e) => { const r = e.getBoundingClientRect(); return r.top >= box.top - 1 && r.bottom <= box.bottom + 1 }).length
}

const ACTIONS = {
  none() {},
  side(value) { ui.side = value; ui.picked = undefined },
  fold() { ui.folded = !ui.folded; ui.picked = undefined; ui.menu = false },
  read(value) { ui.reading = Number(value); ui.picked = undefined; ui.menu = false; ui.drawer = false },
  allTurns() { ui.allTurns = true },
  twist(id) { const key = id === ui.currentId ? "closed" : id; if (!ui.opened.delete(key)) ui.opened.add(key) },
  pick(id) { const same = ui.picked === id && ui.pickedTurn === undefined && !ui.big; ui.picked = same ? undefined : id; ui.pickedTurn = undefined },
  peek(value) { const [id, index] = value.split(":"); ui.picked = id; ui.pickedTurn = Number(index) },
  unpick() { ui.picked = undefined; ui.pickedTurn = undefined },
  pin(id) { if (!ui.pins.delete(id)) ui.pins.add(id) },
  menu() { ui.menu = !ui.menu; ui.picked = undefined; ui.word = ""; ui.focusWord = ui.menu },
  big() { ui.big = true; ui.menu = false; ui.picked = undefined; ui.pickedTurn = undefined; ui.word = ""; ui.focusWord = true },
  small() { ui.big = false; ui.picked = undefined; ui.pickedTurn = undefined; ui.word = "" },
  drawer() { ui.drawer = !ui.drawer },
  set(value) { const [name, next] = value.split(":"); ui[name] = next; ui.picked = undefined },
  switch(id) {
    const side = state.design === "tabs" ? ui.side : "turns"
    ui = { ...fresh(), pins: ui.pins, currentId: id, side, big: false }
  },
}
app.addEventListener("click", (event) => {
  const target = event.target.closest("[data-act]")
  if (!target || target.disabled || (target.classList.contains("veil") && event.target !== target)) return
  ACTIONS[target.dataset.act](target.dataset.value)
  draw()
})
app.addEventListener("input", (event) => { if (event.target.id === "word") { ui.word = event.target.value; ui.picked = undefined; draw() } })
addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === "j") { event.preventDefault(); ui.big ? ACTIONS.small() : ACTIONS.big() }
  else if (event.key === "Escape") { if (ui.big) ACTIONS.small(); else { ui.menu = false; ui.drawer = false; ACTIONS.unpick() } }
  else return
  draw()
})
addEventListener("resize", draw)
addEventListener("message", (event) => {
  if (event.source !== parent || event.data?.to !== "left-card") return
  Object.assign(state, event.data.state)
  if (event.data.reset) ui = fresh()
  draw()
})
draw()
