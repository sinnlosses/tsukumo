// 目標の分解と並行の実行 — 見本の場面を組み立てる。値と会話はすべて架空。
// ?scene=plan|run|board|ask|result  推奨の配置（board は run の「手順」を開いた表示）
// ?scene=stream                     代替の配置（進行表を流れの中に置く）
// ?scene=lead|lane-run|lane-ask|lane-done  格子が統括する方式で、マスに入る部屋

const query = new URLSearchParams(location.search)
const scene = query.get("scene") ?? "plan"
const stage = document.getElementById("stage")

const icon = (name, small = false) =>
  `<svg class="i${small ? " s" : ""}" aria-hidden="true"><use href="#i-${name}"/></svg>`

const TASKS = {
  "T-331": { title: "検索の索引を再構築する", model: "sonnet", level: 2 },
  "T-332": { title: "検索語の表記を統一する", model: "haiku", level: 1 },
  "T-336": { title: "結果の並び順を調整する", model: "sonnet", level: 2 },
  "T-333": { title: "絞り込みのチップを追加する", model: "sonnet", level: 2 },
  "T-334": { title: "検索の履歴を表示する", model: "haiku", level: 1 },
  "T-335": { title: "絞り込みの条件を保存する", model: "opus", level: 3 },
}

/* ---------- 左の列: やり取りの一覧 ---------- */
const outline = (count, rows) => `
<nav class="outline" aria-label="やり取り">
  <div class="outline-tabs" role="tablist">
    <span class="outline-tab" role="tab" aria-selected="true">やり取り <span class="num">${count}</span></span>
    <span class="outline-tab" role="tab" aria-selected="false">セッション <span class="num">1</span></span>
    <button class="outline-fold" type="button" aria-label="やり取りの一覧を畳む">${icon("chev-up")}</button>
  </div>
  <div class="turns">${rows.join("")}</div>
</nav>`
const turn = (title, current) =>
  `<div class="turn${current ? " cur" : ""}"><span class="mk">${current ? "" : icon("check", true)}</span><span class="t">${title}</span></div>`
const turnSub = (title, current) =>
  `<div class="turn-sub${current ? " cur" : ""}">${current ? '<span class="k">最終</span>' : ""}<span class="t">${title}</span></div>`

/* ---------- 上端のピル ---------- */
const pill = ({ state, head, now, position, timeLabel, time, steps, alert, track, open }) => `
<div class="pill" data-region="main">
  <span class="state ${state}">${state === "done" ? icon("check") : ""}</span>
  <span class="head">${head}</span>
  ${now ? `<span class="sep"></span><span class="now">${now}</span>` : ""}
  <span class="gap"></span>
  ${position ? `<span class="meta num">${position}</span>` : ""}
  <span class="meta">${timeLabel}<span class="num">${time}</span></span>
  <button class="steps" type="button" ${open === undefined ? "" : 'popovertarget="board"'} aria-expanded="${open === true}">${alert ? '<span class="alert"></span>' : ""}手順 ${steps}件 ${icon("chev-down", true)}</button>
  <div class="pill-track">${track.map(([kind, at]) => `<span class="${kind}"${at ? ` style="--at:${at}%"` : ""}></span>`).join("")}</div>
</div>`

/* ---------- 流れの行 ---------- */
const request = (text, at) => `<div class="req"><time>${at}</time><p>${text}</p></div>`
const say = (text, at) => `<div class="say"><p>${text}</p><time>${at}</time></div>`
const voice = (text, at) => `
<div class="voice">
  <p><svg class="tail" viewBox="0 0 21 18" aria-hidden="true"><path class="fill" d="M21 2 L1 1 L13 16.5 L21 16.5 Z"/><path class="edge" d="M19.6 2 L1 1 L13 16.5 L19.6 16.5"/></svg>${text}</p>
  <time>${at}</time>
</div>`
const paperTools = `<span class="paper-tools"><button class="tool" type="button">${icon("download")}HTML で保存</button><i></i><button class="tool" type="button">${icon("expand")}広げる</button></span>`
const interim = (head, time, body, proof = "") => `
<article class="paper interim">
  <div class="interim-head"><span>中間レポート</span><b>${head}</b><span class="tm">所要 <span class="num">${time}</span></span></div>
  <p>${body}</p>
  ${proof}
</article>`

/* ---------- タスクの依存の図 ---------- */
const node = (id, state, stateLabel, meta) => `
<div class="node${state === "held" ? " out" : ""}" data-node="${id}">
  <div class="node-top"><span class="node-id">${id}<span class="node-meta">${meta}</span></span><span class="node-state ${state}">${state === "done" ? icon("check", true) : state === "held" ? icon("pause", true) : ""}${stateLabel}</span></div>
  <div class="node-title">${TASKS[id].title}</div>
</div>`
const graph = (columns) =>
  `<div class="graph" data-graph>${columns.map((column) => `<div class="col">${column.join("")}</div>`).join("")}<svg class="wires" aria-hidden="true"></svg></div>`
const EDGES = [["T-331", "T-333"], ["T-332", "T-334"], ["T-333", "T-335"]]

function drawWires() {
  for (const box of document.querySelectorAll("[data-graph]")) {
    const origin = box.getBoundingClientRect()
    const svg = box.querySelector("svg.wires")
    const rectOf = (id) => box.querySelector(`[data-node="${id}"]`)?.getBoundingClientRect()
    svg.innerHTML = EDGES.map(([from, to]) => {
      const a = rectOf(from)
      const b = rectOf(to)
      if (a === undefined || b === undefined) return ""
      const x1 = a.right - origin.left + 4
      const y1 = a.top + a.height / 2 - origin.top
      const x2 = b.left - origin.left - 7
      const y2 = b.top + b.height / 2 - origin.top
      const mid = (x1 + x2) / 2
      return `<path class="wire" d="M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}"/><path class="wire-end" d="M${x2 + 6} ${y2} l-7 -3.5 v7 z"/>`
    }).join("")
  }
}

/* ---------- 分解のレポート（並行の単位は、1部屋の中ならレーン、格子なら部屋） ---------- */
const planPaper = (place, unit, tail) => `
<article class="paper">
  <div class="paper-head"><span class="id-chip">目標</span><span class="paper-title">検索の改善（架空）</span>${paperTools}</div>
  <span class="label">最終レポート</span>
  <p class="conclusion">6 件のタスクに分解して登録した。うち 5 件は 3 ${unit}の並行で進められる。</p>
  <p class="sub">T-335 は設計の決定が必要なため、並行の実行からは除外した。</p>
  ${graph([
    [node("T-331", "ready", "着手可能", place(1)), node("T-332", "ready", "着手可能", place(2)), node("T-336", "ready", "着手可能", place(3))],
    [node("T-333", "wait", "依存待ち", place(1)), node("T-334", "wait", "依存待ち", place(2))],
    [node("T-335", "held", "対象外", "手動")],
  ])}
  <dl class="facts">
    <div><dt>並行</dt><dd>3 ${unit}</dd></div>
    <div><dt>見込み</dt><dd>45〜60 分<small>順に実行すると 90〜110 分</small></dd></div>
    <div><dt>使用量（5h 枠）</dt><dd>34% → 約 70%</dd></div>
  </dl>
  ${tail}
</article>`

/* ---------- 進行表（タスクの行 × フェーズの列） ---------- */
const done = (time) => `<span class="ph done">${icon("check", true)}済み<span class="tm">${time}</span></span>`
const running = (role, time, pressed) =>
  `<span class="ph run${pressed ? " pressed" : ""}"><span class="dot"></span><b>${role}</b><span class="tm">${time}</span></span>`
const upcoming = `<span class="ph next">これから</span>`
const laneRow = (id, lane, cells) => `
<tr>
  <th scope="row"><span class="lane-name"><span class="mono">${id}</span><span class="t">${TASKS[id].title}</span></span><span class="lane-tag">${lane}</span></th>
  ${cells}
</tr>`
const cells = (list) => list.map((cell) => `<td>${cell}</td>`).join("")
const boardBody = `
<div class="board-top"><span>目標の手順</span><span class="count">5 タスク</span></div>
<div class="board-title"><span class="name">検索の改善（架空の目標）を、3 レーンの並行で進める</span><span class="count run">動いている 3</span><span class="count ok">済み 1</span><span class="count">待ち 1</span></div>
<table class="lanes">
  <caption class="sr">タスクごとの、フェーズの進み具合</caption>
  <colgroup><col class="lane-col"><col><col><col><col></colgroup>
  <thead><tr><th scope="col">タスク</th><th scope="col">設計</th><th scope="col">実装</th><th scope="col">検証</th><th scope="col">マージ</th></tr></thead>
  <tbody>
    ${laneRow("T-331", "レーン 1 · sonnet · 18分〜", cells([done("3分"), running("実装役", "15分", true), upcoming, upcoming]))}
    ${laneRow("T-332", "レーン 2 · haiku · 11分", cells([done("2分"), done("5分"), done("3分"), done("1分")]))}
    ${laneRow("T-336", "レーン 3 · sonnet · 18分〜", cells([done("2分"), done("9分"), running("検証役", "7分"), upcoming]))}
    ${laneRow("T-334", "レーン 2 · haiku · 7分〜", cells([done("3分"), running("実装役", "4分"), upcoming, upcoming]))}
    ${laneRow("T-333", "T-331 のあと、レーン 1 で実行", `<td colspan="4"><span class="ph wait">${icon("hourglass", true)}T-331 の完了待ち</span></td>`)}
  </tbody>
</table>`
const boardHand = `
<div class="hand">
  <div class="hand-title">T-331 の実装役の手元<small>implementer · 作業ツリー t-331 · 手順 38 件</small></div>
  <div class="hand-acts"><button class="btn small" type="button">${icon("diff", true)}差分を表示</button><button class="btn small danger" type="button">${icon("stop", true)}このタスクを停止</button></div>
  <ol>
    <li>${icon("check", true)}<b>Read</b>src/search/index-store.ts</li>
    <li>${icon("check", true)}<b>Edit</b>src/search/index-builder.ts</li>
    <li>${icon("check", true)}<b>Bash</b>pnpm run test test/search（214 件）<span class="tm">41秒</span></li>
    <li><span class="dot"></span><b>Edit</b>src/search/index-store.ts<span class="tm">8秒</span></li>
  </ol>
</div>`
const boardFoot = `<div class="board-foot"><span>目安の残り<b>25〜40 分</b></span><span>この目標の使用量<b>+18%</b>（5h 枠 · 開始時 34%）</span></div>`

/* ---------- お伺い ---------- */
const choice = (key, title, detail, recommended) =>
  `<div class="choice"><kbd>${key}</kbd><span class="radio"></span><span class="ct"><b>${title}</b>${recommended ? '<span class="rec-chip">おすすめ</span>' : ""}</span><span class="d">${detail}</span></div>`
const inquiry = ({ from, second, side }) => `
<section class="inquiry" aria-label="質問">
  <div class="inquiry-head"><span class="k">質問</span>${from ? `<span class="from">${from}</span>` : ""}<span>配置先の決定</span><span class="gap"></span><span class="num">1 / 1</span><span>待って <span class="num">0:42</span></span><button class="tool" type="button">${icon("expand")}広げる</button></div>
  <h2>T-334 の履歴の読み書きを、どちらに配置しますか？</h2>
  <dl class="brief">
    <dt>聞く理由</dt><dd>計画の配置先 <code>shared/</code> を、規約テストが拒否する（片側だけが参照するファイルのため）。</dd>
    <dt>事実</dt><dd><span class="chip sure">確かめた</span>参照するのは <code>browser/</code> の 2 ファイルだけ。</dd>
    <dt></dt><dd><span class="chip">写した</span>計画の本文:「<code>shared/search/history.ts</code> に配置する」</dd>
    <dt>おすすめの理由</dt><dd><span class="chip">確度 高</span>規約に適合するのは <code>browser/</code> 側で、サーバから参照する予定のタスクは無い。</dd>
  </dl>
  <div class="choices">
    ${choice(1, "browser/ に配置して再開する", "停止した位置から、同じ作業ツリーで継続する", true)}
    ${choice(2, second[0], second[1])}
    ${choice(3, "shared/ に配置して、規約を変更する", "規約テストの変更を、別のタスクに登録する")}
    <div class="choice-side">${side}</div>
  </div>
  <div class="inquiry-foot"><button class="btn" type="button">おすすめに任せる（browser/ に配置）</button><button class="btn ghost" type="button">次へ</button></div>
</section>`

/* ---------- サイドバー ---------- */
const level = (n) => `<span class="level">${[1, 2, 3].map((i) => `<i class="${i <= n ? "on" : ""}"></i>`).join("")}</span>`
const taskRow = (id, state, where) => {
  const mark = {
    ready: `<span class="ic">${icon("circle")}</span>`,
    run: `<span class="ic run"></span>`,
    wait: `<span class="ic wait">${icon("hourglass")}</span>`,
    held: `<span class="ic held">${icon("pause")}</span>`,
    ask: `<span class="ic ask">${icon("pause")}</span>`,
  }[state]
  const task = TASKS[id]
  return `<div class="task">${mark}<span class="t">${task.title}</span><span class="m"><span class="mono">${id}</span>${level(task.level)}${task.model === "opus" ? "" : `<span class="loop">${icon("loop", true)}</span>`}${where ? `<span class="where${state === "ask" ? " ask" : ""}">${where}</span>` : ""}</span></div>`
}
const side = ({ count, groups, usage }) => `
<div class="side">
  <div class="side-tabs" role="tablist"><span class="side-tab" role="tab" aria-selected="true">タスク</span><span class="side-tab" role="tab" aria-selected="false">地図</span><span class="side-tab" role="tab" aria-selected="false">記憶</span></div>
  <div class="side-bar"><span>タスク <span class="num">${count}</span></span><span class="gap"></span>${icon("refresh")}<span class="all">一覧を見る</span></div>
  <div class="side-find">${icon("search")}ID・言葉で探す</div>
  ${groups.map(([name, rows]) => `<div class="side-group">${name}<span class="num">${rows.length}</span></div>${rows.join("")}`).join("")}
</div>
<div class="side-foot">${usage.map(([name, value, hot]) => `<div class="meter${hot ? " hot" : ""}"><div class="row"><span>${name}</span><span class="num">${value}%</span></div><div class="bar"><i style="width:${value}%"></i></div></div>`).join("")}</div>`

/* ---------- 場面で共有する部品 ---------- */
const FIRST_TURN = "検索を改善したい。索引の再構築から履歴の表示まで"
const SECOND_TURN = "この計画で開始して（3 レーンの並行）"
const WAITING_ROWS = ["待ち", [taskRow("T-333", "wait"), taskRow("T-335", "held")]]

const runPill = (open) =>
  pill({
    state: "run", head: "並行の実行", now: "タスク <b>3 件</b> が <b>並んで動いています</b>", position: "1/5", timeLabel: "経過", time: "18分", steps: 86, open,
    track: [["run", 55], ["done"], ["run", 90], ["run", 40], [""]],
  })
const runSide = side({
  count: 5,
  groups: [["作業中", [taskRow("T-331", "run", "レーン 1"), taskRow("T-336", "run", "レーン 3"), taskRow("T-334", "run", "レーン 2")]], WAITING_ROWS],
  usage: [["ctx", 44], ["5h", 52], ["7d", 64], ["Fable", 47]],
})
const runOutline = outline(2, [turn(FIRST_TURN, false), turn(SECOND_TURN, true)])
const runVoice = voice("T-336 は検証の途中です。T-331 は実装が続いていて、あと十五分ほどかな。", "13:24")
const interimCard = interim(
  "1/5 T-332 検索語の表記を統一する", "11分", "全角・半角とかなの差を吸収して検索できるようになった。",
  `<div class="proof"><span>${icon("check", true)}検証コマンド（単体 3,204 件）<span class="rec">記録あり</span></span><span>${icon("check", true)}main へマージ済み</span></div>`,
)
// 格子の方式では、部屋はどれも今の 1 タスクの画面のまま。サイドバーは共有のタスクの一覧を出す
const gridSide = side({
  count: 4,
  groups: [["作業中", [taskRow("T-331", "run"), taskRow("T-334", "run")]], WAITING_ROWS],
  usage: [["ctx", 38], ["5h", 55], ["7d", 65], ["Fable", 48]],
})

const SCENES = {
  plan: () => ({
    base: "done", portraitSwap: true, streamBottom: 240, voiceTop: 670,
    html: `
${outline(1, [turn(FIRST_TURN, true), turnSub("6 件のタスクに分解して登録した", true), turnSub("進め方の選択", false)])}
${pill({ state: "done", head: "できました", timeLabel: "所要", time: "2分", steps: 14, track: [["done"]] })}
<div class="stream">
  ${request(`${FIRST_TURN}（架空の目標）`, "13:02")}
  ${planPaper((n) => `レーン ${n}`, "レーン", `
  <div class="favor">
    <div class="favor-head">お願い</div>
    <p class="favor-lead">進め方を選択してください。分解を修正する場合は、入力欄に内容を記述してください。</p>
    <div class="favor-opts">
      <button class="opt" type="button"><b>開始する</b><span class="rec-chip">おすすめ</span><span class="d">3 レーンの並行で 5 件を実行する</span></button>
      <button class="opt" type="button"><b>並行を 2 レーンに変更する</b><span class="d">使用量 約 58%、見込み 60〜80 分</span></button>
      <button class="opt" type="button"><b>1 件ずつ順に実行する</b><span class="d">今の /loop /next-task と同じ進行</span></button>
    </div>
  </div>`)}
</div>
${voice("5件は並行で進められそうです……進め方を、下から選択してくださいね。", "13:05")}
<span class="notice">お願いが1件あります</span>
<button class="jump" type="button">お願いへ<span>${icon("arrow-up", true)}</span></button>
${side({
  count: 6,
  groups: [
    ["つぎ", [taskRow("T-331", "ready"), taskRow("T-332", "ready"), taskRow("T-336", "ready")]],
    ["待ち", [taskRow("T-333", "wait"), taskRow("T-334", "wait"), taskRow("T-335", "held")]],
  ],
  usage: [["ctx", 31], ["5h", 34], ["7d", 61], ["Fable", 42]],
})}`,
  }),

  run: (open = false) => ({
    base: "run", streamBottom: 202, voiceTop: 706, open,
    html: `
${runOutline}
${runPill(open)}
<div class="stream">
  ${request(SECOND_TURN, "13:06")}
  ${say("3レーンで開始しますね。完了したタスクから、ここへ結果を記録していきますよ。", "13:06")}
  ${interimCard}
  ${say("T-332 が main に入りました。空いたレーン 2 で、T-334 を開始しますね。", "13:17")}
</div>
${runVoice}
${runSide}
<div class="board" id="board" popover="auto" aria-label="目標の手順">${boardBody}${boardHand}${boardFoot}</div>`,
  }),

  board: () => SCENES.run(true),

  stream: () => ({
    base: "run", streamBottom: 202, voiceTop: 706,
    html: `
${runOutline}
${runPill()}
<div class="stream">
  ${request(SECOND_TURN, "13:06")}
  <section class="board inline" aria-label="目標の手順">${boardBody}${boardFoot}</section>
  ${say("T-332 が main に入りました。空いたレーン 2 で、T-334 を開始しますね。", "13:17")}
</div>
${runVoice}
${runSide}`,
  }),

  ask: () => ({
    base: "ask", streamBottom: 249, voiceTop: 660,
    html: `
${runOutline}
${pill({
  state: "ask", head: "並行の実行", now: '<span class="ask">T-334 が答えを待っています</span>　ほかの 1 件は進行中', position: "2/5", timeLabel: "経過", time: "21分", steps: 118, alert: true,
  track: [["run", 65], ["done"], ["done"], ["ask", 45], [""]],
})}
<div class="stream">
  ${say("T-336 が main に入りました。実行中は T-331 と T-334 ですよ。", "13:25")}
  ${inquiry({
    from: "T-334 · レーン 2",
    second: ["T-334 を保留して、残りを継続する", "T-331・T-333 は予定どおり実行する"],
    side: "<b>回答のあいだも継続するもの</b><ul><li>T-331（レーン 1 · 実装）</li><li>T-333（T-331 の完了後に開始）</li></ul>",
  })}
</div>
${voice("T-334 が、計画と規約テストの食い違いで停止しました。T-331 は進行中ですよ。", "13:27")}
${side({
  count: 4,
  groups: [["作業中", [taskRow("T-331", "run", "レーン 1"), taskRow("T-334", "ask", "レーン 2 · 答え待ち")]], WAITING_ROWS],
  usage: [["ctx", 46], ["5h", 55], ["7d", 65], ["Fable", 48]],
})}`,
  }),

  result: () => ({
    base: "done", streamBottom: 240, voiceTop: 670,
    html: `
${outline(2, [turn(FIRST_TURN, false), turn(SECOND_TURN, true), turnSub("検索が表記のゆれ・絞り込み…", true), turnSub("確認事項", false), turnSub("お願い", false)])}
${pill({ state: "done", head: "できました", timeLabel: "所要", time: "52分", steps: 212, track: [["done"], ["done"], ["done"], ["done"], ["done"]] })}
<div class="stream from-top">
  <div class="fold">${icon("chev-right", true)}作業の経過 5 件 · セリフ 14 件 · 所要 52分（T-332 11分 · T-336 19分 · T-331 31分 · T-334 16分 · T-333 21分）</div>
  <article class="paper">
    <div class="paper-head"><span class="id-chip">目標</span><span class="paper-title">検索の改善（架空）</span>${paperTools}</div>
    <span class="label">最終レポート</span>
    <p class="conclusion">検索が表記のゆれ・絞り込み・履歴に対応した。5 件すべてが main に入っている。</p>
    <p class="sub">所要は 52 分（1 件ずつ順に実行した場合の合計は 98 分）。T-335 は未着手のまま残した。</p>
    <table class="table">
      <caption class="sr">タスクごとの結論</caption>
      <thead><tr><th scope="col">タスク</th><th scope="col">結論</th><th scope="col">検証</th><th scope="col" class="sr">所要</th></tr></thead>
      <tbody>
        <tr><th scope="row"><span class="mono">T-332</span>検索語の表記を統一する</th><td>全角・半角とかなの差を吸収して検索できる</td><td><span class="okmark">${icon("check", true)}単体 3,204 件</span></td><td class="r">11分</td></tr>
        <tr><th scope="row"><span class="mono">T-336</span>結果の並び順を調整する</th><td>完全一致を先頭に、更新の新しい順で並ぶ</td><td><span class="okmark">${icon("check", true)}単体 3,211 件</span></td><td class="r">19分</td></tr>
        <tr><th scope="row"><span class="mono">T-331</span>検索の索引を再構築する</th><td>索引の更新が、保存のたびに差分だけで完了する</td><td><span class="okmark">${icon("check", true)}単体 3,219 件</span></td><td class="r">31分</td></tr>
        <tr><th scope="row"><span class="mono">T-334</span>検索の履歴を表示する</th><td>直近 10 件の検索語を、入力欄の下に表示する</td><td><span class="okmark">${icon("check", true)}単体 3,224 件</span></td><td class="r">16分</td></tr>
        <tr><th scope="row"><span class="mono">T-333</span>絞り込みのチップを追加する</th><td>種類・期間・状態で結果を絞り込める</td><td><span class="okmark">${icon("check", true)}E2E 134 件</span></td><td class="r">21分</td></tr>
      </tbody>
    </table>
    <dl class="checks">
      <dt>確認事項</dt>
      <dd>${icon("check", true)}pnpm run check（単体 3,231 件 · E2E 134 件）<span class="rec">記録あり · 1回</span></dd>
      <dd><span class="q">?</span>絞り込みのチップの折り返し（390 幅は未撮影）</dd>
    </dl>
    <div class="favor">
      <div class="favor-head">お願い</div>
      <p class="favor-lead">T-335（絞り込みの条件を保存する）は、設計の決定が必要です。</p>
      <div class="favor-opts two">
        <button class="opt" type="button"><b>設計を開始する</b><span class="rec-chip">おすすめ</span><span class="d">保存先と同期の方針を、2 案で提示する</span></button>
        <button class="opt" type="button"><b>後で判断する</b><span class="d">タスクは保留のまま残す</span></button>
      </div>
    </div>
  </article>
</div>
${voice("5件とも main に入りましたよ。目視の確認が、1件だけ残っています。", "13:58")}
<span class="notice">お願いが1件あります</span>
<button class="jump" type="button">お願いへ<span>${icon("arrow-up", true)}</span></button>
${side({
  count: 1,
  groups: [["待ち", [taskRow("T-335", "held")]]],
  usage: [["ctx", 58], ["5h", 71, true], ["7d", 68], ["Fable", 53]],
})}`,
  }),

  lead: () => ({
    base: "done", portraitSwap: true, streamBottom: 202, voiceTop: 706,
    html: `
${outline(1, [turn(FIRST_TURN, true), turnSub("6 件のタスクに分解して登録した", true)])}
${pill({ state: "done", head: "できました", timeLabel: "所要", time: "2分", steps: 14, track: [["done"]] })}
<div class="stream">
  ${request(`${FIRST_TURN}（架空の目標）`, "13:02")}
  ${planPaper((n) => `部屋 ${n + 1}`, "部屋", `<p class="remark"><b>実行</b>格子のコントローラーの「開始」で、部屋 2〜4 へ依頼を送信する。</p>`)}
</div>
${voice("分解を登録しました。実行は、格子から開始できますよ。", "13:05")}
${gridSide}`,
  }),

  "lane-run": () => ({
    base: "run", streamBottom: 202, voiceTop: 706,
    html: `
${outline(1, [turn("/next-task T-331", true)])}
${pill({ state: "run", head: "実装", now: "<b>Edit</b>　src/search/index-store.ts", position: "2/4", timeLabel: "経過", time: "21分", steps: 44, track: [["done"], ["run", 70], [""], [""]] })}
<div class="stream">
  ${request("/next-task T-331", "13:06")}
  ${say("T-331 に着手しますね。設計から開始しますよ。", "13:06")}
  ${interim("1/4 設計", "3分", "索引は、保存のたびに差分だけを更新する形にする。")}
</div>
${voice("実装の途中です。索引の保存のテストを追加していますよ。", "13:24")}
${gridSide}`,
  }),

  "lane-ask": () => ({
    base: "ask", streamBottom: 249,
    html: `
${outline(1, [turn("/next-task T-334", true)])}
${pill({ state: "ask", head: "実装", now: '<span class="ask">答えを待っています</span>', position: "2/4", timeLabel: "経過", time: "10分", steps: 31, alert: true, track: [["done"], ["ask", 45], [""], [""]] })}
<div class="stream">
  ${inquiry({ second: ["T-334 を保留する", "この部屋を空けて、タスクを保留にする"], side: "選択肢を押すと詳細が出ます" })}
</div>
${gridSide}`,
  }),

  "lane-done": () => ({
    base: "done", streamBottom: 202, voiceTop: 706,
    html: `
${outline(1, [turn("/next-task T-336", true), turnSub("検索の結果が、完全一致を…", true)])}
${pill({ state: "done", head: "できました", timeLabel: "所要", time: "19分", steps: 52, track: [["done"], ["done"], ["done"], ["done"]] })}
<div class="stream from-top">
  ${request("/next-task T-336", "13:06")}
  <div class="fold">${icon("chev-right", true)}作業の経過 3 件 · セリフ 6 件 · 所要 19分（設計 2分 · 実装 9分 · 検証 7分 · マージ 1分）</div>
  <article class="paper">
    <div class="paper-head"><span class="id-chip">T-336</span><span class="paper-title">結果の並び順を調整する</span>${paperTools}</div>
    <span class="label">最終レポート</span>
    <p class="conclusion">検索の結果が、完全一致を先頭に、更新の新しい順で並ぶようになった。</p>
    <dl class="checks">
      <dt>確認事項</dt>
      <dd>${icon("check", true)}pnpm run check（単体 3,211 件）<span class="rec">記録あり · 1回</span></dd>
      <dd>${icon("check", true)}main へマージ済み</dd>
    </dl>
  </article>
</div>
${voice("T-336、main に入りましたよ。", "13:25")}
${gridSide}`,
  }),
}

const built = (SCENES[scene] ?? SCENES.plan)()
stage.dataset.base = built.base
stage.dataset.scene = scene
stage.style.setProperty("--stream-bottom", `${built.streamBottom}px`)
if (built.voiceTop !== undefined) stage.style.setProperty("--voice-top", `${built.voiceTop}px`)
stage.innerHTML = `${built.portraitSwap ? '<div class="portrait-swap"></div>' : ""}${built.html}`
drawWires()
if (built.open === true) document.getElementById("board")?.showPopover()
document.fonts?.ready.then(drawWires)
