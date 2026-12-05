// パターン別の主役のコンポーネントの見本を、実物の紙面の DOM に差し込む（撮影のページの中で動く）。
// 関数ごとの引数が、提案するコンポーネントの props に当たる。
window.reportPatterns = (() => {
  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }
  const esc = (value) => String(value).replace(/[&<>"]/g, (c) => ESCAPES[c])
  const inline = (value) => esc(value).replace(/`([^`]+)`/g, "<code>$1</code>")
  const caption = (number, text) =>
    text === undefined ? "" : `<div class="rp-caption"><b>${esc(number)}</b>${esc(text)}</div>`

  const CERTAINTY = {
    confirmed: '<span class="rp-tag is-ok">✓ 確認済み</span>',
    inferred: '<span class="rp-tag is-warn">〜 推測</span>',
    unverified: '<span class="rp-tag">？ 未確認</span>',
  }

  /** 原因の連鎖。症状から「なぜ」を掘り、根本の原因と対処までを1本の線で結ぶ。 */
  function causeChain(props) {
    const row = (role, item, classes, tag) => `
      <li class="rp-chain-row ${classes}">
        <span class="rp-chain-role">${esc(role)}</span>
        <span class="rp-chain-rail"><i class="rp-chain-dot"></i></span>
        <div>
          <p class="rp-chain-text">${inline(item.text)}</p>
          ${item.evidence === undefined ? "" : `<p class="rp-chain-evidence">${inline(item.evidence)}</p>`}
        </div>
        ${tag}
      </li>`
    const links = props.links.map((link, index) => {
      const root = index === props.links.length - 1
      return row(root ? "根本の原因" : "なぜ", link, root ? "is-root" : "", CERTAINTY[link.certainty])
    })
    const fix =
      props.fix === undefined
        ? ""
        : row(
            "対処",
            props.fix,
            `is-fix ${props.fix.state === "done" ? "" : "is-proposed"}`,
            props.fix.state === "done"
              ? '<span class="rp-tag is-ok">✓ 実施済み</span>'
              : '<span class="rp-tag is-warn">提案</span>',
          )
    const ruled =
      props.ruledOut.length === 0
        ? ""
        : `<div class="rp-chain-ruled"><span class="rp-chain-role">除外した仮説</span><ul>${props.ruledOut
            .map((item) => `<li><i>✕</i>${inline(item.hypothesis)}<span>　${inline(item.reason)}</span></li>`)
            .join("")}</ul></div>`
    return `<div class="rp rp-chain">
      <ol class="rp-chain-list ${props.fix === undefined ? "" : "has-fix"}">
        ${row("症状", props.symptom, "is-first", CERTAINTY.confirmed)}
        ${links.join("")}
        ${fix}
      </ol>
      ${ruled}
      ${caption(props.number, props.title)}
    </div>`
  }

  const STATUS = { ok: "✓", warn: "△", ng: "✕" }
  const value = (cell) =>
    typeof cell === "string"
      ? inline(cell)
      : `<span class="rp-st is-${cell.status}">${STATUS[cell.status]}</span>${inline(cell.text)}`

  /** 選択肢の比較。案ごとの列に、見本の画像・要旨・観点ごとの値・選択後の作業を縦に揃える。 */
  function optionCompare(props, images) {
    const rec = (option, extra) => `rp-opt-cell ${extra} ${option.recommended === true ? "is-rec" : ""} ${option.verdict === "reject" ? "is-dim" : ""}`
    const hasPictures = props.options.some((option) => option.picture !== undefined)
    const pictures = hasPictures
      ? `<div class="rp-opt-head"></div>${props.options
          .map((option) => `<div class="${rec(option, "is-pic is-top")}"><img alt="" src="${images[option.picture]}"></div>`)
          .join("")}`
      : ""
    const badge = (option) =>
      option.verdict === "adopt"
        ? '<span class="rp-opt-rec">採用</span>'
        : option.verdict === "reject"
          ? '<span class="rp-opt-verdict">不採用</span>'
          : option.recommended === true
            ? '<span class="rp-opt-rec">推奨</span>'
            : ""
    const names = `<div class="rp-opt-head">${hasPictures ? "" : "案"}</div>${props.options
      .map((option) => `<div class="${rec(option, hasPictures ? "" : "is-top")}"><div class="rp-opt-name">${esc(option.name)}${badge(option)}</div><div class="rp-opt-summary">${inline(option.summary)}</div></div>`)
      .join("")}`
    // 選択後の作業は「お願い」の札が示すので、既定では行を作らない（同じ情報を2か所に出さない）。
    const hasResults = props.resultLabel !== undefined
    const criteria = props.criteria
      .map(
        (criterion, row) =>
          `<div class="rp-opt-head is-line">${esc(criterion.name)}</div>${criterion.values
            .map((cell, index) => `<div class="${rec(props.options[index], `is-line ${!hasResults && row === props.criteria.length - 1 ? "is-bottom" : ""}`)}">${value(cell)}</div>`)
            .join("")}`,
      )
      .join("")
    const results = hasResults
      ? `<div class="rp-opt-head is-line">${esc(props.resultLabel)}</div>${props.options
          .map((option) => `<div class="${rec(option, "is-line is-result is-bottom")}">${inline(option.result)}</div>`)
          .join("")}`
      : ""
    return `<div class="rp rp-options" style="--n:${props.options.length}">
      <div class="rp-opt-grid">${pictures}${names}${criteria}${results}</div>
      ${caption(props.number, props.title)}
    </div>`
  }

  const BY = {
    user: '<span class="rp-by is-user">利用者が決定</span>',
    delegated: '<span class="rp-by">委任を受けて書き手が選択</span>',
    writer: '<span class="rp-by is-writer">書き手が選択・未確認</span>',
  }

  /** 決定の一覧。論点ごとに、決定・決定者・理由・不採用の案を1行に揃える。 */
  function decisions(props) {
    const rows = props.items
      .map(
        (item) => `<div class="rp-dec-row">
          <div class="rp-dec-topic">${esc(item.topic)}</div>
          <div>
            <p class="rp-dec-decision">${inline(item.decision)}</p>
            <p class="rp-dec-reason">${inline(item.reason)}</p>
            ${item.rejected === undefined ? "" : `<p class="rp-dec-rejected"><b>不採用</b>${item.rejected.map((r) => `${inline(r.name)}（${inline(r.reason)}）`).join("／")}</p>`}
          </div>
          ${BY[item.by]}
        </div>`,
      )
      .join("")
    return `<div class="rp"><div class="rp-dec">${rows}</div>${caption(props.number, props.title)}</div>`
  }

  const TASK_STATE = {
    ready: '<span class="rp-tag is-emph">● 着手可能</span>',
    blocked: '<span class="rp-tag">○ 依存の完了待ち</span>',
    done: '<span class="rp-tag is-ok">✓ 完了</span>',
    hold: '<span class="rp-tag is-warn">‖ 保留</span>',
  }

  /** タスクの依存図。書き手は ID と依存だけを渡し、題・難易度・状態はタスクの置き場から描く想定。 */
  function taskGraph(props) {
    const depth = new Map()
    const depthOf = (id) => {
      if (depth.has(id)) return depth.get(id)
      const parents = props.edges.filter(([, to]) => to === id).map(([from]) => from)
      const own = parents.length === 0 ? 0 : Math.max(...parents.map(depthOf)) + 1
      depth.set(id, own)
      return own
    }
    props.tasks.forEach((task) => depthOf(task.id))
    const columnCount = Math.max(...depth.values()) + 1
    const columns = Array.from({ length: columnCount }, (_, column) =>
      props.tasks
        .filter((task) => depth.get(task.id) === column)
        .map(
          (task) => `<div class="rp-task" data-task="${esc(task.id)}">
            <div class="rp-task-top"><span class="rp-task-id">${esc(task.id)}</span>${TASK_STATE[task.state]}</div>
            <div class="rp-task-title">${esc(task.title)}</div>
            <div class="rp-task-meta">${esc(task.meta)}</div>
          </div>`,
        )
        .join(""),
    )
    return `<div class="rp">
      <div class="rp-tasks" data-edges='${JSON.stringify(props.edges)}'>
        <svg class="rp-tasks-edges"></svg>
        ${columns.map((column) => `<div class="rp-tasks-col">${column}</div>`).join("")}
      </div>
      ${caption(props.number, props.title)}
    </div>`
  }

  /** タスクの依存図の矢印を、箱の位置から引く。 */
  function drawTaskEdges(root) {
    for (const graph of root.querySelectorAll(".rp-tasks")) {
      const svg = graph.querySelector("svg")
      const base = graph.getBoundingClientRect()
      const box = (id) => graph.querySelector(`[data-task="${id}"]`).getBoundingClientRect()
      svg.innerHTML = JSON.parse(graph.dataset.edges)
        .map(([from, to]) => {
          const a = box(from)
          const b = box(to)
          const x1 = a.right - base.left
          const y1 = a.top + a.height / 2 - base.top
          const x2 = b.left - base.left - 6
          const y2 = b.top + b.height / 2 - base.top
          const mid = (x1 + x2) / 2
          return `<path d="M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}"></path><polygon points="${x2 + 6},${y2} ${x2 - 1},${y2 - 4} ${x2 - 1},${y2 + 4}"></polygon>`
        })
        .join("")
    }
  }

  /** 確認済みの場面。主の前後の図と同じ場面を選ぶ小さな画像の並び。 */
  function shots(props, images) {
    const items = props.items
      .map(
        (item) => `<li class="rp-shot ${item.current === true ? "is-current" : ""}">
          <img alt="" src="${images[item.picture]}">
          <div class="rp-shot-label"><span class="rp-st is-${item.status}">${STATUS[item.status]}</span>${esc(item.label)}</div>
          <div class="rp-shot-sub">${esc(item.sub)}</div>
        </li>`,
      )
      .join("")
    return `<div class="rp"><ul class="rp-shots-grid" style="--n:${props.items.length}">${items}</ul>${caption(props.number, props.title)}</div>`
  }

  /** 所見の一覧。問いごとに、所見・確度・出どころを揃える。 */
  function findings(props) {
    const rows = props.items
      .map(
        (item) => `<div class="rp-find-row">
          <div>${CERTAINTY[item.certainty]}</div>
          <div>
            <p class="rp-find-q">${esc(item.question)}</p>
            <p class="rp-find-a">${inline(item.finding)}</p>
            <p class="rp-find-src">${inline(item.source)}</p>
          </div>
        </div>`,
      )
      .join("")
    return `<div class="rp">${rows}${caption(props.number, props.title)}</div>`
  }

  /** 計測値の分布。1回ごとの値を粒で並べ、中央値と目標を同じ軸に置く。 */
  function samples(props) {
    const width = 713
    const height = 118
    const left = 12
    const right = width - 12
    const baseline = 78
    const x = (v) => left + ((v - props.min) / (props.max - props.min)) * (right - left)
    const sorted = [...props.values].sort((a, b) => a - b)
    const median = (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.ceil((sorted.length - 1) / 2)]) / 2
    const stacks = new Map()
    const dots = sorted
      .map((v) => {
        const key = v.toFixed(1)
        const level = stacks.get(key) ?? 0
        stacks.set(key, level + 1)
        return `<circle class="dot" cx="${x(v)}" cy="${baseline - 10 - level * 13}" r="5"></circle>`
      })
      .join("")
    const ticks = []
    for (let v = props.min; v <= props.max + 1e-9; v += props.step) {
      ticks.push(`<line class="axis" x1="${x(v)}" y1="${baseline}" x2="${x(v)}" y2="${baseline + 5}"></line><text class="tick" x="${x(v)}" y="${baseline + 22}" text-anchor="middle">${v.toFixed(1)}</text>`)
    }
    return `<div class="rp rp-samples">
      <svg viewBox="0 0 ${width} ${height}" role="img">
        <line class="axis" x1="${left}" y1="${baseline}" x2="${right}" y2="${baseline}"></line>
        ${ticks.join("")}
        <line class="target" x1="${x(props.target.value)}" y1="14" x2="${x(props.target.value)}" y2="${baseline}"></line>
        <text class="target-label" x="${x(props.target.value) + 6}" y="24">${esc(props.target.label)}</text>
        ${dots}
        <line class="median" x1="${x(median)}" y1="14" x2="${x(median)}" y2="${baseline}"></line>
        <text class="median-label" x="${x(median) + 6}" y="24">中央値 ${median.toFixed(1)} ${esc(props.unit)}</text>
        <text class="tick" x="${right}" y="${baseline + 38}" text-anchor="end">${esc(props.axis)}</text>
      </svg>
      ${caption(props.number, props.title)}
    </div>`
  }

  /** 計測条件。数の帯のすぐ下に、回数・対象・計測の手段・日時を1行で添える。 */
  function conditions(props) {
    const items = props.items.map((item) => `<span class="rp-condition">${inline(item)}</span>`).join("<i>・</i>")
    return `<div class="rp rp-conditions"><span>計測条件</span><span>${items}</span></div>`
  }

  /** 停止の状況。停止位置・原因・残したものと戻したもの・再開の条件を決まった順で出す。 */
  function haltPoint(props) {
    const list = (items) => `<ul>${items.map((item) => `<li>${inline(item)}</li>`).join("")}</ul>`
    return `<div class="rp">
      <dl class="rp-halt">
        <dt>停止位置</dt><dd><span class="rp-halt-strong">${inline(props.stoppedAt)}</span></dd>
        <dt>原因</dt><dd>${inline(props.cause)}<p class="rp-chain-evidence">${inline(props.evidence)}</p></dd>
        <dt>現在の状態</dt><dd class="rp-halt-pair"><div><b>残したもの</b>${list(props.kept)}</div><div><b>戻したもの</b>${list(props.reverted)}</div></dd>
        <dt>再開の条件</dt><dd>${inline(props.needs)}</dd>
      </dl>
    </div>`
  }

  const RENDERERS = { causeChain, optionCompare, decisions, taskGraph, shots, findings, samples, conditions, haltPoint }

  /** 紙面の中の差し込む場所。 */
  function anchorOf(block, at) {
    if (at.kind === "lead") return { parent: block, before: block.children[1] ?? null }
    if (at.kind === "after-figure") return { parent: block, before: block.children[2] ?? null }
    if (at.kind === "after") {
      const target = block.querySelector(at.selector)
      if (target === null) throw new Error(`差し込む場所が無い: ${at.selector}`)
      return { parent: target.parentElement, before: target.nextSibling }
    }
    const marker = [...block.querySelectorAll("p")].find((p) => p.textContent.trim() === at.marker)
    if (marker === undefined) throw new Error(`目印の段落が無い: ${at.marker}`)
    return { parent: marker.parentElement, before: marker, remove: marker }
  }

  /** 差し込みの一覧を紙面に当てる。戻り値は主役の下端の位置（紙面の上端から）。 */
  function apply(inserts, images) {
    const face = document.querySelector('[class*="_main-step-face_"]')
    const block = face.querySelector('[class*="_detail-block_"]')
    let leadBottom = 0
    for (const insert of inserts) {
      const slot = document.createElement("div")
      slot.className = `rp-slot ${insert.at.kind === "marker" ? "is-section" : insert.tight === true ? "is-tight" : ""}`
      slot.dataset.component = insert.component
      slot.innerHTML = RENDERERS[insert.component](insert.props, images)
      const anchor = anchorOf(block, insert.at)
      anchor.parent.insertBefore(slot, anchor.before)
      anchor.remove?.remove()
      if (insert.at.kind === "lead") leadBottom = slot.getBoundingClientRect().bottom - face.getBoundingClientRect().top
    }
    drawTaskEdges(face)
    // 差し込んだ図と実物の図の番号を、紙面の上からの順に振り直す。
    let figureNumber = 0
    for (const label of face.querySelectorAll('.rp-caption b, [class*="_report-caption-number_"]')) {
      if (label.textContent.trim().startsWith("図")) {
        figureNumber += 1
        label.textContent = `図${figureNumber}`
      }
    }
    return leadBottom
  }

  /** 紙面の矩形。 */
  function clip() {
    const rect = document.querySelector('[class*="_main-step-face_"]').getBoundingClientRect()
    return { x: rect.left, y: rect.top, width: rect.width, height: rect.height }
  }

  return { apply, clip }
})()
