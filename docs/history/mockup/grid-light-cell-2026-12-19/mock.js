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

const root = document.getElementById("root")
if (option === "card") {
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
