// 実物のレポートの DOM に案 A・B・C を重ねる。撮影の道具がページに読み込み、applyReportHead("a") のように呼ぶ。
// 要素の移動だけを行い、寸法と色は option.css が持つ。
globalThis.applyReportHead = (option) => {
  if (option === "now") return
  const body = document.querySelector("[data-report-body]")
  const card = body.closest('[class*="main-step-face"]')
  const head = body.querySelector('[data-report-region="head"]')
  const pick = (name, from = head) => from.querySelector(`[class*="${name}"]`)
  card.dataset.head = option

  // 作業の名前だけの1行にする（「最終レポート」の語は、左の「やり取り」の列の「最終」と同じことを言う）
  pick("report-meta", card)?.remove()

  // 検証のまとめの1行を数の直後に残す
  const record = pick("report-work-record")
  const status = pick("report-status")
  const total = pick("_total", record ?? status ?? document.createElement("i"))
  const line = document.createElement("div")
  line.className = "mock-line"
  const condition = pick("_conditions")
  if (condition) line.append(condition)
  if (total && option !== "c") {
    const jump = document.createElement("a")
    jump.className = "mock-jump"
    const [count, verdict] = [...total.children].map((e) => e.textContent.replace(/^確かめたこと\s*/, ""))
    jump.innerHTML = `<span>確かめたこと ${count}</span>`
    for (const part of (verdict ?? "").split("・").filter(Boolean)) {
      const mark = document.createElement("span")
      const [word, ratio] = part.split(" ")
      mark.textContent = `${{ 通過: "✓", 未確認: "？", 失敗: "✕", 停止: "⊘" }[word]} ${word} ${ratio.split("/")[0]}`
      mark.dataset.word = word
      jump.append(mark)
    }
    jump.append("↓")
    line.append(jump)
  }
  const anchor = pick("report-key-figures") ?? head.querySelector("p").parentElement
  if (line.childElementCount > 0) anchor.after(line)

  // 案C: 検証の件数を題と同じ行に入れ、記録の行に列の位置の目印を付ける
  if (record && option === "c") {
    for (const row of record.children) {
      const key = pick("report-work-record-key", row)
      row.dataset.row = { したこと: "done", 変えたファイル: "files", 確かめたこと: "checks", かかった時間: "time" }[key.textContent]
      if (row.dataset.row === "checks" && total) {
        key.append(total)
      }
    }
    // 並びは「したこと・確かめたこと・変えたファイル・かかった時間」
    const checks = record.querySelector('[data-row="checks"]')
    const files = record.querySelector('[data-row="files"]')
    if (checks && files) files.before(checks)
    // 地図は、開いた中身の先頭（件数の行の下）に置く。押した件数の行を動かさないため
    const map = files?.querySelector('[class*="minimap"]')
    const opener = files?.querySelector("[aria-expanded]")
    if (map && opener) opener.after(map)
  }

  // 作業の記録を、最後のスライドの後ろへ移す（お願いの前）
  const moved = record ?? status
  if (moved && option !== "c") {
    const last = [...body.querySelectorAll('[data-report-region]:not([data-report-region="favor"])')].at(-1)
    last.after(moved)
    moved.classList.add("mock-moved")
    // 件数は頭の1行が言うので、記録の側では項目だけを出す
    total?.remove()
    if (moved.textContent.trim() === "") moved.remove()
  }
}
