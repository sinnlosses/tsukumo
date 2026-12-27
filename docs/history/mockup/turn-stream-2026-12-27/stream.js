// 連続表示の見本の動き。写し取った画面（state-*.html）の中で動く。題材・数値はすべて架空。
// ?mode=now（今の表示。1件ずつ）| stream（連続表示）　&scene=sent|work|done|back　&fold=1|0（古いやり取りを結論だけにするか）
const q = new URLSearchParams(location.search)
const mode = q.get("mode") ?? "stream"
const scene = q.get("scene") ?? "work"
const FULL_PAST = 2 // 全文のまま残す直前のやり取りの件数
const $ = (s, r = document) => r.querySelector(s)
const $$ = (s, r = document) => [...r.querySelectorAll(s)]
const scroller = $('main[data-region="main"]')
const past = $$("[data-past-turn]")
const current = $("[data-current-turn]")
const turns = [...past, current]
const head = $('main [class*="_turn-card-head_"]')
const voice = $('[class*="_layout-voice_"]')
const groups = $$('[class*="_outline-turn-group_"]')
const activeClass = [...(groups.at(-1)?.classList ?? [])].find((c) => c.startsWith("_is-active"))
document.documentElement.dataset.mode = mode

// やり取り欄の見出しは、読んでいるやり取りの分だけを出す
const rowTemplate = $('[data-level="section"]')?.cloneNode(true)
$$("[data-level]").forEach((row) => row.remove())
const topOf = (el) => el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
const headRoom = () => (head && getComputedStyle(head).display !== "none" ? head.offsetHeight + 12 : 0)
const goTo = (el, behavior = "instant") => scroller.scrollTo({ top: topOf(el) - headRoom(), behavior })
const goTail = (behavior = "instant") => scroller.scrollTo({ top: scroller.scrollHeight, behavior })

// 立ち絵が従うのは最新のセリフだけなので、過去のやり取りのセリフから尾を外す
for (const say of $$("[data-past-turn] [data-followed]")) {
  delete say.dataset.followed
  say.classList.remove(...[...say.classList].filter((c) => c.startsWith("_stream-entry-aimed")))
}

let active = -1
function markActive(index) {
  if (index === active || groups.length === 0) return
  active = index
  groups.forEach((group, i) => {
    const on = i === index
    group.classList.toggle(activeClass, on)
    const row = $("[data-outline-turn]", group)
    on ? row.setAttribute("aria-current", "true") : row.removeAttribute("aria-current")
    const working = i === groups.length - 1 && row.dataset.result === "working"
    $('[class*="_outline-turn-mark_"]', row).textContent = on ? "●" : working ? "…" : "✓"
    $$("[data-level]", group).forEach((r) => r.remove())
    if (!on || !rowTemplate) return
    for (const h of $$('[data-report-step="final"] [data-report-region="section"] h3', turns[i])) {
      const r = rowTemplate.cloneNode(true)
      r.removeAttribute("aria-current")
      r.title = h.textContent
      $('[class*="_outline-row-text_"]', r).textContent = h.textContent
      r.onclick = () => { setFold(turns[i], false); goTo(h.closest('[data-report-region="section"]'), "smooth") }
      group.append(r)
    }
  })
  groups[index].scrollIntoView({ block: "nearest" })
}

// 古いやり取りを結論だけに畳む
function setFold(turn, folded) {
  const paper = $('[data-report-step="final"]', turn)
  if (!paper || turn === current) return
  turn.classList.toggle("mk-fold", folded)
  let button = $(".mk-open", turn)
  if (!button) {
    const count = (s) => $$(s, paper).length
    const parts = [[count('[data-report-region="section"] [role="figure"]'), "図・表"]].filter(([n]) => n > 0).map(([n, label]) => `${label} ${n}件`)
    button = document.createElement("button")
    button.type = "button"
    button.className = "mk-open"
    button.dataset.parts = parts.join("・")
    $("[data-report-body]", paper).append(button)
    button.onclick = () => setFold(turn, !turn.classList.contains("mk-fold"))
  }
  button.textContent = folded ? `全文を開く${button.dataset.parts ? `（${button.dataset.parts}）` : ""}` : "結論だけにする"
  button.setAttribute("aria-expanded", String(!folded))
}
function foldOld(on) {
  past.forEach((turn, i) => {
    const old = i < past.length - FULL_PAST
    setFold(turn, on && old)
    if (!old) $(".mk-open", turn)?.remove()
  })
}

if (mode === "now") {
  // 今の表示: 選んだ1件だけを出し、押すと入れ替わる
  const notice = document.createElement("button")
  notice.type = "button"
  notice.className = "mk-notice"
  notice.textContent = "作業中 2/3"
  notice.onclick = () => show(turns.length - 1)
  $("[data-past-turn]").before(notice)
  const show = (index) => {
    turns.forEach((t, i) => (t.hidden = i !== index))
    const viewingPast = index !== turns.length - 1
    if (head) head.hidden = viewingPast
    notice.hidden = !(viewingPast && scene === "back")
    if (voice) voice.dataset.quiet = String(viewingPast)
    markActive(index)
    turns[index] === current && scene !== "done" ? goTail() : (scroller.scrollTop = 0)
  }
  groups.forEach((group, i) => ($("[data-outline-turn]", group).onclick = () => show(i)))
  show(scene === "back" ? 3 : turns.length - 1)
} else {
  foldOld(q.get("fold") !== "0")
  const tail = document.createElement("button")
  tail.type = "button"
  tail.className = "mk-tail"
  tail.textContent = "最新へ ↓"
  tail.onclick = () => (scene === "done" ? goTo(current, "smooth") : goTail("smooth"))
  document.body.append(tail)
  const place = () => {
    const box = scroller.getBoundingClientRect()
    tail.style.left = `${box.left + box.width / 2}px`
    const bottom = document.documentElement.dataset.phone ? 250 : innerHeight - box.bottom + 12
    tail.style.bottom = `${bottom}px`
  }
  const read = () => {
    const line = scroller.scrollTop + scroller.clientHeight * 0.4
    const atTail = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4
    const index = atTail ? turns.length - 1 : Math.max(0, turns.findLastIndex((t) => topOf(t) <= line))
    markActive(index)
    tail.hidden = atTail || scroller.scrollTop >= topOf(current) - headRoom() - 40
  }
  scroller.addEventListener("scroll", read, { passive: true })
  groups.forEach((group, i) => ($("[data-outline-turn]", group).onclick = () => goTo(turns[i], "smooth")))
  const settle = () => {
    if (scene === "done") goTo(current)
    else if (scene === "back") goTo(turns[2])
    else goTail()
    place()
    read()
  }
  settle()
  addEventListener("load", () => { settle(); setTimeout(settle, 120) })
  addEventListener("message", (event) => {
    if (event.data === "arrive") { goTail(); setTimeout(() => goTo(current, "smooth"), 500) }
    if (event.data === "fold" || event.data === "full") { foldOld(event.data === "fold"); settle() }
  })
}
// 見本の中の送信やリンクは動かさない
addEventListener("submit", (e) => e.preventDefault(), true)
addEventListener("click", (e) => { if (e.target.closest("a[href]")) e.preventDefault() }, true)
