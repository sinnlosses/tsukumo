// 架空の題材4つを、今の形と案で並べて描く。?kind=texts&width=390 で初めの選択を指定できる。
const ICONS = {
  ok: '<path d="M21.801 10A10 10 0 1 1 17 3.335"/><path d="m9 11 3 3L22 4"/>',
  warn: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  ng: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
}
const svg = (name, color) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`

const DATA = {
  texts: {
    title: "架空の障害4件の原因と対応",
    columns: ["障害", "起きたこと", "原因", "対応", "状態"],
    long: [1, 2, 3],
    rows: [
      ["決済の二重請求", "再送のたびに請求が1件ずつ増え、14人に2回分の請求が届いた", "再送の判定に注文番号でなく受付番号を使っていた", "注文番号で重複を判定し、2回目の請求を作成しない", { s: "ok", t: "解消" }],
      ["検索の遅延", "朝9時台の検索が平均6秒かかり、途中で離脱する人が増えた", "索引の再構築が営業時間の開始と重なっていた", "再構築を午前3時に移動し、所要時間を監視に追加した", { s: "ok", t: "解消" }],
      ["通知の欠落", "夜間の通知が端末に届かず、翌朝にまとめて表示された", "端末の登録の期限が30日で切れ、更新の処理が無かった", "起動のたびに登録を更新する。古い端末は次の版で対応する", { s: "warn", t: "一部残る" }],
      ["画像の破損", "縦長の写真だけ下半分が黒く表示された", "縮小の処理が回転の情報を読まずに幅と高さを入れ替えていた", "回転を適用してから縮小する。破損した分は作り直しが必要", { s: "ng", t: "作業中" }],
    ],
  },
  work: {
    title: "架空の改善案6件",
    columns: ["改善案", "効果", "懸念", "日数"],
    long: [1, 2],
    sortable: true,
    rows: [
      ["検索の予測表示", "入力の途中で候補が出るので、打ち間違いによる再検索が減る", "候補の取得で通信が増え、低速の回線では遅れて表示される", "8"],
      ["一括の承認", "月末の承認をまとめて実行でき、担当者の待ち時間が減る", "誤って承認した分を取り消す画面が今は無い", "5"],
      ["暗い配色", "夜間の利用でまぶしさの苦情が減る見込みがある", "図の色を全部見直す必要があり、確認する画面が多い", "13"],
      ["通知の集約", "同じ話題の通知が1件にまとまり、見落としが減る", "急ぎの通知が埋もれないように、除外の条件が必要になる", "6"],
      ["履歴の書き出し", "監査の資料を手作業で写す手間が無くなる", "個人の情報を含む列を、書き出す前に伏せる必要がある", "4"],
      ["入力の下書き保存", "途中で閉じても続きから入力でき、入力の離脱が減る", "共有の端末では、前の人の下書きが残る危険がある", "3"],
    ],
    details: { 0: "候補は上位5件だけを取得する。通信は1回あたり 2KB の見込み。", 3: "除外の条件は、期限が当日の依頼と、名指しの返信の2つ。" },
  },
  nums: {
    title: "架空の月ごとの利用状況",
    columns: ["月", "登録", "継続", "解約", "問い合わせ", "売上（万円）"],
    long: [],
    bars: true,
    sortable: true,
    rows: [
      ["7月", "1204", "8410", "312", "96", "1842"],
      ["8月", "1377", "8902", "298", "104", "1965"],
      ["9月", "1190", "9217", "401", "133", "2011"],
      ["10月", "1523", "9840", "356", "121", "2190"],
      ["11月", "1688", "10421", "377", "118", "2354"],
      ["12月", "1745", "11020", "390", "127", "2468"],
    ],
  },
  heat: {
    title: "架空の曜日と時間帯ごとの件数",
    columns: ["曜日", "0-4", "4-8", "8-12", "12-16", "16-20", "20-24", "計"],
    long: [],
    heat: true,
    rows: [
      ["月", "2", "4", "19", "16", "13", "3", "57"],
      ["火", "1", "5", "22", "18", "12", "2", "60"],
      ["水", "3", "9", "41", "32", "14", "4", "103"],
      ["木", "2", "6", "20", "17", "13", "3", "61"],
      ["金", "1", "4", "18", "19", "15", "5", "62"],
    ],
    foot: ["計", "9", "28", "120", "102", "67", "17", "343"],
  },
}

const OPTIONS = {
  texts: [["now", "今の形"], ["A", "案A まとまり・列の名前は左"], ["B", "案B まとまり・列の名前は上"], ["C", "案C 1列目を固定して横に送る"]],
  work: [["now", "今の形"], ["A", "案A まとまり・列の名前は左"], ["B", "案B まとまり・列の名前は上"], ["C", "案C 1列目を固定して横に送る"]],
  nums: [["now", "今の形"], ["P", "固定 1列目を固定して横に送る"], ["T", "詰める 余白と棒を詰めて固定"]],
  heat: [["now", "今の形"], ["P", "固定 1列目を固定して横に送る"], ["T", "詰める 余白を詰めて固定"]],
}

// PC の幅では、入りきらない表だけを案で比べる。
const WIDE_OPTIONS = {
  texts: [["now", "今の形"], ["N", "狭める 文の列の下限を下げて収める"], ["A", "まとまり PC でも切り替える"]],
  work: [["now", "今の形（変えない）"]],
  nums: [["now", "今の形（変えない）"]],
  heat: [["now", "今の形（変えない）"]],
}

const COLORS = { ok: "var(--ok)", warn: "var(--warn)", ng: "var(--ng)" }
const textOf = (cell) =>
  typeof cell === "string" ? cell : `<span class="status">${svg(cell.s, COLORS[cell.s])}${cell.t}</span>`

const state = { kind: "texts", width: "390", sort: undefined, open: new Set() }

function orderOf(data) {
  const order = data.rows.map((_, index) => index)
  const { sort } = state
  if (sort === undefined) return order
  const compare = (a, b) => data.rows[a][sort.column].localeCompare(data.rows[b][sort.column], "ja", { numeric: true })
  return order.sort((a, b) => (sort.desc ? compare(b, a) : compare(a, b)))
}

const sortMark = (index) => (state.sort?.column === index ? (state.sort.desc ? "▼" : "▲") : "⇅")

function tableHtml(data, option) {
  const max = data.columns.map((_, column) => Math.max(...data.rows.map((row) => Number(row[column]) || 0)))
  const base = option === "T" ? 3.5 : 5
  const isNumber = (column) => data.rows.every((row) => typeof row[column] === "string" && /^\d+$/.test(row[column]))
  const heatClass = (value) => `h${Math.min(5, Math.ceil((Number(value) / 41) * 6) - 1)}`
  const cell = (value, column) => {
    if (data.heat && column > 0) {
      const sum = column === data.columns.length - 1
      return `<td class="num ${sum ? "sum" : heatClass(value)}">${value}</td>`
    }
    if (isNumber(column)) {
      const bar = data.bars ? `<i style="inline-size:${(Number(value) / max[column]) * base}em"></i>` : ""
      return `<td class="num"><span class="bar" ${data.bars ? `style="min-inline-size:${base}em"` : ""}>${bar}<span>${value}</span></span></td>`
    }
    return `<td class="${data.long.includes(column) ? "long" : "short"}">${textOf(value)}</td>`
  }
  const head = data.columns
    .map((name, index) => {
      const mark = data.sortable ? `<small class="mark">${sortMark(index)}</small>` : ""
      return `<th class="${index > 0 && isNumber(index) ? "num" : ""}">${data.sortable ? `<button type="button" data-sort="${index}">${name}${mark}</button>` : name}</th>`
    })
    .join("")
  const body = orderOf(data).map((index) => `<tr>${data.rows[index].map(cell).join("")}</tr>`).join("")
  const foot = data.foot
    ? `<tfoot><tr>${data.foot.map((value, index) => `<td class="${index > 0 ? "num sum" : ""}">${value}</td>`).join("")}</tr></tfoot>`
    : ""
  const names = [state.kind, data.heat && "heat", option !== "now" && "pin", option === "T" && "tight", option === "N" && "slim"].filter(Boolean)
  return `<div class="scroll"><table class="${names.join(" ")}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table></div>`
}

function recordsHtml(data, option) {
  const sorts = data.sortable
    ? `<div class="sorts" role="group" aria-label="並べ替え">${data.columns
        .map((name, index) => `<button type="button" data-sort="${index}" aria-pressed="${state.sort?.column === index}">${name} ${sortMark(index)}</button>`)
        .join("")}</div>`
    : ""
  const items = orderOf(data).map((index) => {
    const row = data.rows[index]
    const detail = data.details?.[index]
    const open = state.open.has(index)
    const name =
      detail === undefined
        ? row[0]
        : `<button type="button" data-open="${index}" aria-expanded="${open}">${svg("chevron", "currentColor")}${row[0]}</button>`
    const pairs = row.slice(1).map((value, at) => {
      const pair = `<dt>${data.columns[at + 1]}</dt><dd>${textOf(value)}</dd>`
      return option === "A" ? pair : `<div>${pair}</div>`
    })
    return `<li><h3>${name}</h3><dl>${pairs.join("")}</dl>${detail !== undefined && open ? `<p class="detail">${detail}</p>` : ""}</li>`
  })
  return `${sorts}<ul class="records" data-label="${option === "A" ? "side" : "top"}">${items.join("")}</ul>`
}

function draw() {
  const data = DATA[state.kind]
  const views = document.getElementById("views")
  views.innerHTML = (state.width === "390" ? OPTIONS : WIDE_OPTIONS)[state.kind]
    .map(([option, name]) => {
      const body = option === "A" || option === "B" ? recordsHtml(data, option) : tableHtml(data, option)
      return `<section class="view" data-opt="${option}" data-width="${state.width}" style="--w:${state.width}px"><h2>${name}</h2><p class="caption"><b>表1</b> ${data.title}</p>${body}</section>`
    })
    .join("")
  for (const scroll of views.querySelectorAll(".scroll")) {
    if (scroll.scrollWidth > scroll.clientWidth) scroll.insertAdjacentHTML("afterend", '<div class="hint">⇆ 横に送れます</div>')
  }
}

for (const name of ["kind", "width"]) {
  const given = new URLSearchParams(location.search).get(name)
  const input = document.querySelector(`input[name="${name}"][value="${given}"]`)
  if (input) {
    input.checked = true
    state[name] = given
  }
  document.getElementById(name).addEventListener("change", (event) => {
    state[name] = event.target.value
    state.sort = undefined
    state.open.clear()
    draw()
  })
}
document.getElementById("views").addEventListener("click", (event) => {
  const sort = event.target.closest("[data-sort]")
  const opener = event.target.closest("[data-open]")
  if (sort) {
    const column = Number(sort.dataset.sort)
    state.sort = { column, desc: state.sort?.column === column && !state.sort.desc }
  } else if (opener) {
    const index = Number(opener.dataset.open)
    if (!state.open.delete(index)) state.open.add(index)
  } else {
    return
  }
  draw()
})
draw()
