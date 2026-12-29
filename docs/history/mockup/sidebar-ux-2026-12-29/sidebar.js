// 左サイドバーの見本。行の形などを URL の引数か親ページの postMessage で選び、実際に操作できる。
// プロジェクト・セッション・セリフはすべて架空。
const q = new URLSearchParams(location.search)
const S = {
  design: q.get("design") ?? "quiet", // now | quiet | job | shelf
  voice: q.get("voice") ?? "all", // ask（対応が要る行だけ） | all（作業中の行にも）
  font: q.get("font") ?? "small", // read | small
  intake: q.get("intake") ?? "row", // row | open
  vacant: q.get("vacant") ?? "fold", // fold | inline
  data: q.get("data") ?? "many", // many | one
  width: Number(q.get("w") ?? 320),
  version: q.get("ver") === "1",
  open: q.get("open") !== "0",
  bare: q.get("bare") === "1",
}
const FACE = "../sidebar-redesign-2026-12-28/asset/"
const SESSIONS = {
  one: [
    { n: 1, room: "空色の間", project: "kaze-note", tree: "kaze-note", face: "0.svg", who: "つくもの精霊", mine: "#f2b0a0", kind: "idle", job: "新しいセッション", phases: [], cur: 0, say: "", time: "" },
  ],
  many: [
    { n: 1, room: "空色の間", project: "kaze-note", tree: "kaze-note", face: "kureha.webp", who: "くれは", mine: "#e29a88", kind: "work", job: "一覧の並び順を修正", phases: ["今の順を確認", "並び順の規則を修正", "検証"], cur: 1, say: "並び順の規則を修正しているところよ。", time: "12分" },
    { n: 2, room: "若葉の間", project: "kaze-note", tree: "kaze-note-2", dirty: "未コミット 2", face: "shirasuzu.webp", who: "白鈴", mine: "#f9c3cd", kind: "work", job: "索引と並び順を並行で調整", phases: ["準備", "索引の再作成・並び順の調整", "検証"], cur: 1, say: "2つを並べて進めるね。", time: "8分", lane: { id: "T-a", title: "索引を再作成", pos: "1/4" } },
    { n: 3, room: "菜の花の間", project: "kaze-note", tree: "kaze-note-3", dirty: "↑1", face: "chou.webp", who: "蝶", mine: "#c9a7f0", kind: "ask", job: "依存パッケージの更新", phases: ["版の確認", "依存の再インストール", "検証"], cur: 1, say: "依存を入れ直したいの。許可してくれる？", permission: ["Bash", "pnpm install --frozen-lockfile"], time: "4分" },
    { n: 4, room: "夕焼けの間", project: "kaze-note", tree: "kaze-note-3", dirty: "↑1", face: "andon.webp", who: "行灯", mine: "#f0c58a", kind: "work", job: "索引の読み出しを新しい形式へ移行", phases: ["調査", "読み出しを差し替えて、古い呼び出しを新しい形式へ置換", "文書", "検証"], cur: 1, say: "索引の読み出しを差し替えたわ。次は古い呼び出しを全部置き換えるところ。数が多いから、少し待っていてね。", time: "21分" },
    { n: 5, room: "藍の間", project: "tide-table", tree: "tide-table", face: "1.svg", who: "帳", mine: "#6a7180", kind: "ask", job: "潮位の表に単位を追加", phases: ["調査", "表の修正"], cur: 1, say: "単位をどちらにするか、1つだけ決めてほしいな。", question: ["潮位の単位はどちらにしますか？", ["メートル", "センチメートル"]], time: "1分" },
    { n: 6, room: "藤の間", project: "tide-table", tree: "tide-table-2", face: "", who: "碧", mine: "#4a80d0", kind: "done", job: "満潮の時刻の計算を修正", phases: ["修正", "検証"], cur: 2, say: "終わったよ！ 満潮の時刻が、観測の値と合うようになったの。", time: "3分前" },
    { n: 7, room: "朱の間", project: "hoshi-map", tree: "hoshi-map", face: "andon.webp", who: "行灯", mine: "#f0c58a", kind: "failed", job: "星の一覧の取得を並行化", phases: ["調査", "実装", "検証"], cur: 1, say: "取得の処理を分けているわ。", reason: "API のサーバが応答しなかった", time: "7分前" },
    { n: 8, room: "灰の間", project: "hoshi-map", tree: "hoshi-map-constellation-labels", face: "0.svg", who: "つくもの精霊", mine: "#6fe3cd", kind: "done", seen: true, job: "星座の名前の表示位置を調整", phases: ["修正", "検証"], cur: 2, say: "星座の名前が重ならないように、位置をずらしたよ。", time: "2時間前" },
  ],
}
const VACANT = { one: { "kaze-note": [] }, many: { "kaze-note": ["kaze-note-4", "kaze-note-5"], "tide-table": [], "hoshi-map": [] } }
const ROOMS = ["藤色の間", "白波の間", "萌黄の間"]
let sessions, vacant, queue, selected, opened, vacantOpen, intakeOpen
function reset() {
  sessions = structuredClone(SESSIONS[S.data])
  vacant = structuredClone(VACANT[S.data])
  queue = ["潮位の表を印刷できるようにする"]
  selected = 1
  opened = new Set() // 「続き」と「問いを見る」で開いたもの
  vacantOpen = new Set()
  intakeOpen = false
}
reset()

// ---- 道具
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const icon = (d, size = 15) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
const I = {
  plus: icon('<path d="M5 12h14M12 5v14"/>'),
  folder: icon('<path d="M12 10v6M9 13h6"/><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.6 3.9A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>'),
  branch: icon('<path d="M6 3v12"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>'),
  more: icon('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'),
  panel: icon('<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>', 16),
  gear: icon('<path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/>', 16),
  inbox: icon('<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>'),
  up: icon('<path d="m18 15-6-6-6 6"/>', 13),
  right: icon('<path d="m9 18 6-6-6-6"/>', 12),
  ask: icon('<circle cx="12" cy="12" r="7" fill="currentColor" stroke="none"/>', 11),
  failed: icon('<path d="M18 6 6 18M6 6l12 12"/>', 11),
  done: icon('<path d="M20 6 9 17l-5-5"/>', 11),
  work: icon('<path d="M21 12a9 9 0 1 1-6.2-8.56"/>', 11).replace("<svg", '<svg class="spin"'),
}
const WORD = { ask: "答え待ち", failed: "失敗", done: "完了", work: "作業中", idle: "待機中" }
const COLOR = { ask: "var(--warn)", failed: "var(--ng)", done: "var(--ok)", work: "var(--accent)", idle: "var(--rule-soft)" }
const needs = (s) => s.kind === "ask" || s.kind === "failed" || (s.kind === "done" && !s.seen)
const button = (cls, act, label, html, extra = "") => `<button type="button" class="${cls}" data-act="${esc(act)}" title="${esc(label)}" aria-label="${esc(label)}"${extra}>${html}</button>`

// ---- 置き方。並べられるか、列を残すか、重ねるかは画面の幅で決まる
const viewport = () => document.documentElement.clientWidth
const narrow = () => viewport() <= 1000
const beside = () => S.bare || viewport() - S.width >= 1381

// ---- 顔。輪の区切りでフェーズの進み具合を、色で状態を示す
function ring(s) {
  const color = s.kind === "done" && s.seen ? "var(--rule)" : COLOR[s.kind]
  const n = s.phases.length
  if (S.design === "now" || n === 0 || s.kind === "done") return color
  const step = 360 / n
  const parts = s.phases.map((_, i) => {
    const c = i < s.cur ? color : i === s.cur ? `color-mix(in srgb, ${color} ${s.kind === "work" ? 55 : 100}%, var(--rule-soft))` : "var(--rule-soft)"
    const a = i * step
    return `var(--surface) ${a}deg ${a + 7}deg, ${c} ${a + 7}deg ${a + step}deg`
  })
  return `conic-gradient(${parts.join(",")})`
}
function face(s, { mark = false, number = true } = {}) {
  const body = s.face ? `<img src="${FACE}${s.face}" alt="${esc(s.who)}">` : S.design === "now" ? '<span class="initial"></span>' : `<span class="initial" role="img" aria-label="${esc(s.who)}">${esc(s.who[0])}</span>`
  const show = mark && (S.design === "now" ? s.kind === "ask" : needs(s))
  return `<span class="face" style="--ring:${ring(s)}">${body}${number ? `<span class="no">${s.n}</span>` : ""}${show ? `<span class="mark g-${s.kind}">${S.design === "now" ? "" : I[s.kind]}</span>` : ""}</span>`
}

// ---- 行の部品
const names = (s) => `<span class="place">${esc(s.tree)}</span>${s.dirty ? `<span class="dirty">${esc(s.dirty)}</span>` : ""}`
function state(s) {
  if (s.kind === "idle") return `<span class="state"><span class="g-calm">${WORD.idle}</span></span>`
  const calm = s.kind === "done" && s.seen
  const word = s.kind === "work" || calm ? "" : `<span>${WORD[s.kind]}</span>`
  return `<span class="state" title="${WORD[s.kind]}"><span class="g-${calm ? "calm" : s.kind}">${I[s.kind]}</span>${word}<span class="t">${esc(s.time)}</span></span>`
}
const rowMenu = (s) => `<span class="row-tools">${button("icon", `row-menu:${s.n}`, `${s.room}の操作`, I.more, ' aria-haspopup="menu"')}</span>`
const say = (s) => {
  if (!s.say) return ""
  const long = s.say.length > 44
  const all = opened.has(`say${s.n}`)
  return `<p class="say${long && !all ? " clip" : ""}">${esc(s.say)}</p>${long ? button("more", `say:${s.n}`, all ? "セリフをたたむ" : "セリフの続きを開く", all ? "たたむ ▴" : "続き ▾") : ""}`
}
function answer(s) {
  if (s.permission) return `<p class="what"><b>${esc(s.permission[0])}</b> <code>${esc(s.permission[1])}</code></p><div class="acts">${button("pill warn", `answer:${s.n}`, `${s.room}の実行を許可`, "許可")}${button("pill", `answer:${s.n}`, `${s.room}の実行を拒否`, "拒否")}</div>`
  if (!s.question) return ""
  if (!opened.has(`ask${s.n}`)) return S.design === "now" ? `<div class="acts">${button("link", `ask:${s.n}`, "問いを見る", "問いを見る")}</div>` : `<div class="acts">${button("pill warn", `ask:${s.n}`, `${s.room}の質問を見る`, "質問を見る")}</div>`
  return `<p class="what"><b>${esc(s.question[0])}</b></p>${s.question[1].map((x) => button("choice", `answer:${s.n}`, x, esc(x))).join("")}`
}
const reason = (s) => (s.kind === "failed" ? `<div class="reason"><span>${esc(s.reason)}</span>${button("pill", `select:${s.n}`, `${s.room}を開いて確認`, "開く")}</div>` : "")
const step = (s) => (s.phases.length && s.kind !== "done" ? `<p class="line2"><span class="pos">${s.cur + 1}/${s.phases.length}</span><span class="phase">${esc(s.phases[s.cur])}</span></p>` : "")
const press = (s) => `<button type="button" class="press" data-act="select:${s.n}" aria-label="${esc(`${s.n} ${s.room} ${s.tree} ${WORD[s.kind]}${s.reason && s.kind === "failed" ? ` ${s.reason}` : ""}`)}"></button>`
const lane = (s) => (s.lane ? `<div class="lane"><span class="phase"><b>${esc(s.lane.id)}</b> ${esc(s.lane.title)}</span><span class="no">${esc(s.lane.pos)}</span></div>` : "")

function bubble(s) {
  if (s.n === selected) return "" // 選んだセッションのセリフと質問は会話の画面にある
  if (S.design === "shelf") return S.voice === "all" && s.kind === "work" && s.say ? `<div class="bubble">${say(s)}</div>` : ""
  if (s.kind === "failed") return reason(s)
  if (s.kind === "ask") return `<div class="bubble">${say(s)}${answer(s)}</div>`
  if ((needs(s) || (S.voice === "all" && s.kind === "work")) && s.say) return `<div class="bubble">${say(s)}</div>`
  return ""
}
function row(s) {
  if (S.design === "now") return nowRow(s)
  const calm = !needs(s) && s.n !== selected
  const first = S.design === "job"
    ? `<div class="line1"><span class="names"><span class="job">${esc(s.job)}</span></span>${state(s)}${rowMenu(s)}</div><p class="line2"><span class="names"><span>${esc(s.room)}</span>${names(s)}</span></p>`
    : `<div class="line1"><span class="names"><span class="room">${esc(s.room)}</span>${names(s)}</span>${state(s)}${rowMenu(s)}</div>`
  return `<div class="row${calm ? " calm" : ""}" data-ask="${s.kind === "ask" && s.n !== selected}" aria-current="${s.n === selected}" style="--mine:${s.mine}">${press(s)}${face(s)}<div class="text">${first}${step(s)}${bubble(s)}</div></div>${lane(s)}`
}
function nowRow(s) {
  const done = s.kind === "done", n = s.phases.length
  const bar = s.phases.map((_, i) => `<i style="background:${i < s.cur ? (done ? "var(--ok)" : "var(--accent)") : i === s.cur ? (s.kind === "ask" ? "var(--warn)" : "color-mix(in srgb,var(--accent) 55%,var(--rule-soft))") : ""}"></i>`).join("")
  const text = { ask: "返事を待っています", done: "できました", failed: "失敗しました" }[s.kind] ?? s.phases[s.cur]
  const words = s.kind === "idle" ? "" : `<span class="state"><span class="g-${s.kind}">${s.kind === "work" ? "…" : I[s.kind]}</span><span>${WORD[s.kind]}</span></span>`
  const body = s.n === selected ? "" : `<div class="bubble">${say(s)}${answer(s)}${s.kind === "failed" ? `<p class="what">${esc(s.reason)}</p>` : ""}</div>`
  return `<div class="row" data-ask="${s.kind === "ask"}" aria-current="${s.n === selected}" style="--mine:${s.mine}">${press(s)}${face(s, { number: false })}<div class="text"><div class="line1"><span class="names"><span><span class="badge">${s.n}</span> <span class="room">${esc(s.room)}</span></span>${names(s)}</span>${words}${rowMenu(s)}</div>${body}${n ? `<div class="steps"><span class="bar">${bar}</span><span>${done ? "✓" : s.kind === "failed" ? "✕" : `${s.cur + 1}/${n}`}</span><span class="phase${text.length > 16 ? " long" : ""}">${esc(text)}</span><span class="t">${done || s.kind === "failed" ? "所要" : "経過"} ${esc(s.time.replace("前", ""))}</span></div>` : ""}</div></div>${lane(s)}`
}

// ---- プロジェクトごとのまとまり
function group(name) {
  const mine = sessions.filter((s) => s.project === name)
  const empty = vacant[name] ?? []
  const now = S.design === "now"
  const hide = now ? "icon" : "icon on-hover"
  const tools = [
    button("icon", `add:${name}`, `${name}にセッションを追加`, I.plus, ' aria-haspopup="menu"'),
    button(hide, `tree:${name}`, `${name}に作業ツリーを追加`, I.branch),
    button(hide, `group-menu:${name}`, `${name}の操作`, I.more, ' aria-haspopup="menu"'),
  ]
  if (!now) tools.unshift(tools.splice(1, 1)[0], tools.splice(1, 1)[0]) // 常に出す「＋」を右端に置く
  const start = (t) => button("pill", `start:${name}/${t}`, `${t}でセッションを始める`, "始める")
  const line = (t) => (now ? `<li class="vacant"><span>${esc(t)} <small>セッションなし・${esc(t)}</small></span>${start(t)}</li>` : `<li class="vacant"><span>${esc(t)}</span>${start(t)}</li>`)
  const rows = mine.map((s) => [s.tree, `<li>${row(s)}</li>`])
  let tail = ""
  if (empty.length && (now || S.vacant === "inline")) {
    // 作業ツリーの順のまま、名前の順の位置に入れる
    rows.push(...empty.map((t) => [t, line(t)]))
  } else if (empty.length) {
    const open = vacantOpen.has(name)
    tail = `<li>${button("vacant-head", `vacant:${name}`, `${name}のセッションの無い作業ツリー ${empty.length}件`, `${I.right}空き ${empty.length}`, ` aria-expanded="${open}"`)}</li>${open ? empty.map(line).join("") : ""}`
  }
  return `<section class="group" aria-label="${esc(name)}"><h2 class="group-head"><span class="group-name">${esc(name)}</span><span class="group-count">${now ? "セッション " : ""}${mine.length}</span><span class="group-tools">${tools.join("")}</span></h2><ul class="rows">${rows.map((r) => r[1]).join("")}${tail}</ul></section>`
}

// ---- 頭・対応の欄・下端
function head() {
  const count = (kind) => sessions.filter((s) => s.kind === kind && needs(s)).length
  const now = S.design === "now"
  const jump = now
    ? count("ask") ? button("pill warn", "jump:ask", "次の答え待ちへ移る", `<span class="g-ask">${I.ask}</span>答え待ち ${count("ask")}`) : ""
    : S.design === "shelf" ? "" : ["ask", "failed", "done"].filter(count).map((k) => button("pill count", `jump:${k}`, `${WORD[k]} ${count(k)}件。次へ移る`, `<span class="g-${k}">${I[k]}</span>${count(k)}`)).join("")
  const project = now ? button("pill", "project", "プロジェクトを開く", "＋ プロジェクト") : button("icon", "project", "プロジェクトを開く", I.folder)
  return `<header class="head"><span class="logo">t</span><span class="brand">tsukumo</span><span class="head-end">${jump}${project}${button("icon", "fold", "サイドバーを畳む", I.panel)}</span></header>`
}
function shelf() {
  const order = { ask: 0, failed: 1, done: 2 }
  const list = sessions.filter((s) => needs(s) && s.n !== selected).toSorted((a, b) => order[a.kind] - order[b.kind])
  const card = (s) => `<li class="shelf-card" data-kind="${s.kind}" style="--mine:${s.mine}">${press(s)}${face(s)}<div class="text"><div class="line1"><span class="names"><span class="room">${esc(s.room)}</span></span>${state(s)}</div>${s.kind === "failed" ? reason(s) : `<div class="bubble">${say(s)}${s.kind === "ask" ? answer(s) : ""}</div>`}</div></li>`
  return `<section class="shelf" aria-label="対応が要るセッション"><h2>対応が要る<span>${list.length}</span></h2>${list.length ? `<ul>${list.map(card).join("")}</ul>` : '<p class="shelf-empty">いまは無い</p>'}</section>`
}
function foot() {
  const always = S.design === "now" || S.intake === "open"
  const open = always || intakeOpen
  const title = `${I.inbox}<span>受付</span><span class="n">${queue.length ? `処理中 ${queue.length}` : ""}</span>`
  const bar = always ? `<div class="intake-row">${title}</div>` : `<button type="button" class="intake-row" data-act="intake" aria-expanded="${open}">${title}<span class="arrow">${I.up}</span></button>`
  const body = open ? `<div class="intake-body"><textarea aria-label="あとで着手する依頼" placeholder="あとで着手する依頼"></textarea><div class="intake-foot"><span>kaze-note へ</span>${button("pill", "send", "受付へ送る", "受付へ")}</div>${queue.length ? `<ul class="queue">${queue.map((x) => `<li>処理中: ${esc(x)}</li>`).join("")}</ul>` : ""}</div>` : ""
  const version = S.version ? `<div class="version"><span class="dot"></span>新しい版がある${button("pill", "restart", "tsukumo を起動し直す", "起動し直す")}</div>` : ""
  return `<footer class="foot">${bar}${body}${version}<div class="set">${button("set-button", "settings", "設定", `${I.gear}<span>設定</span>`)}${S.design === "now" ? `<span class="claude">claude ${sessions.length} 件</span>` : ""}${button("icon", "server-menu", `サーバの操作（claude ${sessions.length}件が動作中）`, I.more, ' aria-haspopup="menu"')}</div></footer>`
}
const projects = () => Object.keys(vacant)
function column() {
  const one = (s) => `<button type="button" class="column-face" data-act="select:${s.n}" aria-current="${s.n === selected}" title="${esc(S.design === "now" ? s.room : `${s.n} ${s.room}・${WORD[s.kind]}\n${s.project} / ${s.tree}\n${s.job}`)}" aria-label="${esc(`${s.n} ${s.room} ${WORD[s.kind]}`)}">${face(s, { mark: true })}</button>`
  return `<nav class="column" aria-label="セッション"><div class="top">${button("icon", "unfold", "サイドバーを開く", I.panel)}</div><div class="column-list">${projects().map((p) => `<div class="column-group" role="group" aria-label="${esc(p)}">${sessions.filter((s) => s.project === p).map(one).join("")}</div>`).join("")}</div><div class="column-foot">${button("icon", "add:", "セッションを追加", I.plus, ' aria-haspopup="menu"')}${button("icon", "settings", "設定", I.gear + (S.version ? '<span class="dot"></span>' : ""))}</div></nav>`
}
function talk() {
  const s = sessions.find((x) => x.n === selected)
  const bones = [92, 84, 88, 40].map((w) => `<div class="bone" style="width:${w}%"></div>`).join("")
  const nav = `<div class="nav">${narrow() ? button("icon", "unfold", "サイドバーを開く", I.panel) : ""}<b>${esc(s?.room ?? "")}</b></div>`
  return `<main class="main">${nav}<div class="talk"><h2>${esc(s?.job ?? "")}</h2>${bones}<div class="bone box"></div>${bones}</div><div class="write">依頼を入力</div></main>`
}

// ---- 描画
const app = document.getElementById("app")
function render(focus) {
  const root = document.documentElement
  root.dataset.font = S.design === "now" ? "small" : S.font
  app.className = S.design === "now" ? "now" : ""
  const top = app.querySelector(".list")?.scrollTop ?? 0
  const over = S.open && !beside()
  const width = narrow() ? Math.min(320, viewport() - 48) : S.width
  const side = S.open ? `<aside class="side${over ? " over" : ""}" style="width:${S.bare ? "100%" : `${width}px`}" aria-label="セッション">${head()}${S.design === "shelf" ? shelf() : ""}<div class="list">${projects().map(group).join("")}</div>${foot()}</aside>` : ""
  app.innerHTML = `${over ? `${narrow() ? "" : column()}<button type="button" class="cover" data-act="fold" tabindex="-1" aria-label="閉じる"></button>` : ""}${side}${!S.open && !narrow() ? column() : ""}${S.bare ? "" : talk()}`
  const list = app.querySelector(".list")
  if (list) list.scrollTop = top
  if (focus) app.querySelector(`[data-act="${CSS.escape(focus)}"]`)?.focus()
  report()
}
function report() {
  if (parent === window) return
  const list = app.querySelector(".list")
  const box = list?.getBoundingClientRect()
  const rows = [...app.querySelectorAll(".row")].map((r) => r.getBoundingClientRect())
  const seen = box ? rows.filter((r) => r.top >= box.top - 1 && r.bottom <= box.bottom + 1).length : 0
  parent.postMessage({ from: "sidebar-ux", open: S.open, seen, total: rows.length, beside: beside(), narrow: narrow() }, "*")
}

// ---- 操作
function closeMenu() { document.querySelector(".menu")?.remove(); document.querySelector('[aria-haspopup][aria-expanded="true"]')?.removeAttribute("aria-expanded") }
function menu(from, items) {
  closeMenu()
  from.setAttribute("aria-expanded", "true")
  const m = document.createElement("div")
  m.className = "menu"; m.setAttribute("role", "menu")
  for (const it of items) {
    const b = document.createElement("button")
    b.type = "button"; b.setAttribute("role", "menuitem"); b.disabled = !!it.off
    b.innerHTML = `${esc(it.label)}${it.note ? `<small>${esc(it.note)}</small>` : ""}`
    b.onclick = () => { closeMenu(); it.run?.() }
    m.append(b)
  }
  document.body.append(m)
  const r = from.getBoundingClientRect()
  m.style.left = `${Math.max(6, Math.min(r.left, viewport() - m.offsetWidth - 6))}px`
  m.style.top = `${r.bottom + m.offsetHeight + 6 > innerHeight ? r.top - m.offsetHeight - 4 : r.bottom + 4}px`
  m.querySelector("button:not(:disabled)")?.focus()
}
function start(project, tree) {
  vacant[project] = vacant[project].filter((t) => t !== tree)
  const n = Math.max(0, ...sessions.map((s) => s.n)) + 1
  sessions.push({ n, room: ROOMS[n % 3], project, tree, face: "0.svg", who: "つくもの精霊", mine: "#f2b0a0", kind: "idle", job: "新しいセッション", phases: [], cur: 0, say: "", time: "" })
  select(n)
}
function select(n) {
  selected = n
  const s = sessions.find((x) => x.n === n)
  if (s?.kind === "done") s.seen = true
  if (!beside()) S.open = false
  render(`select:${n}`)
}
const startItems = (p) => [p, ...new Set([...sessions.filter((s) => s.project === p && s.tree !== p).map((s) => s.tree), ...(vacant[p] ?? [])])].map((t) => ({ label: t === p ? `${p}（本体）` : t, note: `セッション ${sessions.filter((s) => s.tree === t).length}`, run: () => start(p, t) }))
const ACT = {
  select: (a) => select(Number(a)),
  jump(kind) {
    const list = sessions.filter((s) => s.kind === kind && needs(s))
    const next = list.find((s) => s.n > selected) ?? list[0]
    if (next) select(next.n)
  },
  answer(a) {
    const s = sessions.find((x) => x.n === Number(a))
    Object.assign(s, { kind: "work", say: "ありがとう。続きを進めるね。", permission: null, question: null, time: "いま" })
    render(`select:${a}`)
  },
  ask: (a) => { opened.add(`ask${a}`); render(`answer:${a}`) },
  say: (a) => { const k = `say${a}`; opened.has(k) ? opened.delete(k) : opened.add(k); render(`say:${a}`) },
  vacant: (a) => { vacantOpen.has(a) ? vacantOpen.delete(a) : vacantOpen.add(a); render(`vacant:${a}`) },
  start: (a) => start(...a.split("/")),
  add: (a, from) => menu(from, a ? startItems(a) : projects().flatMap(startItems)),
  tree: (a) => { let n = 6; while (vacant[a].includes(`${a}-${n}`)) n += 1; vacant[a].push(`${a}-${n}`); vacantOpen.add(a); render(`start:${a}/${a}-${n}`) },
  "group-menu": (a, from) => menu(from, [{ label: "一覧から外す", off: true, note: `セッションが ${sessions.filter((s) => s.project === a).length} 件ある` }]),
  "row-menu": (a, from) => menu(from, [{ label: "セッションを閉じる…", run: () => { sessions = sessions.filter((s) => s.n !== Number(a)); if (selected === Number(a)) selected = sessions[0]?.n; render() } }]),
  "server-menu": (_, from) => menu(from, [{ label: "起動し直す…" }, { label: "tsukumo を終了…" }]),
  project: (_, from) => menu(from, [{ label: "star-chart", note: "最近開いたプロジェクト", run: () => { vacant["star-chart"] = ["star-chart"]; vacantOpen.add("star-chart"); render("start:star-chart/star-chart") } }]),
  intake: () => { intakeOpen = !intakeOpen; render("intake"); if (intakeOpen) app.querySelector("textarea").focus() },
  send: () => { const t = app.querySelector("textarea"); if (t.value.trim()) queue.push(t.value.trim()); render("send") },
  fold: () => { S.open = false; render("unfold") },
  unfold: () => { S.open = true; render("fold") },
  settings() {},
  restart: () => { S.version = false; render("settings") },
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]")
  if (!e.target.closest(".menu")) closeMenu()
  if (!b) return
  const at = b.dataset.act.indexOf(":")
  ACT[at < 0 ? b.dataset.act : b.dataset.act.slice(0, at)](at < 0 ? "" : b.dataset.act.slice(at + 1), b)
})
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return
  const from = document.querySelector('[aria-haspopup][aria-expanded="true"]')
  if (from) { closeMenu(); from.focus() } else if (S.open && !beside()) ACT.fold()
})
addEventListener("resize", () => render())
addEventListener("message", (e) => {
  if (e.data?.to !== "sidebar-ux") return
  Object.assign(S, e.data.state)
  if (e.data.reset) reset()
  render()
})
render()
