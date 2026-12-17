// 狭い幅の設定のダイアログのナビ — 見本の場面を組み立てる。リポジトリ名・パス・コマンド・セリフはすべて架空。
// 引数の意味は scene.html の先頭の注釈。

const query = new URLSearchParams(location.search)
const nav = query.get("nav") ?? "a"
const scene = query.get("scene") ?? "picked"
const width = query.get("w") ?? (scene === "low" ? "320" : "390")
const searchKind = query.get("search") ?? "s1"
const markKind = query.get("mark") ?? "m1"
const lowKind = query.get("low") ?? "l2"
const stage = document.getElementById("stage")

const VIEW = { 390: [390, 844], 760: [760, 900], 320: [320, 256] }[width]
const low = width === "320"
const wide = width === "760"
const searching = scene === "search"
const dirty = scene === "draft" || scene === "confirm" || query.get("draft") === "1"
const open = scene === "open"

const icon = (name, small = false) => `<svg class="i${small ? " s" : ""}" aria-hidden="true"><use href="#i-${name}"/></svg>`

/* ---------- 題材 ---------- */
const REPOSITORY = "task-board"
const GROUPS = [
  { key: "you", label: "あなた", aside: "全リポジトリ" },
  { key: "repository", label: "このリポジトリ", aside: REPOSITORY },
]
const FACES = [
  { key: "look", label: "見た目", icon: "palette", group: "you", count: 0 },
  { key: "session-default", label: "新しいセッション", icon: "sliders", group: "you", count: 0 },
  { key: "reveal", label: "演出", icon: "sparkles", group: "you", count: 1 },
  { key: "launch-skill", label: "タスクの実行", icon: "play", group: "you", count: 1 },
  { key: "workflow", label: "ワークフロー", icon: "flow", group: "repository", count: 0 },
]
const isDirty = (face) => face.key === "workflow" && dirty
/** 選んでいるページ。未保存の下書きの場面はワークフロー、ほかは演出。 */
const selected = FACES.find((f) => f.key === (query.get("page") ?? (dirty ? "workflow" : "reveal")))
/** D の2段の1段目（一覧）を出す場面。 */
const dList = nav === "d" && (open || searching || scene === "confirm")

/* ---------- 印 ---------- */
const marksOf = (face) =>
  `${isDirty(face) ? '<span class="dirty" title="未保存の変更がある"></span>' : ""}${face.count > 0 ? `<span class="count" title="既定と違う項目が ${face.count} 件ある">${face.count}</span>` : ""}`
/** 札に出す、ほかのページの印の要約（m1 だけ）。未保存の点を先に、既定と違う件数は合計。 */
const othersOf = (face) => {
  if (markKind !== "m1") return ""
  const rest = FACES.filter((f) => f !== face)
  const total = rest.reduce((sum, f) => sum + f.count, 0)
  const anyDirty = rest.some(isDirty)
  if (total === 0 && !anyDirty) return ""
  return `<span class="others" title="ほかのページの印">ほか${anyDirty ? '<span class="dirty"></span>' : ""}${total > 0 ? `<span class="count">${total}</span>` : ""}</span>`
}
const pickerMarks = (face) => (markKind === "m1" ? `<span class="marks">${marksOf(face)}</span>${othersOf(face)}` : "")

/* ---------- 一覧の行（今のナビの行と同じ印） ---------- */
const listItems = ({ role = "option", chevron = false } = {}) =>
  GROUPS.map((group) => {
    const items = FACES.filter((f) => f.group === group.key)
      .map((face) => {
        const on = face === selected && !(nav === "d")
        const state = role === "option" ? `aria-selected="${on}"` : on ? 'aria-current="page"' : ""
        return `<button class="item" type="button" role="${role}" ${state} ${on ? 'data-probe="selected"' : ""}>${icon(face.icon)}<span>${face.label}</span><span class="grow"></span><span class="marks">${marksOf(face)}</span>${chevron ? `<span class="go">${icon("chev-right", true)}</span>` : ""}</button>`
      })
      .join("")
    return `<p class="group-label"><span>${group.label}</span><span>${group.aside}</span></p>${items}`
  }).join("")
const firstNote = (cls = "item foot") => `<button class="${cls}" type="button">${icon("rotate", true)}<span>初回の説明をもう一度出す</span></button>`
const listFoot = () => (markKind === "m1" || nav === "d" ? firstNote() : "")

/* ---------- 探す欄 ---------- */
const searchField = () =>
  searching
    ? `<div class="search typing" data-probe="search">${icon("search", true)}<span class="ph">演出</span><span class="caret"></span><span class="clear">${icon("x", true)}</span></div>`
    : `<div class="search" data-probe="search">${icon("search", true)}<span class="ph">設定を探す</span></div>`

/* ---------- 引き金（案A） ---------- */
const picker = (face) =>
  `<button class="picker" type="button" aria-haspopup="listbox" aria-expanded="${open}" data-probe="selected">${icon(face.icon)}<span class="where">${GROUPS.find((g) => g.key === face.group).label} ›</span><span class="name">${face.label}</span>${pickerMarks(face)}<span class="grow"></span><span class="chev">${icon(open ? "chev-up" : "chev-down", true)}</span></button>`

/* ---------- 頭 ---------- */
const head = () => {
  if (nav === "d" && !dList) {
    return `<header class="head"><button class="back" type="button">${icon("chev-left")}<span>設定</span></button><h1 data-probe="selected">${selected.label}</h1><span class="marks">${marksOf(selected)}</span><span class="grow"></span><button class="icon-btn" type="button" aria-label="閉じる（Esc）">${icon("x")}</button></header>`
  }
  // 背の低い窓で札を留める形（l2）は、探す欄を頭の虫眼鏡に寄せる。
  const s2 = nav !== "d" && (searchKind === "s2" || (low && lowKind === "l2"))
  if (s2 && searching) {
    return `<header class="head"><div class="head-search">${searchField()}</div><button class="icon-btn" type="button" aria-label="閉じる（Esc）">${icon("x")}</button></header>`
  }
  return `<header class="head">${icon("gear")}<h1>設定</h1><span class="grow"></span>${s2 ? `<button class="icon-btn" type="button" aria-label="設定を探す" data-probe="search">${icon("search")}</button>` : ""}<button class="icon-btn" type="button" aria-label="閉じる（Esc）">${icon("x")}</button></header>`
}

/* ---------- 面 ---------- */
const FACE_BODY = {
  reveal: () => `
    <h2 class="face-title">演出</h2>
    <div class="store"><span class="chip">あなた</span><span>保存先</span><span class="mono">~/.tsukumo/state.json</span></div>
    <div class="preview"><span class="avatar" aria-hidden="true"></span><span class="bubble">読み終わったよ。続きはこっちで見ておくね。</span></div>
    <div class="fgroup"><div class="fgroup-head"><b>書き上げる</b><span>レポートとセリフを出すとき</span></div>
      <div class="field"><b>書き上げる速さ</b><p>レポートとセリフを書き上げる演出の速さ</p><div class="seg"><span>標準</span><span class="on">速い</span><span>切る</span></div></div>
      <div class="field"><b>待ちの一言</b><p>長く待つときに立ち絵が話す間隔</p><div class="seg"><span>1分</span><span class="on">2分</span><span>出さない</span></div></div>
    </div>
    <div class="fgroup"><div class="fgroup-head"><b>動き</b><span>立ち絵とエフェクト</span></div>
      <div class="field"><b>立ち絵の揺れ</b><p>話しているあいだ立ち絵を小さく揺らす</p><div class="seg"><span class="on">揺らす</span><span>止める</span></div></div>
    </div>`,
  workflow: () => `
    <h2 class="face-title">ワークフロー</h2>
    <div class="store"><span class="chip repo">このリポジトリ</span><span>保存先</span><span class="mono">.tw/config.toml</span></div>
    <div class="fgroup"><div class="fgroup-head"><b>進め方</b><span>着手から送るまで、どのフェーズで進めるか</span></div>
      <div class="field"><b>流れ</b><p>どのワークフロースクリプトでフェーズを進めるか</p><div class="select"><span>難しさで分ける</span>${icon("chev-down", true)}</div></div>
      <div class="field"><b>並行のレーン</b><p>同時に進めるタスクの上限</p><div class="seg"><span>1</span><span class="on">2</span><span>3</span></div></div>
    </div>
    <div class="fgroup"><div class="fgroup-head"><b>計画と振り返りの材料</b><span>集計のコマンド。無効にするときは「なし」</span></div>
      <div class="field"><b>hook の集計</b><div class="input">node scripts/hook-tally.ts --days 30</div></div>
      <div class="field"><b>プロジェクトの集計</b><div class="input${dirty ? " changed" : ""}">${dirty ? "node scripts/weekly.ts" : "なし"}</div></div>
    </div>`,
  look: () => `
    <h2 class="face-title">見た目</h2>
    <div class="store"><span class="chip">あなた</span><span>保存先</span><span class="mono">~/.tsukumo/state.json</span></div>
    <div class="fgroup"><div class="fgroup-head"><b>色</b></div>
      <div class="field"><b>差し色</b><div class="seg"><span class="on">キャラクター</span><span>落ち着き</span></div></div>
    </div>
    ${markKind === "m2" ? `<div class="fgroup"><div class="fgroup-head"><b>はじめての案内</b></div><div class="field">${firstNote("btn")}</div></div>` : ""}`,
}
const results = () => `
  <h2 class="results-head">「演出」で探した結果</h2>
  <a class="result first"><b>書き上げる速さ</b><span>演出 — レポートとセリフを書き上げる<mark>演出</mark>の速さ</span></a>
  <a class="result"><b>立ち絵の揺れ</b><span><mark>演出</mark> › 動き — 話しているあいだ立ち絵を小さく揺らす</span></a>`
const foot = (face) =>
  face.key === "workflow"
    ? `<div class="face-foot">${dirty ? '<span class="note"><span class="dirty"></span><span>未保存 1件</span></span>' : ""}<button class="btn" type="button"${dirty ? "" : " disabled"}>やめる</button><button class="btn primary" type="button">保存</button></div>`
    : `<div class="face-foot"><button class="btn" type="button"${face.count === 0 ? " disabled" : ""}>このページを既定に戻す（${face.count}件）</button></div>`
/** 探している最中は面の代わりに結果を出す（今の形と同じ）。s3 と D は一覧の中に結果を出すので面はそのまま。 */
const face = (f) => {
  const resultsInFace = searching && !(nav === "a" && searchKind === "s3") && nav !== "d"
  return `<section class="face" aria-label="${resultsInFace ? "探した結果" : f.label}"><div class="face-scroll" id="face-scroll">${resultsInFace ? results() : FACE_BODY[f.key]()}</div>${resultsInFace ? "" : foot(f)}</section>`
}

/* ---------- 案ごとのナビ ---------- */
const navA = () => {
  if (wide && searchKind === "s1") return `<div class="bar row">${picker(selected)}${searchField()}</div>`
  if (low) {
    if (lowKind === "l2") return `<div class="bar sticky">${picker(selected)}</div>`
    return `<div class="bar">${searchField()}${picker(selected)}</div>`
  }
  return `<div class="bar">${searchKind === "s1" ? searchField() : ""}${picker(selected)}</div>`
}
const listboxA = () => {
  if (!(nav === "a" && (open || (searching && searchKind === "s3")))) return ""
  const inner = searching ? `${searchField()}<div style="padding:4px 6px 2px">${results()}</div>` : `${searchKind === "s3" ? `${searchField()}` : ""}${listItems()}${listFoot()}`
  return `<div class="listbox" role="listbox" aria-label="設定のページ" id="listbox">${inner}</div>`
}
const navB = () => {
  const sticky = low && lowKind === "l2" ? " sticky" : ""
  return `<div class="fold bar-like${sticky}"${sticky ? ' style="position:sticky;top:0;z-index:2"' : ""}>${searchKind === "s1" && !(low && lowKind === "l2") ? searchField() : ""}
    <button class="fold-head" type="button" aria-expanded="${open}" data-probe="selected">${icon(selected.icon)}<span class="where">${GROUPS.find((g) => g.key === selected.group).label} ›</span><span class="name">${selected.label}</span>${pickerMarks(selected)}<span class="grow"></span>${icon(open ? "chev-up" : "chev-down", true)}</button>
    ${open ? `<div class="fold-body" role="list">${listItems({ role: "button" })}${listFoot()}</div>` : ""}
  </div>`
}
const navC = () => {
  const tabs = GROUPS.map((group, gi) => {
    const label = gi > 0 ? `<span class="tab-group">${group.aside}</span>` : ""
    return label + FACES.filter((f) => f.group === group.key)
      .map((f) => `<button class="tab" type="button" role="tab" aria-selected="${f === selected}" ${f === selected ? 'data-probe="selected"' : ""}>${icon(f.icon, true)}<span>${f.label}</span><span class="marks">${marksOf(f)}</span></button>`)
      .join("")
  }).join("")
  const foot = markKind === "m1" ? `<button class="tab" type="button">${icon("rotate", true)}<span>初回の説明</span></button>` : ""
  const sticky = low && lowKind === "l2" ? ' style="position:sticky;top:0;z-index:2"' : ""
  return `<div class="tabs-wrap"${sticky}>${searchKind === "s1" && !(low && lowKind === "l2") ? searchField() : ""}<div class="tabs" role="tablist" aria-label="設定のページ" id="tabs">${tabs}${foot}</div></div>`
}
const dListBody = () => `
  <div class="bar">${searchField()}</div>
  <section class="face" aria-label="${searching ? "探した結果" : "設定のページ"}"><div class="face-scroll" id="face-scroll" style="padding:8px 10px">${searching ? `<div style="padding:8px 6px">${results()}</div>` : `${listItems({ role: "button", chevron: true })}${listFoot()}`}</div></section>`

/* ---------- 未保存の確認 ---------- */
const confirm = () =>
  scene === "confirm"
    ? `<div class="confirm"><div class="confirm-box" role="alertdialog" aria-label="未保存の変更"><b>ワークフローの変更が保存されていない</b><p>.tw/config.toml へまだ書いていない変更が 1 件ある。</p><div class="acts"><button class="btn" type="button">捨てて移る</button><button class="btn primary" type="button">保存して移る</button></div></div></div>`
    : ""

/* ---------- 組み立て ---------- */
const [vw, vh] = VIEW
const dw = Math.min(880, vw - 32)
const dh = Math.min(720, Math.round(vh * 0.92 * 100) / 100)
/** 背の低い窓は頭の下を1つの窓にして転がす（面の足も一緒に転がる）。l2 は札だけをその窓の上端に留める。 */
const oneWindow = low
const scrollToFace = low && lowKind === "l1" && nav !== "d"
let mainHtml
if (nav === "d") {
  mainHtml = dList ? dListBody() : face(selected)
} else {
  const navHtml = { a: navA, b: navB, c: navC }[nav]()
  mainHtml = `${navHtml}${face(selected)}${nav === "a" ? listboxA() : ""}`
}
stage.dataset.w = width
stage.style.width = `${vw}px`
stage.style.height = `${vh}px`
stage.innerHTML = `<div class="veil"></div>
<div class="dialog" role="dialog" aria-label="設定" id="dialog" style="left:${(vw - dw) / 2}px;top:${(vh - dh) / 2}px;width:${dw}px;height:${dh}px">
  ${head()}
  <div class="main${oneWindow ? " one-window" : ""}" id="main">${mainHtml}</div>
  ${confirm()}
</div>`

/* 開いた一覧は引き金の真下に、ダイアログの左右の余白をそろえて重ねる。 */
const box = document.getElementById("listbox")
if (box) {
  const trigger = searchKind === "s3" && searching ? document.querySelector(".bar") : document.querySelector(".picker")
  const main = document.getElementById("main").getBoundingClientRect()
  const t = trigger.getBoundingClientRect()
  box.style.left = `${t.left - main.left}px`
  box.style.width = `${wide ? 320 : t.width}px`
  box.style.top = `${t.bottom - main.top + 6}px`
}
/* タブの列は選んだタブが見えるところまで転がす（scrollIntoView の inline: nearest と同じ寄せ方）。 */
const tabs = document.getElementById("tabs")
if (tabs) {
  const tab = tabs.querySelector('[aria-selected="true"]')
  const over = tab.offsetLeft + tab.offsetWidth + 36 - (tabs.scrollLeft + tabs.clientWidth)
  if (over > 0) tabs.scrollLeft += over
  tabs.classList.toggle("at-start", tabs.scrollLeft === 0)
}
/* 1つの窓で転がす形は、ページを選ぶと面が窓の上端へ来る（今の scrollIntoView の振る舞い）。 */
if (scrollToFace) {
  const main = document.getElementById("main")
  const faceEl = main.querySelector(".face")
  main.scrollTop = faceEl.offsetTop
}
