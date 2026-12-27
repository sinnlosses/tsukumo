/* 進み具合のピルと「手順」の面の見本。題材・数値はすべて架空。
   mountStrip(host, { pill, board, scene, open }) がピル1本を描き、幅が替わるたびに収め直す。
     pill:  "a" 1行のまま縮め順をそろえる ・ "b" 2段にしてレーンをタブにする
     board: "v" 縦の工程表 ・ "t" いまを中央に置く三分割 ・ "h" 今の横の図を直す
     scene: SCENES の鍵 */
const ICON = {
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  run: '<svg viewBox="0 0 24 24"><path d="M5 7l5 5-5 5M12 18h7"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/></svg>',
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])

const AG = (role, state, dur, steps = 0) => ({ role, model: "Opus 5.6", type: "pstack:poteto-agent", state, dur, steps })
const HAND = [
  ["12:41:07", "Read src/server/session-registry.ts", "1秒"],
  ["12:41:52", "Edit src/server/session-registry.ts", "1秒"],
  ["12:42:30", "Bash pnpm exec tsc --noEmit", "14秒"],
]
const RUN_CMD = { kind: "run", head: "pnpm exec vitest run test/server/", tail: "session-registry.test.ts", sec: "20秒" }
const EDIT_CMD = { kind: "edit", head: "src/browser/components/page/conversation/", tail: "session-registry.ts", sec: "3秒" }

const UPCOMING = ["セッションの一覧を分ける", "起動の手順を分ける", "「戻す」の処理を移す", "「新規」の処理を移す", "新しい形へ差し替える", "「起動」の表示を直す", "落ちた検査を直す", "検証の手順をそろえる", "検証", "マージ"]
const ph = (name, s, dur = "", agents = []) => ({ name, s, dur, agents })
const SOLO13 = [
  ph("計画", "done", "15分10秒"),
  ph("設計", "done", "6分49秒", [AG("設計", "done", "6分24秒", 41)]),
  ph("余りの少ないファイルを先に割る", "run", "2分21秒", [AG("実装", "run", "2分21秒", 37)]),
  ...UPCOMING.map((n) => ph(n, "next")),
]
const LATE13 = SOLO13.map((p, i) => (i < 9 ? ph(p.name, "done", ["15分10秒", "6分49秒", "9分02秒", "7分31秒", "5分48秒", "8分20秒", "6分15秒", "12分40秒", "4分33秒"][i], [AG("実装", "done", "")]) : i === 9 ? ph(p.name, "run", "3分05秒", [AG("実装", "run", "3分05秒", 22)]) : ph(p.name, "next")))
const REDO = [
  ph("計画", "done", "4分12秒"), ph("設計", "done", "6分24秒", [AG("設計", "done", "")]), ph("実装", "done", "18分03秒", [AG("実装", "done", "")]),
  ph("検証", "run", "9分11秒", [AG("検証 1", "failed", "差し戻し", 18), AG("直し 1", "done", "3分40秒", 26), AG("検証 2", "run", "1分55秒", 9)]),
  ph("マージ", "next"),
]
const LANE_NAMES = ["記録の形を決める", "余りの少ないファイルを先に割る", "一覧の並びを切り替える", "検証", "マージ"]
const TITLES = ["セッションの記録を分けて保存する", "一覧の並び順を記憶する", "検索の欄を一覧の頭へ移す", "書き出しの文字化けを直す", "起動の待ち時間を縮める", "通知の文をそろえる", "設定の移行を1回で終える", "履歴の件数の上限を上げる", "画像の読み込みを遅らせる", "古い記録を読めるようにする", "終了の順序をそろえる", "一覧の空の表示を足す"]
const KINDS = ["run1", "done", "run2", "stopped", "run3", "run0", "done", "run1", "run2", "done", "stopped", "run0"]
function lane(i, id) {
  const k = KINDS[i]
  const cur = k === "done" ? 5 : k === "stopped" ? 2 : Number(k[3])
  const m = k.startsWith("run") ? "run" : k
  const phases = LANE_NAMES.map((n, p) => (p < cur ? ph(n, "done", ["6分02秒", "11分20秒", "8分45秒", "4分10秒", "2分03秒"][p], p < 4 ? [AG("実装", "done", "")] : []) : p === cur ? ph(n, m, m === "stopped" ? "3分00秒" : "2分21秒", [AG(p === 3 ? "検証" : "実装", m === "stopped" ? "failed" : "run", "2分21秒", 12)]) : ph(n, "next")))
  return { id, title: TITLES[i], m, cur, phases, cmd: EDIT_CMD }
}
const gh = (i) => `GH-${3601 + i * 7}`
const long = (i) => `tsukumo-search-index-rebuild-${String(i + 1).padStart(5, "0")}`
const lanes = (n, id = gh) => ({ lanes: Array.from({ length: n }, (_, i) => lane(i, id(i))) })
const SCENES = {
  solo13: { label: "レーンなし・13フェーズ", phases: SOLO13, cmd: RUN_CMD, eta: "あと74〜165分", el: "24分51秒" },
  late13: { label: "レーンなし・13フェーズの終盤", phases: LATE13, cmd: EDIT_CMD, eta: "あと12〜58分", el: "1時間19分" },
  redo: { label: "差し戻しで3人が回った", phases: REDO, cmd: RUN_CMD, eta: "あと1〜9分", el: "37分50秒" },
  ask: { label: "答え待ち", phases: SOLO13, cmd: RUN_CMD, el: "24分51秒", ask: "質問 2件" },
  l1: { label: "レーン1本", ...lanes(1), eta: "あと18〜34分", el: "19分48秒" },
  l2: { label: "レーン2本", ...lanes(2), eta: "あと18〜34分", el: "19分48秒" },
  l3: { label: "レーン3本（今の上限）", ...lanes(3), eta: "あと18〜34分", el: "19分48秒" },
  l5: { label: "レーン5本", ...lanes(5), eta: "あと18〜34分", el: "19分48秒" },
  l8: { label: "レーン8本", ...lanes(8), eta: "あと18〜34分", el: "19分48秒" },
  l12: { label: "レーン12本", ...lanes(12), eta: "あと18〜34分", el: "19分48秒" },
  long3: { label: "34字のタスク ID・3本", ...lanes(3, long), eta: "あと18〜34分", el: "19分48秒" },
}

const mk = (m) => `<span class="mk" data-m="${m}" aria-hidden="true">${m === "done" ? ICON.check : ""}</span>`
const bar = (l) => `<span class="bar"><i style="width:${(l.cur / l.phases.length) * 100}%"></i></span>`
const otherMark = (l) => (l.m === "run" ? bar(l) : mk(l.m))
/* 長い ID は頭を「…」で縮め、見分けの付く末尾の5字を残す */
const idHtml = (id, max) => (id.length > max ? `<span class="id" title="${esc(id)}"><span class="h" style="max-width:${max - 5}ch">${esc(id.slice(0, -5))}</span><span class="t">${esc(id.slice(-5))}</span></span>` : `<span class="id"><span class="t">${esc(id)}</span></span>`)
const countsHtml = (ls) => {
  const n = (m) => ls.filter((l) => l.m === m).length
  return [["run", '<span class="bar"><i style="width:50%"></i></span>'], ["done", mk("done")], ["stopped", mk("stopped")]].filter(([m]) => n(m) > 0).map(([m, h]) => `<span class="count">${h}${n(m)}</span>`).join("")
}
const curOf = (phases) => { const i = phases.findIndex((p) => p.s !== "done"); return i < 0 ? phases.length - 1 : i }

function mountStrip(host, opt) {
  const sc = SCENES[opt.scene]
  const st = { sel: 0, open: opt.open ?? false, menu: opt.menu ?? false, row: undefined }
  host.classList.add("ws")
  let width = 0

  function view() {
    const l = sc.lanes?.[st.sel]
    const phases = l?.phases ?? sc.phases
    const cur = curOf(phases)
    const name = sc.ask ? "返事を待っています" : l?.m === "done" ? "マージ済み" : l?.m === "stopped" ? `${phases[cur].name}で止めた` : phases[cur].name
    return { l, phases, cur, name, cmd: sc.ask || (l && l.m !== "run") ? undefined : (l?.cmd ?? sc.cmd) }
  }
  const nowHtml = (v) => (sc.ask ? `<span class="now">${sc.ask}</span>` : v.cmd ? `<span class="now" title="${esc(v.cmd.head + v.cmd.tail)}"><span class="kind">${ICON[v.cmd.kind]}</span><span class="tgt"><span class="h">${esc(v.cmd.head)}</span><span class="t">${esc(v.cmd.tail)}</span></span><span class="sec num">${v.cmd.sec}</span></span>` : v.l?.m === "stopped" ? '<span class="now">検証が3回とも差し戻し</span>' : "")
  const trackHtml = (v) => `<ol class="track" aria-hidden="true">${v.phases.map((p) => `<li data-s="${sc.ask && p.s === "run" ? "ask" : p.s}" title="${esc(p.name)}"></li>`).join("")}</ol>`
  const stepsHtml = (phone) => `<button type="button" class="steps" data-act="steps" aria-expanded="${st.open}" aria-label="手順">${phone ? "" : "手順"}${ICON.chev}</button>`
  const pick = (v, mode, max) => {
    const others = sc.lanes.filter((x) => x !== v.l)
    const inner = others.length === 0 ? "" : mode === "plain" ? `<span class="count">+${others.length}</span>` : mode === "marks" ? `<span class="marks">${others.map(otherMark).join("")}</span>` : `<span class="marks">${countsHtml(others)}</span>`
    return `<button type="button" class="pick" data-act="menu" aria-expanded="${st.menu}" aria-label="レーンを選ぶ">${idHtml(v.l.id, max)}${inner}${ICON.chev}</button>`
  }
  const chips = (v, shown, max, phone, plain) => {
    const hidden = sc.lanes.filter((l) => !shown.includes(l))
    return `<span class="chips" role="tablist" aria-label="レーン">${shown.map((l) => {
      const sel = l === v.l
      return `<button type="button" role="tab" class="chip" aria-selected="${sel}" data-act="lane" data-i="${sc.lanes.indexOf(l)}" title="${esc(l.title)}">${sel ? mk(l.m) : otherMark(l)}${idHtml(l.id, max)}${sel && l.m === "run" ? `<span class="pos">${l.cur + 1}/${l.phases.length}</span>` : ""}</button>`
    }).join("")}${hidden.length > 0 ? `<button type="button" class="chip more" data-act="menu" aria-expanded="${st.menu}">${plain ? `ほか ${hidden.length}` : `${phone ? "" : "ほか"}<span class="marks">${phone && hidden.length < 3 ? hidden.map(otherMark).join("") : countsHtml(hidden)}</span>`}</button>` : ""}</span>${sc.lanes.length === 1 && !phone ? `<span class="lane-title cut">${esc(v.l.title)}</span>` : ""}`
  }

  function pillHtml(v, how) {
    const phone = width < 300
    const two = opt.pill === "b" || width < 560
    const state = sc.ask ? "ask" : (v.l?.m ?? "run")
    const pos = v.l && opt.pill === "b" ? "" : `<span class="num">${v.cur + 1}/${v.phases.length}</span>`
    const eta = sc.eta && !phone && width >= 440 ? `<span>${sc.eta}</span>` : ""
    const el = `<span>経過 <span class="num">${sc.el}</span></span>`
    const name = `<span class="name cut" ${sc.ask ? "data-ask" : ""} title="${esc(v.name)}">${esc(v.name)}</span>`
    const now = nowHtml(v)
    const sep = '<span class="sep"></span>'
    if (!two) {
      return `<section class="pill" data-form="one"><span class="l1">${mk(state)}${v.l ? pick(v, how.mode, how.max) + sep : ""}${name}</span><span class="l2">${now && !how.noNow ? sep + now : ""}</span><span class="nums">${pos}${eta}${el}</span>${stepsHtml(false)}${trackHtml(v)}</section>`
    }
    const laneHtml = v.l ? (opt.pill === "b" ? chips(v, how.shown, how.max, phone, how.plain) :pick(v, how.mode, how.max)) : ""
    if (phone) {
      return v.l
        ? `<section class="pill" data-form="two" data-size="phone"><span class="l1">${laneHtml}${opt.pill === "a" ? pos : ""}</span><span class="l2">${name}</span>${stepsHtml(true)}${trackHtml(v)}</section>`
        : `<section class="pill" data-form="two" data-size="phone"><span class="l1">${name}</span><span class="l2">${mk(state)}${pos}<span style="color:var(--ink-quiet)">${sc.ask ?? el}</span></span>${stepsHtml(true)}${trackHtml(v)}</section>`
    }
    return v.l
      ? `<section class="pill" data-form="two"><span class="l1">${laneHtml}</span><span class="nums">${pos}${eta}</span><span class="l2">${sc.ask || opt.pill === "a" ? mk(state) : ""}${name}${now && !how.noNow ? sep + now : ""}</span><span class="nums b">${el}</span>${stepsHtml(false)}${trackHtml(v)}</section>`
      : `<section class="pill" data-form="two"><span class="l1">${mk(state)}${name}</span><span class="nums">${pos}${eta}</span><span class="l2 indent">${now}</span><span class="nums b">${el}</span>${stepsHtml(false)}${trackHtml(v)}</section>`
  }

  /* ---------- 面 ---------- */
  const agentHtml = (a) => `<span class="agent" title="${esc(a.type)}"><span>${esc(a.role)}</span><span class="md">${a.model}</span></span>`
  const crewHtml = (p) => (p.agents.length < 2 ? "" : `<div class="crew">${p.agents.map((a) => `<button type="button" aria-pressed="${a.state === "run"}">${mk(a.state)}${esc(a.role)}<span style="color:${a.dur === "差し戻し" ? "var(--warn)" : "var(--ink-quiet)"}">${a.dur}</span></button>`).join("")}</div>`)
  const handHtml = (p, v) => {
    const last = p.agents.at(-1)
    if (!last) return ""
    const live = p.s === "run" && v.cmd ? `<li data-live><span class="at">12:44:02</span><span class="w">${v.cmd.kind === "run" ? "Bash" : "Edit"} ${esc(v.cmd.head + v.cmd.tail)}</span><span>${v.cmd.sec}</span></li>` : ""
    return `<ol class="hand">${HAND.map(([t, w, d]) => `<li><span class="at">${t}</span><span class="w">${esc(w)}</span><span>${d}</span></li>`).join("")}${live}</ol>${last.steps > 4 ? `<button type="button" class="link">手順 ${last.steps}件をすべて見る</button>` : ""}`
  }
  const total = (ps) => { let s = 0; for (const p of ps) { const m = /(?:(\d+)時間)?(\d+)分(?:(\d+)秒)?/.exec(p.dur); if (m) s += Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0) } return s >= 3600 ? `${Math.floor(s / 3600)}時間${Math.floor((s % 3600) / 60)}分` : `${Math.floor(s / 60)}分${String(s % 60).padStart(2, "0")}秒` }
  const boards = {
    v(v) {
      const { phases, cur } = v
      const done = phases.filter((p) => p.s === "done")
      const next = phases.slice(cur + 1)
      const row = (p, i) => {
        const open = st.row === i
        const a = p.agents.at(-1)
        const tag = a ? "button" : "div"
        return `<li class="v-item"><${tag} class="v-row" data-s="${p.s}" ${a ? `type="button" data-act="row" data-i="${i}" aria-expanded="${open}"` : ""}>${mk(p.s === "done" ? "done" : p.s)}<span class="nm cut">${esc(p.name)}${a ? ` <span class="by">${esc(a.role === p.name ? "" : a.role)}</span>` : ""}</span><span class="num" style="color:var(--ink-quiet)">${p.dur}</span></${tag}>${open ? `<div class="v-body">${handHtml(p, v)}</div>` : ""}</li>`
      }
      const fold = done.length >= 4 && st.row !== "done"
      const doneHtml = fold ? `<li class="v-item"><button type="button" class="v-row" data-s="done" data-act="row" data-i="done">${mk("done")}<span class="nm">済んだ ${done.length} フェーズ</span><span class="num" style="color:var(--ink-quiet)">${total(done)}</span></button></li>` : done.map((p) => row(p, phases.indexOf(p))).join("")
      const p = phases[cur]
      const nowRow = p.s === "done" ? "" : `<li class="v-item v-now"><div class="v-row" data-s="${p.s}">${mk(sc.ask ? "ask" : p.s)}<span class="nm">${esc(p.name)}</span><span class="num">${p.dur}</span></div><div class="v-body">${crewHtml(p) || (p.agents[0] ? agentHtml(p.agents[0]) : "")}${handHtml(p, v)}</div></li>`
      return `<ol class="v-list">${doneHtml}${nowRow}${next.map((q, i) => row(q, cur + 1 + i)).join("")}</ol>`
    },
    t(v) {
      const { phases, cur } = v
      const done = phases.filter((p) => p.s === "done")
      const next = phases.slice(cur + 1)
      const p = phases[cur]
      const narrow = width < 560
      const doneList = narrow || done.length > 5 ? "" : `<ol>${done.map((q) => `<li><span>${esc(q.name)}</span><span class="num" style="color:var(--ink-quiet)">${q.dur}</span></li>`).join("")}</ol>`
      return `<div class="tri"><div class="side"><h4>済んだ ${done.length}<span class="num">${done.length === 1 && !narrow ? "" : total(done)}</span></h4>${doneList}</div>
        <div class="mid"><div class="ttl"><b>${esc(p.s === "done" ? "マージ済み" : p.name)}</b><span class="num">${p.dur}</span></div>${crewHtml(p) || (p.agents[0] ? agentHtml(p.agents[0]) : "")}${handHtml(p, v)}</div>
        <div class="side next"><h4>このあと ${next.length}</h4><ol>${next.map((q, i) => `<li><span class="num">${cur + 2 + i}</span><span>${esc(q.name)}</span></li>`).join("")}</ol></div></div>`
    },
    h(v) {
      const { phases, cur } = v
      const done = phases.filter((p) => p.s === "done")
      const next = phases.slice(cur + 1)
      const p = phases[cur]
      const cell = (s, n, name, sub) => `<div class="h-cell" data-s="${s}"><span class="ln">${"<i></i>".repeat(n)}</span><span class="nm">${name}</span><span class="num">${sub}</span></div>`
      const cols = [done.length > 0 && "minmax(6.5em, .7fr)", "minmax(max-content, 1.5fr)", next.length > 0 && "minmax(max-content, 1fr)", next.length > 1 && "minmax(5em, .7fr)"].filter(Boolean).join(" ")
      return `<div class="h-row" style="grid-template-columns:${cols}">${done.length ? cell("done", done.length, done.length === 1 ? esc(done[0].name) : `済んだ ${done.length}`, total(done)) : ""}${p.s === "done" ? "" : cell("run", 1, esc(p.name), p.dur)}${next.length ? cell("next", 1, `次: ${esc(next[0].name)}`, "") : ""}${next.length > 1 ? cell("next", next.length - 1, `ほか ${next.length - 1}`, "") : ""}</div><div class="h-hand">${crewHtml(p) || (p.agents[0] ? agentHtml(p.agents[0]) : "")}${handHtml(p, v)}</div>`
    },
  }
  const laneRow = (l, i, act = "lane") => `<button type="button" class="lane-row" data-act="${act}" data-i="${i}" data-m="${l.m}" ${i === st.sel ? 'aria-current="true"' : ""}>${mk(l.m)}${idHtml(l.id, 12)}<span class="ti cut">${esc(l.title)}</span><span class="ph cut">${l.m === "done" ? "マージ済み" : l.m === "stopped" ? `${esc(l.phases[l.cur].name)}で止めた` : esc(l.phases[l.cur].name)}</span><span class="ps num">${l.m === "done" ? "" : `${l.cur + 1}/${l.phases.length}`}</span></button>`
  function panelHtml(v) {
    const body = boards[opt.board](v)
    if (!v.l) return `<div class="panel" tabindex="-1" role="dialog" aria-label="依頼の手順">${body}<p class="foot"><span><kbd>↑↓</kbd> フェーズ</span><span><kbd>Esc</kbd> 閉じる</span></p></div>`
    const done = sc.lanes.filter((l) => l.m === "done").length
    return `<div class="panel" tabindex="-1" role="dialog" aria-label="依頼の手順">${sc.lanes.map((l, i) => (i === st.sel ? `<div class="lane-open"><p class="lane-head">${idHtml(l.id, width < 420 ? 12 : 34)}<span class="ti">${esc(l.title)}</span></p>${body}</div>` : laneRow(l, i))).join("")}<p class="main-line">${mk("done")}<span>着手</span><span aria-hidden="true">→</span>${mk("run")}<b>レーン ${sc.lanes.length}本</b><span>決着 ${done}</span><span aria-hidden="true">→</span>${mk("next")}<span>まとめ</span></p><p class="foot"><span><kbd>↑↓</kbd> 開くレーン</span><span><kbd>Esc</kbd> 閉じる</span></p></div>`
  }

  function draw() {
    const v = view()
    const fits = (how) => {
      host.innerHTML = pillHtml(v, how)
      const l1 = host.querySelector(".l1")
      const box = l1.getBoundingClientRect()
      const name = host.querySelector(".name")
      const over = name.scrollWidth > name.clientWidth + 1 || [...l1.children].filter((c) => !c.matches(".lane-title")).some((c) => c.getBoundingClientRect().right > box.right + 0.5) || [...l1.querySelectorAll(".chips > *")].some((c) => c.getBoundingClientRect().right > box.right + 0.5)
      const tgt = host.querySelector(".l2 .tgt")
      return !over && host.firstChild.scrollWidth <= host.firstChild.clientWidth + 1 && (how.noNow || !tgt || tgt.getBoundingClientRect().width >= 84)
    }
    /* いまの手順は 84px より狭くなるなら出さない（1〜2字の断片にしない。手順の面で読める） */
    if (v.l && opt.pill === "b") {
      const order = [...sc.lanes].filter((l) => l !== v.l).sort((x, y) => ({ run: 0, stopped: 1, done: 2 })[x.m] - { run: 0, stopped: 1, done: 2 }[y.m])
      const max = width < 300 ? 9 : 14
      const keep = (n) => { const s = new Set([v.l, ...order.slice(0, n)]); return sc.lanes.filter((l) => s.has(l)) }
      const tries = [false, true].flatMap((noNow) => [...order.map((_, i) => ({ shown: keep(order.length - i), max, noNow })), { shown: keep(0), max, noNow }])
      for (const how of [...tries, { shown: keep(0), max, noNow: true, plain: true }]) if (fits(how)) break
    } else if (v.l) {
      const tries = [{ mode: "marks", max: 40 }, { mode: "counts", max: 40 }, { mode: "counts", max: 14 }, { mode: "marks", max: 14, noNow: true }, { mode: "counts", max: 14, noNow: true }, { mode: "counts", max: 9, noNow: true }, ...(width < 300 ? [{ mode: "plain", max: 9, noNow: true }] : [])]
      for (const how of tries) if (fits(how)) break
    } else if (!fits({})) fits({ noNow: true })
    if (st.menu && sc.lanes) host.insertAdjacentHTML("beforeend", `<div class="menu">${sc.lanes.map((l, i) => laneRow(l, i)).join("")}</div>`)
    if (st.open) host.insertAdjacentHTML("beforeend", panelHtml(v))
  }

  host.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]")
    if (!b) return
    const i = b.dataset.i
    if (b.dataset.act === "steps") { st.open = !st.open; st.menu = false }
    if (b.dataset.act === "menu") { st.menu = !st.menu; st.open = false }
    if (b.dataset.act === "lane") { st.sel = Number(i); st.menu = false; st.row = undefined }
    if (b.dataset.act === "row") { const n = i === "done" ? i : Number(i); st.row = st.row === n ? undefined : n }
    draw()
    host.querySelector(`[data-act="${b.dataset.act}"]${i === undefined ? "" : `[data-i="${i}"]`}`)?.focus({ preventScroll: true })
  })
  host.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { st.open = false; st.menu = false; draw(); host.querySelector('[data-act="steps"]').focus() }
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && sc.lanes && st.open) {
      e.preventDefault()
      st.sel = Math.max(0, Math.min(sc.lanes.length - 1, st.sel + (e.key === "ArrowDown" ? 1 : -1)))
      draw()
      host.querySelector(".panel").focus({ preventScroll: true })
    }
  })
  new ResizeObserver(([entry]) => {
    const w = Math.round(entry.contentRect.width)
    if (w !== width) { width = w; draw() }
  }).observe(host)
}
