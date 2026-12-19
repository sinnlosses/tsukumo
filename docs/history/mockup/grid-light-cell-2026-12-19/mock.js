// 格子の畳んだマスを軽い表示にする3案の見本。`mock.html?option=card|stage|list` で切り替える。
// 部屋・依頼・セリフ・フェーズはすべて架空（now.jpg に写した疑似の部屋4つと同じ状態に合わせた）。
// 立ち絵と背景は同梱のパック（characters/）を読む。

const CHARACTERS = "../../../../characters"

const ROOMS = [
  {
    name: "部屋 2", worktree: "tsukumo-2", status: "working", statusLabel: "作業中", mark: "…",
    character: "shirasuzu", speaker: "白鈴", expression: "thinking", background: true,
    request: "集計の関数とスクリプトを足したい（架空の依頼）",
    phases: 4, current: 2, phase: "集計の関数とスクリプトを足す", time: "経過 12秒・あと1〜2分",
    speech: "テストを回していますの。1分ほどで結果が出ます。",
    latest: { label: "1/4 今の形を調べる", text: "架空の数は1か所で数えていた。" },
  },
  {
    name: "部屋 3", worktree: "tsukumo-3", status: "awaiting-answer", statusLabel: "答え待ち", mark: "●",
    character: "andon", speaker: "行灯", expression: "serious", background: true,
    request: "形をどちらに揃えるか決めたい（架空の依頼）",
    phases: 3, current: 2, phase: "揃える形を決める", time: "待って 0:05",
    speech: "質問は2つです。おすすめは新しい形。",
    ask: { label: "質問 1/2", text: "架空の質問：どちらの形に揃える？" },
  },
  {
    name: "部屋 4", worktree: "tsukumo-4", status: "working", statusLabel: "作業中", mark: "…",
    character: "kureha", speaker: "くれは", expression: "default", background: false,
    request: "ID の変換を両方の形に対応させたい（架空の依頼）",
    phases: 3, current: 2, phase: "ID の変換を両方の形に対応させる", time: "経過 5秒・あと1〜2分",
    speech: "まず今の形を見てくるね。",
    latest: { label: "1/3 今の形を調べる", text: "架空の ID は toId の1か所で変換していて、呼ぶ側は2か所だった。" },
  },
  {
    name: "部屋 5", worktree: "tsukumo-5", status: "done", statusLabel: "完了", mark: "✓",
    character: "karakasa", speaker: "唐傘", expression: "proud", background: true,
    request: "「失敗」を確かめたい（架空の依頼）",
    phases: 1, current: 2, phase: "できました", time: "所要 9秒",
    speech: "できました。前の依頼の手順に、失敗した1件が残ります。",
    latest: { label: "最終レポート", text: "「失敗」を確かめる場面を開いた。" },
  },
]

const option = new URLSearchParams(location.search).get("option") ?? "card"
document.body.dataset.option = option

function portrait(room) {
  return `${CHARACTERS}/${room.character}/${room.expression}.png`
}

function ground(room) {
  return room.background ? `background-image: url(${CHARACTERS}/${room.character}/background.png)` : ""
}

function head(room, index, { action = "拡大" } = {}) {
  return `<h2><span class="room-number num">${index + 1}</span><span class="room-status" data-status="${room.status}">${room.statusLabel}</span><span class="room-title">${room.name}<span class="room-place">${room.worktree}</span></span><span class="room-action">元のタブへ</span><span class="room-action">${action}</span></h2>`
}

function track(room) {
  const parts = []
  for (let i = 1; i <= room.phases; i++) {
    const kind = room.status === "done" || i < room.current ? "done" : i === room.current ? (room.status === "awaiting-answer" ? "ask" : "run") : ""
    parts.push(`<i class="${kind}"></i>`)
  }
  return `<span class="progress-track">${parts.join("")}</span>`
}

function progressLine(room) {
  const position = room.status === "done" ? `<span class="done-mark">✓</span>` : `<span class="num">${room.current}/${room.phases}</span>`
  return `<span class="progress-line">${position}<span class="phase">${room.phase}</span><span class="time num">${room.time}</span></span>`
}

function result(room) {
  if (room.ask !== undefined) {
    return `<div class="ask-card"><b>${room.ask.label}</b><div class="ask-row"><span>${room.ask.text}</span><span class="ask-btn">拡大して答える</span></div></div>`
  }
  return `<div class="latest"><b>${room.latest.label}</b>${room.latest.text}</div>`
}

function controller(pads) {
  return `<nav class="grid-controller"><span class="grid-grip">⠿</span>${pads}<span class="grid-hint">番号で拡大・⌥⌥で格子と往復</span><span class="room-grid-reload">再読み込み</span></nav>`
}

function numberPads(selected) {
  return ROOMS.map((room, i) => `<span class="grid-pad num${selected === i ? " on" : ""}" data-status="${room.status}" data-mark="${room.mark}">${i + 1}</span>`).join("")
}

function card(room, index) {
  return `<section class="room card">${head(room, index)}
<div class="card-body">
  <div class="stage" style="${ground(room)}">
    <img class="portrait" src="${portrait(room)}" alt="">
    <p class="bubble"><span class="speaker">${room.speaker}</span>${room.speech}</p>
  </div>
  <div class="paper">
    <div class="request"><b>依頼</b><span>${room.request}</span></div>
    <div class="progress">${track(room)}${progressLine(room)}</div>
    ${result(room)}
  </div>
</div></section>`
}

function stageCell(room, index) {
  const strip = room.ask !== undefined
    ? `<span class="strip-ask"><b>${room.ask.label}</b>${room.ask.text}</span><span class="ask-btn">拡大して答える</span>`
    : `${track(room)}${progressLine(room)}`
  return `<section class="room stage-cell">${head(room, index)}
<div class="stage" style="${ground(room)}">
  <img class="portrait" src="${portrait(room)}" alt="">
  <p class="bubble"><span class="speaker">${room.speaker}</span>${room.speech}</p>
</div>
<div class="strip">${strip}</div></section>`
}

function listRow(room, index, selected) {
  return `<li class="list-row${selected ? " selected" : ""}">
  <img class="face" src="${CHARACTERS}/${room.character}/face.png" alt="">
  <div class="list-main">
    <div class="list-head"><span class="room-number num">${index + 1}</span><span class="list-name">${room.name}<span class="room-place">${room.worktree}</span></span><span class="room-status" data-status="${room.status}">${room.statusLabel}</span></div>
    <div class="progress">${track(room)}${progressLine(room)}</div>
    ${selected ? "" : `<p class="list-speech"><span class="speaker">${room.speaker}</span>${room.speech}</p>`}
  </div>
</li>`
}

// 併用案: 格子（今の iframe のマス）と一覧（案C）を切り替える。部屋の画面は実物の iframe なので、
// `&rooms=<URL>,<URL>,…`（各 URL は encodeURIComponent 済み）で疑似の部屋を渡す。
// 一覧のあいだ、選んでいない部屋の iframe をどう扱うかを `&release=` で選ぶ（計測用）:
//   keep   残したまま非表示にする
//   blank  about:blank へ移す
//   remove 要素ごと外し、格子に戻すときに作り直す
//   reload 切り替えのたびにページを読み直し、その表示に要る iframe だけを作る
// iframe は付け替えると読み直されるので、残す iframe は同じ要素のまま CSS で配置だけを変える（今の格子の「拡大」と同じ）。
function hybrid(root) {
  const params = new URLSearchParams(location.search)
  const urls = (params.get("rooms") ?? "").split(",").filter((url) => url !== "").map(decodeURIComponent)
  const release = params.get("release") ?? "remove"
  const state = { mode: params.get("mode") ?? "grid", selected: Number(params.get("selected") ?? "4") - 1 }

  // `&tabs=1` は「一覧のタブを既定にし、格子は別のタブで開く」形。切り替えの代わりに、タブを開く・閉じるボタンを出す。
  const tabs = params.get("tabs") === "1"
  const switcher = !tabs
    ? `<span class="mode-switch"><button data-mode="grid">格子</button><button data-mode="list">一覧</button></span>`
    : state.mode === "list"
      ? `<button class="tab-switch" data-mode="grid">格子を別のタブで開く ↗</button>`
      : `<button class="tab-switch" data-mode="list">一覧へ戻る（このタブを閉じる）</button>`
  const hint = tabs ? "番号で部屋を開く・⌥⌥で一覧と格子のタブを往復" : "番号で部屋を開く・⌥⌥で格子と一覧を往復"
  const pads = ROOMS.map((room, i) => `<button class="grid-pad num" data-index="${i}" data-status="${room.status}" data-mark="${room.mark}">${i + 1}</button>`).join("")
  root.innerHTML = `<nav class="grid-controller"><span class="grid-grip">⠿</span>${switcher}${pads}<span class="grid-hint">${hint}</span><span class="room-grid-reload">再読み込み</span></nav>
<div class="hybrid">
  <ol class="room-list"></ol>
  <div class="room-grid hybrid-grid">${ROOMS.map((room, i) => `<section class="room hybrid-room" data-index="${i}">${head(room, i, { action: "開く" }).replace(`<span class="room-action">開く</span>`, `<span class="room-action open">開く</span><span class="room-action full">全面に広げる</span>`)}<div class="room-frame">${urls[i] === undefined ? `<div class="frame-placeholder">部屋の画面（iframe）</div>` : ""}</div></section>`).join("")}</div>
</div>`

  function syncFrames() {
    root.querySelectorAll(".hybrid-room").forEach((section, i) => {
      if (urls[i] === undefined) return
      const holder = section.querySelector(".room-frame")
      const frame = holder.querySelector("iframe")
      const wanted = release === "keep" || state.mode === "grid" || i === state.selected
      if (release === "blank") {
        if (frame === null) holder.innerHTML = `<iframe src="${urls[i]}"></iframe>`
        const src = wanted ? urls[i] : "about:blank"
        const current = holder.querySelector("iframe")
        if (current.getAttribute("src") !== src) current.setAttribute("src", src)
        return
      }
      if (wanted && frame === null) holder.innerHTML = `<iframe src="${urls[i]}"></iframe>`
      if (!wanted && frame !== null) frame.remove()
    })
  }

  function apply() {
    document.body.dataset.mode = state.mode
    for (const button of root.querySelectorAll(".mode-switch button")) button.classList.toggle("on", button.dataset.mode === state.mode)
    for (const pad of root.querySelectorAll(".grid-pad")) pad.classList.toggle("on", state.mode === "list" && Number(pad.dataset.index) === state.selected)
    for (const section of root.querySelectorAll(".hybrid-room")) section.classList.toggle("selected", Number(section.dataset.index) === state.selected)
    root.querySelector(".room-list").innerHTML = ROOMS.map((room, i) => listRow(room, i, i === state.selected).replace(`<li class="list-row`, `<li data-index="${i}" class="list-row`)).join("")
    syncFrames()
  }
  root.addEventListener("click", (event) => {
    const target = event.target.closest("[data-mode], .grid-pad, .list-row, .room-action.open")
    if (target === null) return
    if (target.dataset.mode !== undefined) state.mode = target.dataset.mode
    else {
      state.selected = Number((target.dataset.index ?? target.closest(".hybrid-room").dataset.index))
      state.mode = "list"
    }
    if (release === "reload") {
      const next = new URLSearchParams(location.search)
      next.set("mode", state.mode)
      next.set("selected", String(state.selected + 1))
      location.replace(`?${next}`)
      return
    }
    apply()
  })
  apply()
}

const root = document.getElementById("root")
if (option === "hybrid") {
  hybrid(root)
} else if (option === "card") {
  root.innerHTML = `${controller(`<span class="grid-pad on">格子</span>${numberPads()}`)}<div class="room-grid card-grid">${ROOMS.map(card).join("")}</div>`
} else if (option === "stage") {
  root.innerHTML = `${controller(`<span class="grid-pad on">格子</span>${numberPads()}`)}<div class="room-grid stage-grid">${ROOMS.map(stageCell).join("")}</div>`
} else {
  // 選んだ部屋の画面は撮った画（list-room.jpg）。描画のメモリを測るときだけ `&live=<部屋の URL>` で実物の iframe に替える。
  const selected = 3
  const room = ROOMS[selected]
  const live = new URLSearchParams(location.search).get("live")
  const pane = live === null
    ? `<img class="pane-room" src="list-room.jpg" alt="選んだ部屋の画面（疑似の部屋）">`
    : `<iframe class="pane-room" src="${live}" style="border:0"></iframe>`
  root.innerHTML = `${controller(numberPads(selected))}
<div class="list-layout">
  <ol class="room-list">${ROOMS.map((r, i) => listRow(r, i, i === selected)).join("")}</ol>
  <section class="room list-pane">${head(room, selected, { action: "全面に広げる" })}${pane}</section>
</div>`
}
