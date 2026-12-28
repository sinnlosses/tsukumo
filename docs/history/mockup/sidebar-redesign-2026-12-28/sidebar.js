// サイドバーの見本。追加の形・畳んだ形・設定の位置を URL の引数で選び、組み合わせて操作できるようにする。
// 行・見出し・下端・畳んだ列は、疑似セッションの画面から写したひな形（template.js の T）を複製して使う。
const q = new URLSearchParams(location.search)
const S = {
  add: q.get("add") ?? "heading", // now | heading | dialog | tree
  fold: q.get("fold") ?? "column", // column | none
  gear: q.get("gear") ?? "left", // left | right
  data: q.get("data") ?? "many", // many | one
  width: Number(q.get("w") ?? 320),
  version: q.get("ver") === "1",
  open: q.get("open") !== "0",
  bare: q.get("bare") === "1",
}
const HOME = "~/work/"
const tree = (name, branch) => ({ name, branch })
const PROJECTS = {
  one: [{ name: "lighthouse", trees: [tree("lighthouse", "main"), tree("lighthouse-2", "lamp")] }],
  many: [
    { name: "lighthouse", trees: [tree("lighthouse", "main"), tree("lighthouse-2", "lamp"), tree("lighthouse-3", "fog")] },
    { name: "harbor-map", trees: [tree("harbor-map", "main")] },
    { name: "tide-table", trees: [tree("tide-table", "main")] },
  ],
}
const SESSIONS = {
  one: [
    { n: 1, name: "空色の間", project: "lighthouse", tree: "lighthouse", kind: "done", face: "0.svg" },
    { n: 2, name: "菜の花の間", project: "lighthouse", tree: "lighthouse", kind: "ask", face: "kureha.webp" },
  ],
  many: [
    { n: 1, name: "空色の間", project: "lighthouse", tree: "lighthouse", kind: "done", face: "0.svg" },
    { n: 2, name: "若葉の間", project: "lighthouse", tree: "lighthouse-3", kind: "row", face: "chou.webp" },
    { n: 3, name: "菜の花の間", project: "lighthouse", tree: "lighthouse", kind: "ask", face: "kureha.webp" },
    { n: 4, name: "夕凪の間", project: "harbor-map", tree: "harbor-map", kind: "done", face: "andon.webp" },
  ],
}
// 「プロジェクトを開く」に並べる、以前に開いたことのあるリポジトリ。
const RECENT = ["star-chart", "paper-kite", "old-almanac"]
const NEW_NAMES = ["藤色の間", "白波の間", "萌黄の間", "茜の間", "薄氷の間"]
let projects = structuredClone(PROJECTS[S.data])
let sessions = structuredClone(SESSIONS[S.data])
let selected = 1

// ---- 小さな道具
const el = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild }
const icon = (d, size = 16) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
const ICON = {
  plus: icon('<path d="M5 12h14"/><path d="M12 5v14"/>'),
  branch: icon('<path d="M6 3v12"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/><path d="M18 15v6"/><path d="M15 18h6"/>'),
  more: icon('<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>'),
  folder: icon('<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.6 3.9A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>'),
  gear: icon('<path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/>', 18),
}
const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const iconButton = (name, label, key) => `<button type="button" class="m-icon" data-key="${esc(key)}" title="${esc(label)}" aria-label="${esc(label)}">${ICON[name]}</button>`
const within = (p) => sessions.filter((s) => s.project === p)
const inTree = (t) => sessions.filter((s) => s.tree === t)
const find = (key) => document.querySelector(`[data-key="${CSS.escape(key)}"]`)

// ---- 置き方。畳んだ列と、開いたときの重ね方は幅で決まる。
const viewport = () => document.documentElement.clientWidth
const narrow = () => viewport() <= 1000 // 列を置かない（今の overlay）
const beside = () => S.bare || viewport() - S.width >= 1381 // 開いたまま並べられる
const hasColumn = () => !S.bare && !narrow() && S.fold === "column" && !(S.open && beside()) // 重ねて開いた一覧は、この列の上に置く
const gearInColumn = () => S.gear === "left" && !narrow() && ((S.open && beside()) || hasColumn())

// ---- 行
function sessionRow(s) {
  const r = el(T[s.kind])
  r.querySelector('[class*="_room-number_"]').textContent = s.n
  r.querySelector('[class*="_room-name_"]').textContent = s.name
  r.querySelector('[class*="_room-place_"]').textContent = S.add === "tree" ? "" : s.tree
  r.querySelector('img').src = `asset/${s.face}`
  if (s.fresh) {
    r.dataset.status = "done"
    r.querySelector('[class*="_row-status_"]').textContent = "待機中"
    r.querySelector('[class*="_row-progress_"]').replaceChildren("始めたばかり")
  }
  const surface = r.querySelector('[class*="_row-surface_"]')
  surface.removeAttribute("aria-labelledby")
  surface.setAttribute("aria-label", `${s.name}（${s.tree}）へ移る`)
  surface.setAttribute("aria-pressed", String(s.n === selected))
  surface.dataset.key = `row:${s.n}`
  surface.onclick = () => { selected = s.n; if (!beside()) S.open = false; render(); toast(`${s.name}へ移った`) }
  r.querySelector('[class*="_row-menu_"] button').onclick = (e) => menu(e.currentTarget, [{ label: "セッションを閉じる", run: () => { sessions = sessions.filter((x) => x !== s); render() } }])
  r.querySelectorAll('[class*="_answer-button_"]').forEach((b) => { b.onclick = () => { s.kind = "row"; render(); toast("答えを送った") } })
  return r
}
function vacantRow(p, t, label = t.name) {
  const r = el(T.vacant)
  r.title = HOME + t.name
  r.querySelector('[class*="_vacant-name_"]').textContent = label
  r.querySelector('[class*="_vacant-note_"]').textContent = `セッションなし・${t.branch}`
  const b = r.querySelector('[class*="_vacant-start_"]')
  b.setAttribute("aria-label", `${t.name}でセッションを始める`)
  b.dataset.key = `start:${t.name}`
  b.onclick = () => start(p.name, t.name)
  const m = r.querySelector('[class*="_row-menu_"] button')
  m.setAttribute("aria-label", `${t.name}の操作`)
  m.onclick = () => menu(m, [{ label: "作業ツリーを削除…", disabled: t === p.trees[0], note: t === p.trees[0] ? "本体は削除できない" : "", run: () => { p.trees = p.trees.filter((x) => x !== t); render() } }])
  return r
}

// ---- 群（プロジェクト）
function group(p) {
  const sec = el(`<section class="${T.cls.group}" aria-label="${esc(p.name)}"></section>`)
  const h = el(T.groupHead)
  h.title = HOME + p.name
  h.querySelector('[class*="_group-name_"]').textContent = p.name
  h.querySelector('[class*="_group-count_"]').textContent = `セッション ${within(p.name).length}`
  const tools = h.querySelector('[class*="_group-add_"]')
  if (S.add === "now") {
    const b = tools.querySelector("button")
    b.dataset.key = `worktree:${p.name}`
    b.setAttribute("aria-label", `${p.name}に作業ツリーを作る`)
    b.title = "このリポジトリに作業ツリーを作る"
    b.onclick = () => nowDialog(b, p.name)
  } else {
    h.classList.add("m-group-head")
    tools.replaceChildren()
    const put = (html, run) => { const b = el(html); b.onclick = () => run(b); tools.append(b) }
    if (S.add === "heading") put(iconButton("plus", `${p.name}にセッションを追加`, `add:${p.name}`), (b) => placeMenu(b, p))
    if (S.add === "dialog") put(iconButton("plus", `${p.name}にセッションを追加`, `add:${p.name}`), () => pickDialog(`add:${p.name}`, p.name))
    if (S.add !== "dialog") put(iconButton("branch", `${p.name}に作業ツリーを追加`, `worktree:${p.name}`), () => worktreeDialog(p))
    put(iconButton("more", `${p.name}の操作`, `more:${p.name}`), (b) => {
      const n = within(p.name).length
      menu(b, [{ label: "一覧から外す", disabled: n > 0, note: n ? `セッションが ${n} 件ある` : "ファイルは消えない", run: () => { projects = projects.filter((x) => x !== p); render(); toast(`${p.name}を一覧から外した`) } }])
    })
  }
  sec.append(h)
  const ul = el(`<ul class="${T.cls["group-rows"]}"></ul>`)
  const li = (node) => { const x = document.createElement("li"); x.append(node); ul.append(x) }
  if (S.add === "tree") {
    for (const t of p.trees) {
      const main = t === p.trees[0]
      const th = el(`<h3 class="m-tree-head"><span class="m-tree-name">${ICON[main ? "folder" : "branch"]}<span>${esc(main ? "本体" : t.name)}</span></span><span class="m-tree-branch">${esc(t.branch)}</span></h3>`)
      const b = el(iconButton("plus", `${t.name}にセッションを追加`, `tree:${t.name}`))
      b.onclick = () => start(p.name, t.name)
      th.append(b)
      li(th)
      inTree(t.name).forEach((s) => li(sessionRow(s)))
    }
    ul.classList.add("m-tree")
  } else {
    within(p.name).forEach((s) => li(sessionRow(s)))
    p.trees.filter((t) => !inTree(t.name).length).forEach((t) => {
      const main = t === p.trees[0]
      if (main && within(p.name).length) return // 本体の空きは、群に1件も無いときだけ行にする
      li(vacantRow(p, t, main ? "本体" : t.name))
    })
  }
  sec.append(ul)
  return sec
}

// ---- 一覧の全体
function sidebar() {
  const a = el(`<aside class="${T.cls["session-sidebar"]} m-sidebar" aria-label="セッション"><div class="${T.cls["sidebar-frame"]}"></div></aside>`)
  const frame = a.firstElementChild
  const head = el(T.head)
  const waiting = sessions.filter((s) => s.kind === "ask").length
  const jump = head.querySelector('[class*="_jump-awaiting_"]')
  if (waiting) jump.onclick = () => find(`row:${sessions.find((s) => s.kind === "ask").n}`)?.focus()
  else jump.remove()
  const add = head.querySelector('[class*="_add-session_"]')
  const byProject = S.add === "heading" || S.add === "tree"
  add.querySelector('[dir="ltr"]').textContent = byProject ? "＋ プロジェクト" : "＋ セッション"
  add.setAttribute("aria-label", byProject ? "プロジェクトを開く" : "セッションを追加")
  add.dataset.key = "head-add"
  add.onclick = () => (S.add === "now" ? nowDialog(add) : byProject ? projectDialog("head-add") : pickDialog("head-add"))
  const toggle = head.querySelector('[class*="_sidebar-toggle_"]')
  toggle.dataset.key = "fold"
  toggle.onclick = () => setOpen(false)
  frame.append(head)
  const body = el(`<div class="${T.cls["sidebar-body"]}"></div>`)
  const shown = S.add === "now" ? projects.filter((p) => within(p.name).length) : projects
  body.append(...shown.map(group))
  if (!shown.length) body.append(el(`<p class="m-empty">プロジェクトがまだ無い。「＋ プロジェクト」から開く。</p>`))
  frame.append(body, el(T.intake), foot())
  return a
}
function foot() {
  const f = el(T.foot)
  const count = f.querySelector('[class*="_claude-count_"]')
  count.textContent = `claude ${sessions.length} 件が動作・0 件が休止`
  const stop = f.querySelector('[class*="_foot-action_"]')
  const wrap = document.createDocumentFragment()
  if (S.version) {
    const v = el(`<div class="m-version"><span>新しい版がある</span><button type="button" class="m-pill" data-key="restart">起こし直す</button></div>`)
    v.querySelector("button").onclick = () => { S.version = false; render(); toast("サーバを起こし直した") }
    wrap.append(v)
  }
  const quit = () => toast("全部のセッションを閉じて、サーバを終える（見本では何もしない）")
  if (gearInColumn() || (S.bare && S.gear === "left")) {
    count.textContent = `claude ${sessions.length} 件`
    count.title = `${sessions.length} 件が動作・0 件が休止`
    const g = el(`<button type="button" class="m-gear" data-key="gear" aria-haspopup="dialog">${ICON.gear}<span>設定</span></button>`)
    g.onclick = settings
    f.prepend(g)
    const m = el(iconButton("more", "サーバの操作", "server"))
    m.onclick = () => menu(m, [{ label: "止めて終わる", note: "全部のセッションを閉じて、サーバを終える", run: quit }])
    stop.replaceWith(m)
    f.classList.add("m-foot")
  } else stop.onclick = quit
  wrap.append(f)
  return wrap
}

// ---- 畳んだときに残す列
function column() {
  const d = el(T.dock)
  const toggle = d.querySelector('[class*="_sidebar-toggle_"]')
  toggle.dataset.key = "open"
  toggle.onclick = () => setOpen(true)
  const body = d.querySelector('[class*="_dock-body_"]')
  const list = body.querySelector("ul")
  const face = list.children[2]
  list.remove()
  const groups = projects.map((p) => {
    const g = el(`<ul class="${list.className} m-dock-group" aria-label="${esc(p.name)}"></ul>`)
    for (const s of within(p.name)) {
      const x = face.cloneNode(true), b = x.querySelector("button")
      b.setAttribute("aria-label", `${s.name}（${s.tree}${s.kind === "ask" ? "・答え待ち" : ""}）`)
      b.title = `${s.name}・${s.tree}`
      b.setAttribute("aria-pressed", String(s.n === selected))
      b.dataset.key = `face:${s.n}`
      b.querySelector("img").src = `asset/${s.face}`
      b.querySelector('[class*="_face-number_"]').textContent = s.n
      if (s.kind !== "ask") b.querySelector('[class*="_awaiting-dot_"]').remove()
      b.onclick = () => { selected = s.n; render() }
      g.append(x)
    }
    return g
  }).filter((g) => g.children.length)
  body.prepend(...groups)
  const add = body.querySelector('[class*="_add-session_"]')
  add.dataset.key = "column-add"
  add.onclick = () => (S.add === "now" ? nowDialog(add) : S.add === "dialog" ? pickDialog("column-add") : columnMenu(add))
  if (S.gear === "left") {
    const g = el(`<div class="m-dock-foot"><button type="button" class="m-icon m-dock-gear" data-key="gear" title="設定" aria-label="設定${S.version ? "（新しい版がある）" : ""}" aria-haspopup="dialog">${ICON.gear}${S.version ? '<i class="m-dot"></i>' : ""}</button></div>`)
    g.firstElementChild.onclick = settings
    d.append(g)
  }
  return d
}

// ---- 操作
function setOpen(open) {
  S.open = open
  render()
  ;(find(open ? "fold" : "open") ?? document.querySelector('nav [class*="_sidebar-toggle_"]'))?.focus()
  tell()
}
function start(project, treeName) {
  const n = Math.max(0, ...sessions.map((s) => s.n)) + 1
  const s = { n, name: NEW_NAMES[(n - 1) % NEW_NAMES.length], project, tree: treeName, kind: "done", face: ["shirasuzu.webp", "0.svg", "chou.webp"][n % 3], fresh: true }
  sessions.push(s)
  selected = n
  if (!beside()) S.open = false
  render()
  document.querySelector("textarea, [contenteditable]")?.focus()
  toast(`${treeName}で${s.name}を始めた。入力欄に移った`)
}
function placeItems(p) {
  return p.trees.map((t, i) => {
    const n = inTree(t.name).length
    return { label: i ? t.name : `本体`, detail: `${t.branch}・${n ? `セッション ${n}` : "セッションなし"}`, run: () => start(p.name, t.name) }
  })
}
const placeMenu = (b, p) => menu(b, placeItems(p), "セッションを始める場所")
function columnMenu(b) {
  const items = projects.flatMap((p) => [{ heading: p.name }, ...placeItems(p)])
  menu(b, [...items, { line: true }, { label: "プロジェクトを開く…", run: () => projectDialog("column-add") }], "セッションを始める場所")
}

// ---- メニュー。矢印キーで移り、Esc で押したボタンへ戻る。
function menu(anchor, items, title) {
  document.querySelector(".m-menu")?.remove()
  const m = el(`<div class="m-menu" role="menu" popover="auto"></div>`)
  if (title) { m.setAttribute("aria-label", title); m.append(el(`<p class="m-menu-title">${esc(title)}</p>`)) }
  for (const i of items) {
    if (i.heading) m.append(el(`<p class="m-menu-heading">${esc(i.heading)}</p>`))
    else if (i.line) m.append(el("<hr>"))
    else {
      const b = el(`<button type="button" role="menuitem" ${i.disabled ? 'aria-disabled="true"' : ""}><span>${esc(i.label)}</span>${i.detail || i.note ? `<small>${esc(i.detail ?? i.note)}</small>` : ""}</button>`)
      b.onclick = () => { if (i.disabled) return; m.hidePopover(); i.run() }
      m.append(b)
    }
  }
  document.body.append(m)
  m.showPopover()
  const r = anchor.getBoundingClientRect(), size = m.getBoundingClientRect()
  m.style.left = `${Math.max(8, Math.min(r.left, innerWidth - size.width - 8))}px`
  m.style.top = `${r.bottom + 4 + size.height < innerHeight ? r.bottom + 4 : Math.max(8, r.top - size.height - 4)}px`
  const list = [...m.querySelectorAll("button")]
  list[0]?.focus()
  m.onkeydown = (e) => {
    const at = list.indexOf(document.activeElement)
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[e.key]
    if (to !== undefined) { e.preventDefault(); list.at(to % list.length)?.focus() }
    if (e.key === "Escape") { e.preventDefault(); m.hidePopover(); (anchor.isConnected ? anchor : find(anchor.dataset.key))?.focus() }
  }
  m.addEventListener("toggle", (e) => { if (e.newState === "closed") m.remove() })
}

// ---- ダイアログ。閉じたら開いたボタンへ戻る。
function dialog(title, lead, inner, submit, backKey, onSubmit) {
  const d = el(`<dialog class="m-dialog" aria-label="${esc(title)}"><form method="dialog" novalidate><h2>${esc(title)}</h2>${lead ? `<p class="m-lead">${esc(lead)}</p>` : ""}<div class="m-fields"></div><p class="m-error" role="alert" hidden></p><footer><small>Esc で閉じる</small><button type="button" class="m-button" data-cancel>キャンセル</button><button type="submit" class="m-button m-primary">${esc(submit)}</button></footer></form></dialog>`)
  d.querySelector(".m-fields").append(...[inner].flat())
  let done = false
  d.querySelector("[data-cancel]").onclick = () => d.close()
  d.querySelector("form").onsubmit = (e) => {
    e.preventDefault()
    const result = onSubmit(d) // 断る理由の文か、閉じたあとにすること
    const p = d.querySelector(".m-error")
    if (typeof result === "string") { p.hidden = false; p.textContent = result; (d.querySelector("[name=path]") ?? d.querySelector("[data-first]"))?.focus(); return }
    done = true
    d.close()
    d.remove()
    result() // 閉じる前は背後の要素にフォーカスを移せない
  }
  d.onclose = () => { d.remove(); if (!done) (find(backKey) ?? document.querySelector('nav [class*="_sidebar-toggle_"]'))?.focus() }
  document.body.append(d)
  d.showModal()
  d.querySelector("[data-first]")?.focus()
  return d
}
const field = (label, control, hint = "") => el(`<label class="m-field"><span>${label}</span><span class="m-control">${control}${hint ? `<small>${hint}</small>` : ""}</span></label>`)
const radio = (name, value, label, note, checked) => `<label class="m-radio"><input type="radio" name="${name}" value="${esc(value)}" ${checked ? "checked" : ""}><span><b>${esc(label)}</b><small>${esc(note)}</small></span></label>`
function openPath(value) { // 入力したパスを開けるか。開けないときは理由を返す。
  const name = value.trim().replace(/\/+$/, "").split("/").pop()
  if (!name) return { error: "フォルダを選ぶか、パスを入力する。" }
  if (projects.some((p) => p.name === name)) return { error: `${name} はすでに一覧にある。` }
  if (/notes|memo|download/i.test(name)) return { error: `${value} は git のリポジトリでないため開けない。git init のあとに開き直す。` }
  return { name }
}
function recentList() {
  const rest = RECENT.filter((n) => !projects.some((p) => p.name === n))
  const list = el(`<div class="m-recent" role="group" aria-label="最近のプロジェクト"><p>最近のプロジェクト</p>${rest.map((n) => `<button type="button" data-path="${HOME + n}">${ICON.folder}<span>${n}</span><small>${HOME + n}</small></button>`).join("")}</div>`)
  list.onclick = (e) => { const b = e.target.closest("[data-path]"); if (!b) return; const path = list.closest("dialog").querySelector("[name=path]"); path.value = b.dataset.path; path.focus() }
  return list
}
function projectDialog(backKey) {
  const list = recentList()
  const input = field("場所", `<span class="m-with-button"><input type="text" data-first name="path" placeholder="~/work/…" autocomplete="off"><button type="button" class="m-button" data-browse>フォルダを選ぶ…</button></span>`, "git のリポジトリのフォルダ。上の候補を選ぶとここに入る。")
  const d = dialog("プロジェクトを開く", "一覧にプロジェクトを加える。セッションはまだ始めない。", [list, input], "開く", backKey, (x) => {
    const r = openPath(x.querySelector("[name=path]").value)
    if (r.error) return r.error
    return () => {
      projects.push({ name: r.name, trees: [tree(r.name, "main")] })
      S.open = true
      render()
      find(S.add === "tree" ? `tree:${r.name}` : `start:${r.name}`)?.focus()
      toast(`${r.name}を一覧に加えた。続けて「${S.add === "tree" ? "＋" : "始める"}」を押せる`)
    }
  })
  const path = d.querySelector("[name=path]")
  d.querySelector("[data-browse]").onclick = () => { path.value = "~/work/my-notes"; path.focus(); toast("OS のフォルダ選択の代わりに、git でないフォルダを入れた") }
}
const nextTree = (p) => { let i = 2; while (p.trees.some((t) => t.name === `${p.name}-${i}`)) i++; return `${p.name}-${i}` }
const treeFields = (p) => [
  field("名前", `<input type="text" name="tree" value="${nextTree(p)}" autocomplete="off">`, `作成先は ${HOME}<b data-name>${nextTree(p)}</b>`),
  field("元にするブランチ", `<select name="base">${p.trees.map((t) => `<option>${t.branch}</option>`).join("")}</select>`),
  field("ブランチ名", `<input type="text" name="branch" value="${nextTree(p)}" autocomplete="off">`),
]
function addTree(d, p) {
  const name = d.querySelector("[name=tree]").value.trim()
  if (!name) return "名前を入力する。"
  if (p.trees.some((t) => t.name === name)) return `${name} はすでにある。別の名前にする。`
  p.trees.push(tree(name, d.querySelector("[name=branch]").value.trim() || name))
}
const bindTreeName = (d) => { const i = d.querySelector("[name=tree]"); if (i) i.oninput = () => { d.querySelector("[data-name]").textContent = i.value; d.querySelector("[name=branch]").value = i.value } }
function worktreeDialog(p) {
  const fields = treeFields(p)
  fields[0].querySelector("input").dataset.first = ""
  const d = dialog(`${p.name}に作業ツリーを追加`, "", [...fields, el(`<label class="m-check"><input type="checkbox" name="go" checked><span>追加したあとにセッションを始める</span></label>`)], "追加する", `worktree:${p.name}`, (x) => {
    const error = addTree(x, p)
    if (error) return error
    const name = x.querySelector("[name=tree]").value.trim()
    if (x.querySelector("[name=go]").checked) return () => start(p.name, name)
    return () => {
      render()
      ;(find(`start:${name}`) ?? find(`tree:${name}`))?.focus()
      toast(`${name}を追加した`)
    }
  })
  bindTreeName(d)
}
// ダイアログ型: プロジェクトと場所を1つのダイアログで順に選ぶ。
function pickDialog(backKey, preset) {
  const box = el(`<div class="m-pick"><fieldset class="m-projects"><legend>プロジェクト</legend></fieldset><div class="m-places"></div></div>`)
  const left = box.querySelector("fieldset"), right = box.querySelector(".m-places")
  let current = preset ?? sessions.find((s) => s.n === selected)?.project ?? projects[0]?.name ?? "+"
  const drawPlaces = () => {
    const p = projects.find((x) => x.name === current)
    if (!p) {
      right.replaceChildren(recentList(), field("場所", `<input type="text" name="path" placeholder="~/work/…" autocomplete="off">`, "git のリポジトリのフォルダ。本体でセッションを始める。"))
      return
    }
    right.replaceChildren(el(`<fieldset><legend>始める場所</legend>${p.trees.map((t, i) => radio("place", t.name, i ? t.name : "本体", `${t.branch}・${inTree(t.name).length ? `セッション ${inTree(t.name).length}` : "セッションなし"}`, !i)).join("")}${radio("place", "+", "新しい作業ツリー", "作成してから始める")}</fieldset>`), el(`<div class="m-new-tree" hidden></div>`))
    right.querySelector(".m-new-tree").append(...treeFields(p))
    right.querySelectorAll("[name=place]").forEach((r) => { r.onchange = () => { right.querySelector(".m-new-tree").hidden = right.querySelector("[name=place]:checked").value !== "+" } })
    bindTreeName(right)
  }
  left.insertAdjacentHTML("beforeend", [...projects.map((p) => radio("project", p.name, p.name, `セッション ${within(p.name).length}`, p.name === current)), radio("project", "+", "別のプロジェクトを開く", "一覧に無いリポジトリ", current === "+")].join(""))
  left.querySelectorAll("input").forEach((i) => { i.onchange = () => { current = i.value; drawPlaces() } })
  ;(left.querySelector("input:checked") ?? left.querySelector("input")).dataset.first = ""
  drawPlaces()
  dialog("セッションを追加", "", box, "セッションを始める", backKey, (d) => {
    if (current === "+") {
      const r = openPath(d.querySelector("[name=path]").value)
      if (r.error) return r.error
      projects.push({ name: r.name, trees: [tree(r.name, "main")] })
      return () => start(r.name, r.name)
    }
    const p = projects.find((x) => x.name === current)
    let place = d.querySelector("[name=place]:checked").value
    if (place === "+") {
      const error = addTree(d, p)
      if (error) return error
      place = d.querySelector("[name=tree]").value.trim()
    }
    return () => start(p.name, place)
  })
}
// 今の形: 新しい作業ツリーか、セッションの無い作業ツリーだけを選べる。
function nowDialog(b, preset) {
  const known = projects.filter((p) => within(p.name).length)
  const p = known.find((x) => x.name === preset) ?? known[0]
  if (!p) return toast("今の形では、セッションが1件も無いとリポジトリを選べない")
  const vacant = known.flatMap((x) => x.trees.filter((t) => !inTree(t.name).length).map((t) => [x, t]))
  const tabs = el(`<fieldset class="m-tabs"><legend class="m-hidden">場所の種類</legend>${radio("kind", "new", "新しい作業ツリー", "", true)}${radio("kind", "vacant", `セッションの無い作業ツリー ${vacant.length}`, "")}</fieldset>`)
  const body = el("<div></div>")
  let current = p
  const draw = () => {
    if (tabs.querySelector("input:checked").value === "vacant") body.replaceChildren(el(`<fieldset>${vacant.map(([x, t], i) => radio("place", `${x.name}/${t.name}`, t.name, `${HOME + t.name}・ブランチ ${t.branch}`, !i)).join("") || "<p>無い</p>"}</fieldset>`))
    else {
      const repo = field("リポジトリ", `<select name="repo">${known.map((x) => `<option ${x === current ? "selected" : ""}>${x.name}</option>`).join("")}</select>`, "開いたことのあるリポジトリだけが並ぶ")
      repo.querySelector("select").onchange = (e) => { current = known.find((x) => x.name === e.target.value); draw() }
      body.replaceChildren(repo, ...treeFields(current))
      bindTreeName(body)
    }
  }
  tabs.onchange = draw
  tabs.querySelector("input").dataset.first = ""
  draw()
  dialog("セッションを追加", "セッションを起こす場所を選ぶ。", [tabs, body], "セッションを始める", b.dataset.key, (d) => {
    if (tabs.querySelector("input:checked").value === "vacant") {
      const v = d.querySelector("[name=place]:checked")?.value
      if (!v) return "作業ツリーを選ぶ。"
      return () => start(...v.split("/"))
    }
    const error = addTree(d, current)
    if (error) return error
    const name = d.querySelector("[name=tree]").value.trim()
    return () => start(current.name, name)
  })
}
function settings() {
  const d = el(`<dialog class="m-dialog m-settings" aria-label="設定"><h2>設定</h2><div class="m-fields"><p>見た目・表情・背景・通知。中身は今の設定と同じで、開く位置だけを変える。</p></div><footer><small>Esc で閉じる</small><button type="button" class="m-button">閉じる</button></footer></dialog>`)
  const from = document.activeElement?.dataset.key === "gear" ? find("gear") : document.getElementById("screen-nav-settings-gear")
  d.querySelector("button").onclick = () => d.close()
  d.onclose = () => { d.remove(); from?.focus() }
  document.body.append(d)
  d.showModal()
  const r = from?.getBoundingClientRect()
  if (r && !narrow()) {
    d.style.margin = "0"
    d.style.left = r.left < innerWidth / 2 ? `${(document.querySelector(".m-sidebar, .m-column")?.getBoundingClientRect().right ?? r.right) + 12}px` : "auto"
    d.style.right = r.left < innerWidth / 2 ? "auto" : "16px"
    d.style.top = r.top < innerHeight / 2 ? `${r.bottom + 8}px` : "auto"
    d.style.bottom = r.top < innerHeight / 2 ? "auto" : "12px"
  }
}
function toast(text) {
  document.querySelector(".m-toast")?.remove()
  const t = el(`<div class="m-toast" role="status">${esc(text)}</div>`)
  document.body.append(t)
  setTimeout(() => t.remove(), 3600)
}

// ---- 描画
function render() {
  document.querySelectorAll(".m-sidebar, .m-column, .m-backdrop").forEach((x) => x.remove())
  const root = document.documentElement
  root.classList.toggle("m-bare", S.bare)
  root.style.setProperty("--m-list-width", `${S.width}px`)
  const side = S.open && beside()
  root.style.setProperty("--session-sidebar-room", S.bare ? `${S.width}px` : side ? `${S.width}px` : hasColumn() ? "56px" : "0px")
  if (S.bare) { document.body.append(S.open ? sidebar() : wrapColumn()); return } // 比較ページの上段。一覧だけを出す
  if (hasColumn() && !S.open) document.body.append(wrapColumn())
  if (S.open) {
    const a = sidebar()
    if (!side) {
      a.classList.add("m-over")
      const b = el('<div class="m-backdrop"></div>')
      b.onclick = () => setOpen(false)
      document.body.append(b)
    }
    document.body.append(a)
  }
  const band = document.querySelector('nav [class*="_sidebar-toggle_"]')
  if (band) {
    band.closest('[class*="_toggle-holder_"]').style.display = side || hasColumn() ? "none" : ""
    band.onclick = () => setOpen(!S.open)
  }
  const gear = document.getElementById("screen-nav-settings-gear")
  gear.style.visibility = gearInColumn() ? "hidden" : ""
  gear.onclick = () => { gear.focus(); settings() }
}
function wrapColumn() { const d = column(); d.classList.add("m-column"); return d }
// 親の比較ページへ、いまの本文の列幅と設定の位置を知らせる。列幅はアプリの動きが終わってから測り直す。
let later = 0
function tell(again = true) {
  if (again) { clearTimeout(later); later = setTimeout(() => tell(false), 500) }
  const main = document.querySelector('[class*="_layout-grid_"]')
  const g = [...document.querySelectorAll('[data-key="gear"], #screen-nav-settings-gear')].find((x) => getComputedStyle(x).visibility !== "hidden" && x.getClientRects().length)?.getBoundingClientRect()
  parent.postMessage({ from: "sidebar-mock", main: Math.round(main?.getBoundingClientRect().width ?? 0), gear: g ? [Math.round(g.left + g.width / 2), Math.round(g.top + g.height / 2)] : null, open: S.open }, "*")
}
window.addEventListener("message", (e) => {
  if (e.source !== parent || e.data?.to !== "sidebar-mock") return
  Object.assign(S, e.data.state)
  if (e.data.reset) { projects = structuredClone(PROJECTS[S.data]); sessions = structuredClone(SESSIONS[S.data]); selected = 1 }
  render()
  tell()
})
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && S.open && !beside() && !document.querySelector("dialog[open], .m-menu")) setOpen(false)
})
if (narrow() && !S.bare && !q.has("open")) S.open = false
render()
tell()
addEventListener("resize", () => { render(); tell() })
