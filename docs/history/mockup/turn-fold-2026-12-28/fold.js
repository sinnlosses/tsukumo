// 畳んだやり取りと開閉の見本の動き。写し取った画面（page-*.html）の中で動く。題材・数値はすべて架空。
// 選べるもの: form=a|b|c（畳んだ形）　open=stay|top（開いたときの位置）　close=bar|end（閉じ方）
//             jump=fold|open（やり取り欄から移ったとき）　when=later|now（古くなったものを畳む時機）
const DEFAULTS = { form: "b", open: "stay", close: "bar", jump: "open", when: "later" }
const root = document.documentElement
const query = new URLSearchParams(location.search)
const opt = Object.fromEntries(Object.entries(DEFAULTS).map(([key, value]) => [key, query.get(key) ?? value]))
const FULL = 3 // 全文で残す件数（最新と直前の2件）
const $ = (selector, from = document) => from.querySelector(selector)
const $$ = (selector, from = document) => [...from.querySelectorAll(selector)]
const scroller = $('main[data-region="main"]')
const head = $('main [class*="_turn-card-head_"]')
const calm = matchMedia("(prefers-reduced-motion: reduce)")
const CHEVRON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5"/></svg>'

// ---- 題材 ----
const shot = $$("[data-past-turn]")
const latestShot = $("[data-current-turn]")
const LONG_REQUEST =
  "感想を書く画面を見直したい。いまは1つの欄に全部を書いているが、印象に残った文・自分の考え・次に読みたい本の3つに分けたい。分けたあとも、前に書いた感想はそのまま読めるようにしてほしい。欄は使わなければ空のままでよく、必須にはしない。スマートフォンでは縦に並べて、いま書いている欄だけを広くしてほしい。並び順は設定で変えられなくてよい"
const SUBJECTS = [
  { shot: 0, request: "本の検索が遅い。原因を調査して", lead: "検索の待ち時間の8割は、感想の全文を毎回読んでいることが原因だった。", took: "4分", figures: 2 },
  { shot: 1, request: "索引を追加して速くして", lead: "400冊でも、検索の結果が0.2秒で表示される。", took: "7分", figures: 2 },
  { shot: 2, request: "一覧の並び順を選べるようにして", lead: "一覧の並び順を、題名・著者・読んだ日から選べる。", took: "9分", figures: 1 },
  { shot: 1, repeat: 3, request: "図書館の貸出期限も一緒に管理したい。どこまで変えればよいか調査して", lead: "貸出期限の追加は、画面3つと保存の形1つの変更で実現できる。", took: "12分", figures: 6 },
  { request: "期限の一覧を作って", lead: "期限の近い本が、開いた直後の画面の上に並ぶ。", took: "11分" },
  { request: "通知は要らないから、色だけ変えて", lead: "期限まで3日を切った本の日付が、橙色になる。", took: "3分" },
  { request: "表紙の画像が粗い", lead: "表紙の画像が、元の大きさのまま表示される。", took: "5分" },
  { request: "読み終えた日を後から直せる？", lead: "本の詳細にある日付を押すと、読み終えた日を変更できる。", took: "20秒" },
  { request: "CSV で書き出したい", lead: "一覧の本と感想を、CSV ファイルに書き出せる。", took: "8分" },
  { request: "書き出した CSV の文字コードは？", lead: "UTF-8 で、先頭に BOM が付いている。", took: "8秒", body: ["表計算ソフトでも、文字化けせずにそのまま開ける。"] },
  { request: LONG_REQUEST, lead: "感想を3つの欄に分けて書けるようになり、前に書いた感想は「自分の考え」の欄でそのまま読める。", took: "18分" },
  { request: "バックアップを毎晩とるようにして", result: "failed", sign: "失敗", lead: "利用上限に達して止まった。", took: "2分", body: ["利用上限に達して止まった。21:30 に上限が戻る。", "変更したファイルは無い。"] },
  { request: "やっぱり毎晩ではなく、終了時にとって", result: "interrupted", sign: "中断", lead: "保存先の選び方を決めたところまで進んだ。", took: "1分", body: ["利用者が中断した。", "保存先の選び方を決めたところまで進んだ。変更したファイルは無い。"] },
  { request: "バックアップを何日ぶん残すか決めたい", result: "answered", sign: "回答", lead: "30日ぶん残す", took: "40秒", body: ["問い: バックアップを何日ぶん残すか", "回答: 30日ぶん残す"] },
  { request: "古いバックアップを自動で消して", lead: "30日を過ぎたバックアップが、終了時に消える。", took: "6分", asides: 2, body: ["補足 2件: 「消す前に件数を出して」「最後の1つは残して」"] },
  { request: "", lead: "添えた画像の2か所とも、余白のずれが無くなった。", took: "9分", body: ["画像 1枚だけを添えた依頼。"] },
  { request: "設定画面の文字を大きくして", lead: "設定画面の本文の字が、13px から 15px になった。", took: "2分" },
  { shot: 3, request: "スマートフォンで一覧の題名が切れる", took: "6分", figures: 1 },
  { shot: 4, request: "感想の下書きを自動で保存して", took: "10分", figures: 2 },
]
const NO_REQUEST = "（添付だけの依頼）"
const clockOf = (index) => {
  const minutes = 18 * 60 + 12 + index * 11
  return `${String(Math.floor(minutes / 60))}:${String(minutes % 60).padStart(2, "0")}`
}

function textInto(element, text) {
  element.textContent = text
}
function escapeText(text) {
  const box = document.createElement("i")
  box.textContent = text
  return box.innerHTML
}
/** 全文の器。写しのやり取りを複製し、無い題材だけ中身を簡単な代用に差し替える。 */
function articleOf(subject, index) {
  const article = shot[subject.shot ?? 0].cloneNode(true)
  const requestLines = $('[class*="_request-lines_"] span', article)
  textInto(requestLines, subject.request)
  if (subject.request === "") $('[data-stream-group="user"]', article).remove()
  $$("time", article).forEach((time) => textInto(time, clockOf(index)))
  const paper = $('[data-report-step="final"]', article)
  if (subject.shot === undefined) {
    const plain = document.createElement("div")
    plain.className = `tf-plain${subject.result === "failed" ? " is-failed" : ""}`
    const body = subject.body ?? ["変更した画面を、広い幅と狭い幅で開いて確認した。", "単体テスト 24件が成功した。"]
    plain.innerHTML = `${subject.sign ? "" : `<p><b>${escapeText(subject.lead)}</b></p>`}${body.map((line) => `<p>${escapeText(line)}</p>`).join("")}`
    paper.replaceWith(plain)
  } else if (subject.repeat !== undefined) {
    textInto($('[class*="_report-conclusion-first_"]', paper), subject.lead)
    const sections = $$('[data-report-region="section"]', paper)
    for (let round = 1; round < subject.repeat; round += 1) for (const section of sections) section.parentElement.append(section.cloneNode(true))
  }
  return article
}

let turns = [] // 古い順。{ el, row, subject, shape: "fold"|"full", hand: 手で開いたか }
let working = false
let pinned // やり取り欄やキーで選んだ番号。次に自分でスクロールするまで保つ

function rowOf(turn, index) {
  const { subject } = turn
  const row = document.createElement("div")
  row.className = "tf-row"
  row.dataset.result = subject.result ?? "done"
  const lead = subject.lead ?? $('[class*="_report-conclusion-first_"]', turn.el)?.textContent ?? ""
  const parts = [clockOf(index), `所要 ${subject.took}`]
  if (subject.figures) parts.push(`図・表 ${subject.figures}件`)
  if (subject.asides) parts.push(`補足 ${subject.asides}件`)
  row.innerHTML = `<button type="button" class="tf-mark">${CHEVRON}</button><p class="tf-req">${escapeText(subject.request || NO_REQUEST)}</p><p class="tf-con">${subject.sign ? `<span class="tf-sign">${subject.sign}</span>` : ""}${escapeText(lead)}</p><p class="tf-meta">${parts.map((part) => `<span>${part}</span>`).join("")}</p>`
  row.addEventListener("click", () => {
    if (getSelection()?.toString()) return // 字を選んだだけのときは開閉しない
    turn.shape === "fold" ? openTurn(turn) : closeTurn(turn, "bar")
  })
  return row
}
function endOf(turn) {
  const end = document.createElement("div")
  end.className = "tf-end"
  end.innerHTML = '<button type="button">結論だけに戻す</button>'
  $("button", end).addEventListener("click", () => closeTurn(turn, "end"))
  return end
}

/** 1件の姿を DOM へ写す。行・全文の器は使い回すので、フォーカスは行のボタンに残る。 */
function paint(turn, index) {
  const { el } = turn
  el.dataset.shape = turn.shape
  el.toggleAttribute("data-hand", turn.hand)
  const needsRow = turn.shape === "fold" || turn.hand
  if (needsRow && turn.row === undefined) turn.row = rowOf(turn, index)
  if (!needsRow) {
    turn.row?.remove()
    turn.end?.remove()
    turn.row = undefined
    turn.end = undefined
    return
  }
  // 案A は依頼の吹き出しのあと、案B・C は器の先頭に置く
  const user = $('[data-stream-group="user"]', el)
  const [parent, before] = opt.form === "a" && user !== null ? [user.parentElement, user.nextElementSibling] : [el, el.firstElementChild]
  if (before !== turn.row && !(turn.row.parentElement === parent && turn.row.nextElementSibling === before)) parent.insertBefore(turn.row, before)
  const button = $(".tf-mark", turn.row)
  button.setAttribute("aria-expanded", String(turn.hand))
  button.setAttribute("aria-label", `全文: ${turn.subject.request || NO_REQUEST}`)
  // 案A は依頼の吹き出しが常に残る。案B・C は、行に収まらない依頼だけ全文を下に出す
  const request = $(".tf-req", turn.row)
  el.toggleAttribute("data-long-request", turn.hand && (opt.form === "a" || request.scrollWidth > request.clientWidth))
  if (turn.hand && turn.end === undefined) el.append((turn.end = endOf(turn)))
  if (!turn.hand) {
    turn.end?.remove()
    turn.end = undefined
    turn.row.classList.remove("tf-stuck")
  }
}

// ---- 位置 ----
const lineOf = () => scroller.getBoundingClientRect().top + headRoom() // 読む面の上端の線
const headRoom = () => (head && getComputedStyle(head).display !== "none" ? head.offsetHeight + 10 : 8)
const topOf = (element) => element.getBoundingClientRect().top
/** 高さが変わる処理の前後で、`anchor` の上端の位置を保つ。 */
function keep(anchor, change) {
  const before = topOf(anchor)
  change()
  scroller.scrollTop += topOf(anchor) - before
}
function alignTop(element, smooth) {
  scroller.scrollTo({ top: scroller.scrollTop + topOf(element) - lineOf(), behavior: smooth && !calm.matches ? "smooth" : "instant" })
}
const goTail = () => scroller.scrollTo({ top: scroller.scrollHeight, behavior: "instant" })
const atTail = () => scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4
const latest = () => turns.at(-1)
/** いま読んでいるやり取り: 上端の線を越えた最後のもの。 */
function readingIndex() {
  if (working && atTail()) return turns.length - 1
  const line = lineOf() + 12
  return Math.max(0, turns.findLastIndex((turn) => topOf(turn.el) <= line))
}

// ---- 開く・閉じる ----
function flash(turn) {
  turn.el.classList.add("tf-fresh")
  setTimeout(() => turn.el.classList.remove("tf-fresh"), 200)
}
function openTurn(turn, place = opt.open) {
  const index = turns.indexOf(turn)
  keep(turn.row, () => {
    turn.shape = "full"
    turn.hand = true
    paint(turn, index)
  })
  flash(turn)
  if (place === "top") alignTop(turn.el, true)
  read()
}
function closeTurn(turn, from) {
  const index = turns.indexOf(turn)
  // 行から閉じたら行を、末尾のボタンから閉じたら次のやり取りを動かさない
  keep(from === "end" ? turns[index + 1].el : turn.row, () => {
    turn.shape = "fold"
    turn.hand = false
    paint(turn, index)
  })
  flash(turn)
  $(".tf-mark", turn.row).focus({ preventScroll: true })
  read()
}

// ---- 古くなったものを畳む ----
const busy = (turn) => {
  const box = scroller.getBoundingClientRect()
  const rect = turn.el.getBoundingClientRect()
  const selection = getSelection()
  return (rect.bottom > lineOf() && rect.top < box.bottom) || turn.el.contains(document.activeElement) || (selection !== null && !selection.isCollapsed && turn.el.contains(selection.anchorNode))
}
function foldOld() {
  turns.slice(0, -FULL).forEach((turn, index) => {
    if (turn.shape === "fold" || turn.hand || (opt.when === "later" && busy(turn))) return
    const reading = turns[readingIndex()]
    keep(reading === turn ? turns[index + 1].el : reading.el, () => {
      turn.shape = "fold"
      paint(turn, index)
    })
  })
  read()
}
let idle
scroller.addEventListener("scroll", () => {
  read()
  clearTimeout(idle)
  idle = setTimeout(foldOld, 150)
}, { passive: true })
for (const type of ["wheel", "touchmove"]) scroller.addEventListener(type, () => (pinned = undefined), { passive: true })

// ---- 送信と完了 ----
const stripHead = $('[class*="_work-strip-head_"]')
const stripMark = $('[class*="_work-strip-mark-box_"]')
const stripTime = $('[class*="_work-strip-elapsed_"]')
const DONE_MARK = stripMark?.innerHTML
function strip(isWorking) {
  if (stripHead) textInto(stripHead, isWorking ? "今の処理を調査する" : "できました")
  if (stripTime) textInto(stripTime, isWorking ? "経過 3秒" : "所要 14秒")
  if (stripMark) stripMark.innerHTML = isWorking ? '<span style="color:var(--accent)">●</span>' : DONE_MARK
}
let sent = 0
const REQUESTS = ["再試行の回数を設定で選べるようにして", "失敗の件数を月ごとに見たい", "書き出しにも失敗の件数を入れて"]
/** 次の依頼を足す。`follow` は利用者が自分で送ったとき（末尾へ移る）で、自動で始まった続きでは読んでいる位置を動かさない。 */
function send(follow) {
  if (working) finish(false)
  const before = latest()
  before.el.removeAttribute("data-latest")
  const subject = { shot: 4, request: REQUESTS[sent % REQUESTS.length], took: "1分" }
  sent += 1
  const el = articleOf(subject, turns.length)
  const others = $$('[data-stream-group="other"]', el)
  others.forEach((group) => (group.hidden = true))
  const line = document.createElement("p")
  line.className = "tf-working"
  textInto(line, "作業中 … 今の処理を調査している")
  el.append(line)
  const turn = { el, subject, shape: "full", hand: false, line, others }
  el.classList.add("tf-turn")
  el.setAttribute("data-latest", "")
  el.dataset.state = "work"
  before.el.after(el)
  turns.push(turn)
  paint(turn, turns.length - 1)
  working = true
  pinned = undefined
  strip(true)
  outline()
  if (follow) goTail()
  foldOld()
  if (follow) goTail()
  read()
}
function finish(align = true) {
  if (!working) return
  const stay = !atTail()
  const turn = latest()
  turn.line.remove()
  turn.others.forEach((group) => (group.hidden = false))
  turn.el.dataset.state = "done"
  working = false
  strip(false)
  if (align && !stay) alignTop(turn.el, true)
  outline()
  read()
}

// ---- やり取り欄 ----
const groupTemplate = $('[class*="_outline-turn-group_"]:last-of-type')?.cloneNode(true)
const outlineBox = $('[class*="_outline-turn-group_"]')?.parentElement
const headingTemplate = $('[data-level="section"]')?.cloneNode(true)
let groups = []
let activeClass
function outline() {
  if (!outlineBox || !groupTemplate) return
  $$('[class*="_outline-turn-group_"]').forEach((group) => group.remove())
  activeClass ??= [...groupTemplate.classList].find((name) => name.startsWith("_is-active"))
  groups = turns.map((turn, index) => {
    const group = groupTemplate.cloneNode(true)
    if (activeClass) group.classList.remove(activeClass)
    $$("[data-level]", group).forEach((row) => row.remove())
    const row = $("[data-outline-turn]", group)
    const text = $('[class*="_outline-row-text_"], [class*="_outline-turn-text_"], [class*="_outline-turn-title_"]', row)
    const title = turn.subject.request || NO_REQUEST
    if (text) textInto(text, title)
    row.title = title
    row.onclick = () => jumpTo(index)
    outlineBox.append(group)
    return group
  })
  const count = $('[class*="_outline-count_"]')
  if (count) textInto(count, String(turns.length))
  marked = -1
}
let marked = -1
function mark(index) {
  if (groups.length === 0 || marked === index) return
  marked = index
  groups.forEach((group, i) => {
    const on = i === index
    if (activeClass) group.classList.toggle(activeClass, on)
    const row = $("[data-outline-turn]", group)
    on ? row.setAttribute("aria-current", "true") : row.removeAttribute("aria-current")
    const sign = { failed: "!", interrupted: "–" }[turns[i].subject.result] ?? "✓"
    const markBox = $('[class*="_outline-turn-mark_"]', row)
    if (markBox) textInto(markBox, on ? "●" : i === turns.length - 1 && working ? "…" : sign)
    $$("[data-level]", group).forEach((heading) => heading.remove())
    if (!on || !headingTemplate || turns[i].shape === "fold" || (working && i === turns.length - 1)) return
    for (const h of $$('[data-report-step="final"] [data-report-region="section"] h3', turns[i].el).slice(0, 6)) {
      const line = headingTemplate.cloneNode(true)
      line.removeAttribute("aria-current")
      line.title = h.textContent
      textInto($('[class*="_outline-row-text_"]', line), h.textContent)
      line.onclick = () => alignTop(h, true)
      group.append(line)
    }
  })
  const box = outlineBox.closest('[style*="overflow"]') ?? outlineBox
  const group = groups[index]
  if (group.offsetTop < box.scrollTop || group.offsetTop + group.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = group.offsetTop - box.clientHeight / 2
}
function jumpTo(index, how = opt.jump) {
  const turn = turns[index]
  if (turn === undefined) return
  if (how === "open" && turn.shape === "fold") openTurn(turn, "stay")
  alignTop(turn.el, false)
  pinned = index
  if (turn.shape === "fold") {
    turn.row.classList.add("tf-landed")
    setTimeout(() => turn.row?.classList.remove("tf-landed"), 900)
  }
  read()
}

// ---- 位置に従う表示 ----
const tail = document.createElement("button")
tail.type = "button"
tail.className = "tf-tail"
textInto(tail, "最新へ ↓")
tail.onclick = () => {
  pinned = undefined
  working ? goTail() : alignTop(latest().el, true)
}
document.body.append(tail)
function read() {
  mark(pinned ?? readingIndex())
  const line = lineOf()
  root.style.setProperty("--tf-line", `${innerWidth <= 760 ? -14 : headRoom() - 4}px`)
  for (const turn of turns) if (turn.hand) turn.row.classList.toggle("tf-stuck", topOf(turn.row) - topOf(turn.el) > 60 && topOf(turn.row) <= line + 2)
  tail.hidden = working ? atTail() : topOf(latest().el) <= line + 40
  const box = scroller.getBoundingClientRect()
  tail.style.left = `${box.left + box.width / 2}px`
  tail.style.bottom = `${innerWidth <= 760 ? 250 : innerHeight - box.bottom + 12}px`
}
function stat() {
  const folded = turns.filter((turn) => turn.shape === "fold")
  const first = folded[0]?.el
  const last = folded.at(-1)?.el
  const height = first && last ? last.getBoundingClientRect().bottom - topOf(first) : 0
  parent.postMessage({ type: "stat", id: query.get("id"), count: folded.length, height: Math.round(height), screens: (height / scroller.clientHeight).toFixed(1) }, "*")
}

// ---- 組み立て ----
function setOption(key, value) {
  opt[key] = value
  root.dataset.form = opt.form
  root.dataset.close = opt.close
}
function build() {
  for (const turn of turns) turn.el.remove()
  $$("[data-past-turn], [data-current-turn]").forEach((element) => element.remove())
  working = false
  pinned = undefined
  sent = 0
  const holder = head?.parentElement ?? $("[data-main-view-content]")
  turns = [...SUBJECTS.map((subject, index) => ({ el: articleOf(subject, index), subject })), { el: latestShot.cloneNode(true), subject: { request: "保存に失敗したことが画面で分かるようにして", took: "14秒" } }].map((turn) => ({ ...turn, hand: false }))
  turns.forEach((turn, index) => {
    turn.el.classList.add("tf-turn")
    turn.shape = index < turns.length - FULL ? "fold" : "full"
    holder.append(turn.el)
    paint(turn, index)
  })
  latest().el.setAttribute("data-latest", "")
  latest().el.dataset.state = "done"
  // 立ち絵が従うのは最新のセリフだけなので、流れの中のセリフから尾を外す
  for (const say of $$(".tf-turn [data-followed]")) {
    say.classList.remove(...[...say.classList].filter((name) => name.startsWith("_stream-entry-aimed")))
    $$('[class*="_stream-aim_"]', say).forEach((aim) => aim.remove())
  }
  strip(false)
  outline()
}
/** 題材・場面へ移る。compare.html の操作と同じ名前。 */
async function act(name) {
  const wait = (ms) => new Promise((done) => setTimeout(done, ms))
  if (name === "reset") { build(); alignTop(latest().el, false) }
  if (name === "folded") { alignTop(turns[Math.max(0, turns.findLastIndex((turn) => turn.shape === "fold") - (innerWidth <= 760 ? 4 : 7))].el, false) }
  if (name === "open") { act("folded"); openTurn(turns[3], opt.open); alignTop(turns[3].el, false) }
  if (name === "middle") { if (turns[3].shape === "fold") openTurn(turns[3]); scroller.scrollTop += topOf(turns[4].el) - scroller.getBoundingClientRect().bottom + 60 }
  if (name === "send") send(true)
  if (name === "finish") finish()
  if (name === "interrupt") {
    build()
    alignTop(turns[turns.length - FULL].el, false)
    scroller.scrollTop += 180
    await wait(900)
    send(false)
  }
  if (name.startsWith("jump:")) jumpTo(Number(name.slice(5)) - 1)
  if (name === "prev" || name === "next") jumpTo((pinned ?? readingIndex()) + (name === "prev" ? -1 : 1), "fold")
  read()
  stat()
}
addEventListener("message", (event) => {
  if (event.data?.type === "set") {
    const reading = turns[readingIndex()].el
    keep(reading, () => {
      setOption(event.data.key, event.data.value)
      turns.forEach(paint)
    })
    if (event.data.key === "when") foldOld()
    read()
    stat()
  }
  if (event.data?.type === "act") act(event.data.name)
})
addEventListener("keydown", (event) => {
  if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.target.closest?.("textarea, input")) return
  if (event.key === "[") act("prev")
  if (event.key === "]") act("next")
})
addEventListener("resize", read)
setOption("form", opt.form)
build()
const settle = () => {
  build()
  alignTop(latest().el, false)
  act(query.get("act") ?? "reset")
}
settle()
addEventListener("load", () => setTimeout(settle, 80))
// 見本の中の送信やリンクは動かさない
addEventListener("submit", (event) => event.preventDefault(), true)
addEventListener("click", (event) => { if (event.target.closest("a[href]")) event.preventDefault() }, true)
