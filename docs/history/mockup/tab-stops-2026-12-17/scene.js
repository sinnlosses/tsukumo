// Tab の止まり場所の整理（GH-3188）の案を、今の画面の撮影に止まる順の番号を重ねて描き分ける見本の場面。
// 土台の画は疑似セッション（架空のタスク 12 件）を 1400×900 と 390×844 で撮ったもの。座標は Tab で辿った実測。
// ?o=<案>  1a・1b・1c（群を寄せる範囲）／2a・2b・2c（サイドシートへの近道）／3a・3b・3c（＋ 新規）／4a・4b・4c（根の印）
//          末尾に -390 を付けると狭い幅の土台で描く。

const params = new URLSearchParams(location.search)
const [option, narrow] = (params.get("o") ?? "1a").split("-")
const stage = document.getElementById("stage")

/* ---------- 実測の止まり場所（[名前, x, y, 幅, 高さ]） ---------- */
const NAV = [
  ["skip", 9, 9, 108, 40], ["chara", 24, 8, 24, 24], ["session", 229, 0, 34, 39],
  ["gate", 283, 6, 68, 28], ["gate", 353, 6, 68, 28], ["gate", 450, 6, 81, 28], ["gate", 533, 6, 94, 28], ["gate", 629, 6, 68, 28],
  ["settings", 1340, 2, 36, 36],
]
const COMPOSER = [
  ["input", 309, 788, 745, 30],
  ["tool", 309, 826, 32, 32], ["tool", 345, 826, 32, 32], ["tool", 381, 826, 32, 32], ["tool", 417, 826, 32, 32],
  ["select", 474, 826, 87, 32], ["select", 565, 826, 108, 32], ["select", 677, 826, 102, 32],
  ["new", 940, 826, 70, 32], ["send", 1022, 826, 32, 32],
]
const RIGHT_HEAD = [["rtab", 1102, 69, 134, 32], ["refresh", 1267, 111, 24, 24], ["list", 1299, 109, 68, 28], ["search", 1143, 150, 157, 32]]
const ROWS = [207, 259, 311, 384, 436, 488, 540, 592, 644].map((y) => ["row", 1110, y, 253, 50]).concat([["done", 1110, 702, 253, 26]])
const USAGE = [["usage", 1102, 827, 62, 43], ["usage", 1168, 827, 62, 43], ["usage", 1234, 827, 62, 43], ["usage", 1301, 827, 70, 43]]
const SHOTS_LEFT = [["ltab", 41, 83, 87, 32], ["lfold", 225, 85, 24, 28]]
const OUTLINE = [["outline", 37, 123, 216, 36], ["outline", 37, 161, 216, 28], ["outline", 37, 192, 216, 28], ["outline", 37, 222, 216, 28]]
const SHOTS_MAIN = [
  ["portrait", 28, 526, 234, 342], ["steps", 986, 64, 72, 24], ["seg", 329, 80, 713, 24],
  ["copy", 525, 142, 28, 28], ["html", 823, 207, 118, 28], ["wide", 958, 207, 80, 28], ["checks", 325, 352, 713, 44],
]
const VOICE = [["voice", 308, 706, 252, 50]]
const VIEWS = [["view", 852, 450, 57, 28], ["view", 913, 450, 58, 28], ["view", 975, 450, 58, 28]]
const SHEET = [["sheet", 608, 113, 28, 28], ["sheet", 640, 113, 28, 28], ["sheet", 1010, 113, 28, 28], ["sheet", 1042, 113, 28, 28], ["sheet", 620, 149, 59, 28], ["sheet", 830, 645, 134, 40]]
const DRAWER_ROWS = [156, 208, 260, 333, 385, 437, 489, 541, 593].map((y) => ["row", 69, y, 313, 50]).concat([["done", 69, 651, 313, 26]])
const PHONE_COMPOSER = [["input", 21, 752, 348, 43], ["tool", 21, 800, 34, 30], ["select", 61, 795, 75, 40], ["select", 142, 795, 75, 40], ["select", 222, 795, 66, 40], ["send", 325, 800, 44, 30]]

/* ---------- 描く部品 ---------- */
const at = ([, x, y, w, h]) => `left:${x}px;top:${y}px;width:${w}px;height:${h}px`
const stop = (rect, n, cls = "") => `<div class="stop ${cls}" style="${at(rect)}"><b>${n}</b></div>`
const group = (rects, n, keys, cls = "") => {
  const x = Math.min(...rects.map((r) => r[1])) - 3
  const y = Math.min(...rects.map((r) => r[2])) - 3
  const w = Math.max(...rects.map((r) => r[1] + r[3])) - x + 3
  const h = Math.max(...rects.map((r) => r[2] + r[4])) - y + 3
  return `<div class="group ${cls}" style="${at(["", x, y, w, h])}"><b>${n}</b><span class="keys">${keys}</span></div>`
}
const note = (x, y, text, cls = "") => `<div class="note ${cls}" style="left:${x}px;top:${y}px">${text}</div>`
const skipped = (rect, text) => `<div class="skipped" style="${at(rect)}"><span>${text}</span></div>`

/** 止まり場所の並びに順の番号を振る。要素が配列の配列なら1つの群（↑↓）として1つの番号にする。 */
function numbered(sequence) {
  let n = 0
  const parts = sequence.map((item) => {
    if (item.kind === "group") {
      n += 1
      return group(item.rects, n, item.keys, item.cls)
    }
    if (item.kind === "skip") {
      return skipped(item.rect, item.text)
    }
    n += 1
    return stop(item.rect, n, item.cls)
  })
  return { html: parts.join(""), count: n }
}
const each = (rects, cls = "") => rects.map((rect) => ({ kind: "stop", rect, cls }))
const asGroup = (rects, keys, cls = "accent") => [{ kind: "group", rects, keys, cls }]

/* ---------- 案 ---------- */
const OPTIONS = {
  /* 論点1: 1群1つ＋矢印に寄せる範囲（土台: 最終レポートの場面。スキップリンクから1周） */
  "1a": () => ({ base: "shots-1400", seq: [...each(NAV), ...each(SHOTS_LEFT), ...each(OUTLINE), ...each(SHOTS_MAIN), ...each(VIEWS), ...each(VOICE), ...each(COMPOSER), ...each(RIGHT_HEAD), ...each(ROWS), ...each(USAGE)] }),
  "1b": () => ({
    base: "shots-1400",
    seq: [...each(NAV), ...each(SHOTS_LEFT), ...each(OUTLINE), ...each(SHOTS_MAIN), ...asGroup(VIEWS, "←→"), ...each(VOICE), ...each(COMPOSER), ...each(RIGHT_HEAD), ...asGroup(ROWS, "↑↓ 最初は開いている行・無ければ先頭"), ...each(USAGE)],
  }),
  "1c": () => ({
    base: "shots-1400",
    seq: [...each(NAV), ...each(SHOTS_LEFT), ...asGroup(OUTLINE, "↑↓"), ...each(SHOTS_MAIN), ...asGroup(VIEWS, "←→"), ...each(VOICE), ...each(COMPOSER), ...each(RIGHT_HEAD), ...asGroup(ROWS, "↑↓ 最初は開いている行"), ...each(USAGE)],
    extra: note(300, 262, "会話の流れの行も同じく1つの止まり場所＋↑↓にする（main-view.md の「1つずつ止まる」を改める）", "wide"),
  }),
  "1a-390": () => ({ base: "drawer-390", seq: [...each([["dtab", 152, 8, 73, 32], ["refresh", 291, 62, 24, 24], ["list", 323, 60, 63, 28], ["search", 102, 101, 219, 32]]), ...each(DRAWER_ROWS), ...each([["new", 77, 784, 297, 44]])] }),
  "1b-390": () => ({ base: "drawer-390", seq: [...each([["dtab", 152, 8, 73, 32], ["refresh", 291, 62, 24, 24], ["list", 323, 60, 63, 28], ["search", 102, 101, 219, 32]]), ...asGroup(DRAWER_ROWS, "↑↓"), ...each([["new", 77, 784, 297, 44]])] }),

  /* 論点2: サイドシートへの近道（土台: 行 T-102 を押してサイドシートを開いた。開いている行から数える） */
  "2a": () => ({
    base: "sheet-1400",
    seq: [{ kind: "stop", rect: ROWS[0], cls: "from" }, ...each(SHEET, "accent"), ...each(USAGE)],
    extra: note(640, 420, "開いている行で Tab → 詳細の口へ直に（左の札と同じ形）。最後の口の次は行の群の次へ戻る"),
  }),
  "2b": () => ({
    base: "sheet-1400",
    regions: [
      ["画面ナビ", 0, 0, 1400, 40], ["やり取りの列", 28, 68, 234, 108], ["サイドシート", 600, 104, 478, 594],
      ["入力欄", 296, 775, 771, 96], ["右の列", 1090, 56, 294, 828],
    ],
    extra: note(330, 560, "F6（Shift+F6 で逆）で領域の頭を巡る。Tab の順は今のまま"),
  }),
  "2c": () => ({
    base: "sheet-1400",
    seq: [{ kind: "stop", rect: ROWS[0], cls: "from" }, ...each(ROWS.slice(1)), ...each(SHEET, "accent"), ...each(USAGE)],
    extra: note(640, 420, "サイドシートを DOM で右の列の行の直後へ移す（キーの横取りなし）"),
  }),
  "2a-390": () => ({ base: "drawer-390", seq: [...asGroup(DRAWER_ROWS, "↑↓")], extra: note(20, 700, "狭い幅はサイドシートが無く、行はタスクのモーダルを開く（3案とも変わらない）", "narrow") }),

  /* 論点3: ＋ 新規（土台: レポートのあとの入力欄。入力欄から数える） */
  "3a": () => ({ base: "shots-1400", seq: [...each(COMPOSER)], extra: note(700, 740, "今のまま: 送信の1つ手前で、Enter 1回で新しいセッションへ") }),
  "3b": () => ({
    base: "shots-1400",
    seq: [...each(COMPOSER.slice(0, 8)), { kind: "skip", rect: COMPOSER[8], text: "Tab で止まらない" }, ...each([COMPOSER[9]], "accent")],
    extra: note(640, 740, "＋ 新規は押す・⌘K の「新しいセッションを始める」で届く"),
  }),
  "3c": () => ({
    base: "shots-1400",
    seq: [...each(COMPOSER)],
    extra: `<div class="toast" style="left:560px;top:722px;width:494px"><span>新しいセッションを始めた（前のやり取り 6 件はセッションに残る）</span><button type="button">前のセッションへ戻る</button></div>`,
  }),
  "3a-390": () => ({ base: "drawer-390", seq: [...each([["new", 77, 784, 297, 44]])], extra: note(20, 700, "狭い幅は引き出しの「＋ 新しいやり取り」。入力欄の下には無い", "narrow") }),
  "3c-390": () => ({
    base: "work-390",
    seq: [...each(PHONE_COMPOSER)],
    extra: `<div class="toast" style="left:12px;top:690px;width:366px"><span>新しいセッションを始めた</span><button type="button">前へ戻る</button></div>`,
  }),

  /* 論点4: メインビューと「手順」の面の根の印 */
  "4a": () => ({ base: "work-1400", extra: note(330, 300, "中身を入れ替えるとフォーカスは根へ。印は出さない（今のまま）") }),
  "4b": () => ({
    base: "steps-1400",
    extra: `<div class="ring" style="left:310px;top:110px;width:90px;height:22px"></div>${note(420, 420, "根ではなく、中身の最初の見出し（ここでは「依頼の手順」）へ移し、見出しにだけ輪を出す")}`,
  }),
  "4c": () => ({
    base: "work-1400",
    extra: `<div class="bar" style="left:300px;top:102px;width:762px"></div>${note(330, 116, "根にフォーカスがあるあいだ、器の上端に 3px の帯だけを出す（:focus-visible のとき。全体の輪は出さない）")}`,
  }),
  "4c-steps": () => ({
    base: "steps-1400",
    extra: `<div class="bar" style="left:300px;top:106px;width:762px"></div>${note(420, 420, "「手順」の面も同じ帯を面の上端に出す")}`,
  }),
  "4a-390": () => ({ base: "work-390", extra: note(20, 300, "今のまま: 印なし", "narrow") }),
  "4c-390": () => ({ base: "work-390", extra: `<div class="bar" style="left:4px;top:110px;width:382px"></div>${note(20, 130, "上端に 3px の帯", "narrow")}` }),
}

const key = narrow === undefined ? option : `${option}-${narrow}`
const spec = (OPTIONS[key] ?? OPTIONS["1a"])()
const { html, count } = spec.seq === undefined ? { html: "", count: 0 } : numbered(spec.seq)
const regions = (spec.regions ?? [])
  .map(([label, x, y, w, h], index) => `<div class="region" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"><b>F6 ${index + 1}</b><span>${label}</span></div>`)
  .join("")
const total = count > 0 ? `<div class="total">止まる数 ${count}</div>` : ""
stage.className = key.endsWith("390") ? "narrow" : ""
stage.innerHTML = `<img src="base-${spec.base}.png" alt="" />${regions}${html}${spec.extra ?? ""}${total}`
