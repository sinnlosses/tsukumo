// 地図のレイヤーの切り替えの見本を、疑似セッションの実物の画面に差し込む。
// shoot.mjs がこのファイルと layers.css を読み込み、window.mapLayers.apply(設定, データ) を呼ぶ。
// React の持つ DOM は動かさない。足す・隠す（data-ml-off）・並べ替える（order）だけにし、clear() で元に戻す。
(() => {
  "use strict"

  const LENSES = [
    { id: "structure", label: "構造", question: "" },
    { id: "reason", label: "理由", question: "なぜこの境界で、なぜこの向きの依存か" },
    { id: "change", label: "変化", question: "何がいつ変わったか" },
    { id: "sign", label: "兆候", question: "どこを改善すると効果があるか" },
  ]
  const CAPTION = {
    reason: "濃いほど決定の記録が多い",
    change: "濃いほど30日の commits が多い",
    sign: "濃いほど兆候が多い（仮の値）",
  }

  // 兆候の仮の値。調査の記録「物差しの候補8種」の数え方で、2026-11-27 の試算の出力（集計期間は30日）から写した。
  // 検証の追従の「25% 未満」と、変更の集中・理由の網羅をモジュールの印にする範囲は、見本のために仮に置いた値。
  const TRIAL = {
    cycles: [
      {
        members: ["browser/character-view", "browser/conversation", "browser/dispatch", "browser/main-view"],
        closing: 5,
      },
      { members: ["shared/contract", "shared/protocol"] },
    ],
    hidden: [
      ["browser/character-view", "browser/main-view", 24],
      ["browser/main-view", "server/report", 18],
      ["browser/dispatch", "browser/frame", 13],
      ["browser/main-view", "server/session-driver", 13],
      ["browser/dispatch", "browser/task-board", 11],
      ["browser/dispatch", "server/session-driver", 11],
      ["browser/report", "server/report", 11],
      ["browser/support", "server/session-driver", 10],
      ["browser/app", "browser/task-board", 9],
      ["browser/frame", "browser/report", 9],
      ["browser/architecture-map", "server/architecture-map", 8],
      ["browser/app", "browser/current-work", 8],
      ["browser/achievement-page", "browser/conversation", 8],
      ["browser/achievement-page", "browser/main-view", 8],
      ["server/report", "server/work-plan", 8],
      ["browser/character-page", "browser/conversation", 8],
      ["server/report", "server/usage", 8],
      ["browser/conversation", "server/session-driver", 8],
      ["browser/support", "server/report", 8],
    ],
    unstable: [
      ["browser/ui", 16, 91],
      ["browser/support", 17, 141],
      ["shared/session", 29, 96],
      ["shared/report", 16, 114],
    ],
    concentrated: ["browser/main-view", "browser/report", "browser/conversation", "browser/support", "browser/app"],
    concentratedShare: "35.7%",
    untested: [
      ["shared/protocol", 10],
      ["browser/app", 11],
      ["browser/achievement-page", 19],
      ["server/usage", 23],
    ],
    unexplained: [
      "browser/main-view",
      "browser/conversation",
      "browser/support",
      "browser/app",
      "shared/report",
      "server/session-driver",
      "shared/session",
      "browser/dispatch",
      "browser/frame",
      "browser/character-view",
      "browser/task-board",
    ],
  }
  const KINDS = {
    cycle: { name: "循環依存", unit: "組", remedy: "依存の逆転、境界の分割、地図の定義の修正" },
    hidden: { name: "隠れた結合", unit: "組", remedy: "契約の明示、統合" },
    unstable: { name: "不安定な基盤", unit: "件", remedy: "安定した部分と変わる部分の分離" },
    concentrated: { name: "変更の集中", unit: "件", remedy: "モジュールの分割" },
    untested: { name: "検証の追従", unit: "件", remedy: "検証の手段の追加" },
    unexplained: { name: "理由の網羅", unit: "件", remedy: "決定の記録へのリンクの追加" },
  }
  const TRIAL_ITEMS = [
    ...TRIAL.cycles.map((cycle) => ({ kind: "cycle", modules: cycle.members, closing: cycle.closing })),
    ...TRIAL.hidden.map(([a, b, co]) => ({ kind: "hidden", modules: [a, b], co })),
    ...TRIAL.unstable.map(([id, dependents, commits]) => ({ kind: "unstable", modules: [id], dependents, commits })),
    ...TRIAL.concentrated.map((id) => ({ kind: "concentrated", modules: [id] })),
    ...TRIAL.untested.map(([id, ratio]) => ({ kind: "untested", modules: [id], ratio })),
    ...TRIAL.unexplained.map((id) => ({ kind: "unexplained", modules: [id] })),
  ]

  const SVG_NS = "http://www.w3.org/2000/svg"
  const escapeHtml = (value) =>
    String(value).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])
  const fromHtml = (html) => {
    const template = document.createElement("template")
    template.innerHTML = html.trim()
    const element = template.content.firstElementChild
    element.setAttribute("data-ml", "")
    return element
  }
  const svgElement = (name, attributes) => {
    const element = document.createElementNS(SVG_NS, name)
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value))
    element.setAttribute("data-ml", "")
    return element
  }

  /** 差し込んだものを全部外し、隠した・並べ替えた実物を戻す。 */
  function clear() {
    for (const node of document.querySelectorAll("[data-ml]")) node.remove()
    for (const node of document.querySelectorAll("[data-ml-off]")) node.removeAttribute("data-ml-off")
    for (const node of document.querySelectorAll("[data-ml-item]")) {
      node.style.order = ""
      node.style.paddingInlineStart = ""
      node.removeAttribute("data-ml-item")
    }
    for (const node of document.querySelectorAll("[data-ml-text]")) {
      node.innerHTML = node.getAttribute("data-ml-text")
      node.removeAttribute("data-ml-text")
    }
    for (const name of ["data-ml-head", "data-ml-root", "data-ml-form", "data-ml-tinted", "data-ml-step", "data-ml-edge"]) {
      for (const node of document.querySelectorAll(`[${name}]`)) node.removeAttribute(name)
    }
    const root = document.documentElement
    root.removeAttribute("data-ml-lens")
    root.removeAttribute("data-ml-grammar")
  }

  function apply(config, data) {
    clear()
    const context = contextOf(config, data)
    const root = document.documentElement
    root.setAttribute("data-ml-grammar", config.form === "overlay" ? "ink" : config.grammar)
    if (config.form !== "overlay") root.setAttribute("data-ml-lens", config.lens)
    const report = { edges: "" }
    applyTab(context)
    applyDialog(context, report)
    return report
  }

  function contextOf(config, data) {
    const views = Object.values(data.views).map((ready) => ready.view)
    const whole = views.find((view) => view.focus === undefined && view.level === 1)
    const lenses = config.signs === "absent" ? LENSES.filter((lens) => lens.id !== "sign") : LENSES
    const active = config.form === "overlay" ? config.overlays : config.lens === "structure" ? [] : [config.lens]
    const titles = new Map()
    for (const entry of data.index ?? []) titles.set(entry.id, entry.title)
    for (const view of views) for (const box of view.boxes) titles.set(box.id, box.title)
    return { config, views, whole, lenses, active, titles, overview: Object.values(data.views).find((ready) => ready.overview)?.overview }
  }

  // ---- データ ----

  const bigOf = (id) => id.split("/")[0]
  const titleOf = (context, id) => context.titles.get(id) ?? id
  /** またぐ相手は、大のモジュールの名前を頭に付ける。 */
  const partnerTitle = (context, id, selfId) =>
    bigOf(id) === bigOf(selfId) ? titleOf(context, id) : `${titleOf(context, bigOf(id))}の${titleOf(context, id)}`
  const inScope = (moduleId, scopeId) => moduleId === scopeId || moduleId.startsWith(`${scopeId}/`)
  const itemsOf = (scopeId) => TRIAL_ITEMS.filter((item) => item.modules.some((id) => inScope(id, scopeId)))

  function amountOf(context, layer, box) {
    if (layer === "reason") return (box.adrs ?? []).length
    if (layer === "change") return box.changeFrequency?.commitCount ?? 0
    return itemsOf(box.id).length
  }
  function stepOf(amount, max) {
    if (amount <= 0 || max <= 0) return 0
    if (amount >= (max * 2) / 3) return 3
    if (amount >= max / 3) return 2
    return 1
  }
  function viewOfDiagram(context, svg) {
    const ids = [...svg.querySelectorAll("g[data-box]")].map((g) => g.getAttribute("data-box"))
    return context.views.find((view) => view.boxes.length === ids.length && view.boxes.every((box) => ids.includes(box.id)))
  }
  /** 順位を比べる相手。フォーカスした図では中の子だけ、全体の図では外部を除く。 */
  function peersOf(view, box) {
    const inner = (other) => view.focus === undefined || inScope(other.id, view.focus.id)
    return view.boxes.filter((other) => other.changeFrequency !== undefined && !other.external && inner(other) === inner(box))
  }
  function groupedSigns(context, scopeId) {
    const groups = []
    for (const kind of Object.keys(KINDS)) {
      const items = itemsOf(scopeId).filter((item) => item.kind === kind)
      if (items.length > 0) groups.push({ kind, items, evidence: evidenceOf(context, kind, items, scopeId) })
    }
    return groups
  }
  const listed = (names, shown) => (names.length > shown ? `${names.slice(0, shown).join("・")}・ほか${names.length - shown}` : names.join("・"))
  function evidenceOf(context, kind, items, scopeId) {
    const medium = scopeId.includes("/")
    const members = [...new Set(items.flatMap((item) => item.modules).filter((id) => inScope(id, scopeId)))]
    const names = members.map((id) => titleOf(context, id))
    if (kind === "cycle") {
      if (!medium) return `${items.map((item) => listed(item.modules.map((id) => titleOf(context, id)), 4)).join(" / ")}`
      const others = items[0].modules.filter((id) => id !== scopeId).map((id) => titleOf(context, id))
      const closing = items[0].closing === undefined ? "" : `。輪を閉じる import は${items[0].closing}本`
      return `${others.join("・")}と輪になっている${closing}`
    }
    if (kind === "hidden") {
      if (!medium) {
        const inner = items.filter((item) => item.modules.every((id) => inScope(id, scopeId))).length
        return `${titleOf(context, scopeId)}の中 ${inner}組、ほかの大のモジュールとまたぐ ${items.length - inner}組`
      }
      const partners = items.map((item) => ({ id: item.modules.find((id) => id !== scopeId), co: item.co }))
      const head = partners.slice(0, 2).map((p) => `${partnerTitle(context, p.id, scopeId)}と${p.co}回`)
      const rest = partners.length > 2 ? `、ほか${partners.length - 2}組` : ""
      return `${head.join("、")}${rest}。30日に一緒に変わり、import は0本`
    }
    if (kind === "unstable") {
      if (!medium) return listed(names, 3)
      return `依存元 ${items[0].dependents}モジュール、30日で ${items[0].commits} commits`
    }
    if (kind === "concentrated") {
      if (!medium) return `変更の多い上位5のうち ${items.length}モジュール（上位5で全体の ${TRIAL.concentratedShare}）`
      return `変更の多い上位5に入る（上位5で全体の ${TRIAL.concentratedShare}）`
    }
    if (kind === "untested") {
      if (!medium) return items.map((item) => `${titleOf(context, item.modules[0])} ${item.ratio}%`).join("・")
      return `変更にテストの変更が伴った割合 ${items[0].ratio}%`
    }
    if (!medium) return `変更の多い上位15のうち ${items.length}モジュールに記録が無い`
    return "変更の多い上位15に入るが、決定の記録へのリンクが無い"
  }

  // ---- 説明の枠の項目 ----

  const section = (label, inner) => `<div class="ml-section"><span class="ml-label">${escapeHtml(label)}</span>${inner}</div>`
  const rows = (pairs) =>
    `<ul class="ml-rows">${pairs.map(([left, right]) => `<li class="ml-row"><span>${escapeHtml(left)}</span><span>${escapeHtml(right)}</span></li>`).join("")}</ul>`
  const line = (text) => `<span>${escapeHtml(text)}</span>`

  const records = (adrs) =>
    `<ul class="ml-rows">${adrs.map((adr) => `<li class="ml-record"><span class="ml-record-number">${escapeHtml(adr.number ?? "")}</span><span>${escapeHtml(adr.title)}</span></li>`).join("")}</ul>`

  function reasonParts(context, box, view) {
    const parts = []
    const adrs = box.adrs ?? []
    if (adrs.length > 0) {
      parts.push(section("決定の記録", records(adrs)))
    } else {
      const parent = view.focus === undefined ? undefined : context.whole?.boxes.find((other) => other.id === view.focus.id)
      parts.push(section("決定の記録", line("このモジュールを名指す記録は無い")))
      if (parent !== undefined && (parent.adrs ?? []).length > 0) {
        parts.push(section(`親の${parent.title}の決定の記録`, records(parent.adrs)))
      }
    }
    const intended = view.intendedEdges.filter((edge) => edge.from === box.id || edge.to === box.id)
    if (intended.length > 0) {
      const labelled = intended.filter((edge) => edge.label !== undefined)
      const named = rows(labelled.map((edge) => [edge.from === box.id ? `→ ${titleOf(context, edge.to)}` : `← ${titleOf(context, edge.from)}`, edge.label]))
      const rest = intended.length - labelled.length
      const restLine = rest === 0 ? "" : line(labelled.length === 0 ? `${rest}本（理由は書かれていない）` : `ほか ${rest}本（理由は書かれていない）`)
      parts.push(section("意図したつながり", `${labelled.length > 0 ? named : ""}${restLine}`))
    }
    return parts
  }
  function changeParts(context, box, view) {
    const frequency = box.changeFrequency
    if (frequency === undefined) return [section("変更頻度（30日）", line("外部のモジュールは集計の外"))]
    const peers = peersOf(view, box)
    const rank = peers.filter((other) => other.changeFrequency.commitCount > frequency.commitCount).length + 1
    return [
      section(
        "変更頻度（30日）",
        rows([
          ["commits", `${frequency.commitCount}件`],
          ["最終更新", frequency.lastChangedOn ?? "—"],
          ["この図での順", `${peers.length}モジュール中 ${rank}番目`],
        ]),
      ),
    ]
  }
  const TRIAL_NOTE = "仮の値（2026-11-27 の試算）"
  function signParts(context, scopeId) {
    const groups = groupedSigns(context, scopeId)
    const count = groups.reduce((sum, group) => sum + group.items.length, 0)
    if (count === 0) return [section("兆候", line("このモジュールに兆候は無い")), section("", line(TRIAL_NOTE))]
    // 件数の行の右に、入力欄へ渡すボタンを置く場所を空けておく（置く案のときだけ中身が入る）。
    const head = `<div class="ml-section"><span class="ml-sign-head"><span class="ml-label">兆候 ${count}件</span><span data-ml-ask-slot></span></span>${line(TRIAL_NOTE)}</div>`
    if (!scopeId.includes("/")) {
      // 大のモジュールは種類ごとの件数だけにする。根拠と対処は、場所である中のモジュールの側に出す。
      return [
        head,
        section("種類ごとの件数", rows(groups.map((group) => [KINDS[group.kind].name, `${group.items.length}${KINDS[group.kind].unit}`]))),
        section("", line("中のモジュールを選ぶと、根拠と対処が出る")),
      ]
    }
    return [
      head,
      ...groups.map(
        (group) =>
          `<div class="ml-sign"><span class="ml-sign-kind"><span>${KINDS[group.kind].name}</span><span>${group.items.length}${KINDS[group.kind].unit}</span></span>${line(group.evidence)}${line(`対処: ${KINDS[group.kind].remedy}`)}</div>`,
      ),
    ]
  }
  function layerParts(context, layer, box, view) {
    if (layer === "reason") return reasonParts(context, box, view)
    if (layer === "change") return changeParts(context, box, view)
    return signParts(context, box.id)
  }
  /** 大のモジュールの直下の子を、フォーカスした図から集める。図が1つでも欠ければ数えない。 */
  function innerModules(context) {
    const bigs = context.whole.boxes.filter((box) => !box.external)
    const found = bigs.map((big) => context.views.find((view) => view.focus?.id === big.id))
    if (found.some((view) => view === undefined)) return undefined
    return found.flatMap((view) => view.boxes.filter((box) => box.id.startsWith(`${view.focus.id}/`) && box.id.split("/").length === 2))
  }
  /** 何も選んでいないときの、リポジトリ全体の項目。 */
  function repositoryParts(context, layer) {
    const whole = context.whole
    if (layer === "reason") {
      const recorded = whole.boxes.filter((box) => (box.adrs ?? []).length > 0)
      const ordered = [...recorded.filter((box) => !box.external), ...recorded.filter((box) => box.external)]
      const pairs = ordered.map((box) => [box.title, box.adrs.map((adr) => adr.number).join("・")])
      const inner = innerModules(context)
      const innerLine =
        inner === undefined
          ? []
          : [section("", line(`中のモジュールは ${inner.length} のうち ${inner.filter((box) => (box.adrs ?? []).length > 0).length} に記録がある`))]
      return [section("決定の記録のあるモジュール", rows(pairs)), ...innerLine]
    }
    if (layer === "change") {
      const boxes = whole.boxes.filter((box) => box.changeFrequency !== undefined).sort((a, b) => b.changeFrequency.commitCount - a.changeFrequency.commitCount)
      return [section("変更の多い順（30日の commits）", rows(boxes.map((box) => [box.title, `${box.changeFrequency.commitCount}件`])))]
    }
    const counts = Object.keys(KINDS).map((kind) => [KINDS[kind].name, `${TRIAL_ITEMS.filter((item) => item.kind === kind).length}${KINDS[kind].unit}`])
    return [section(`兆候 ${TRIAL_ITEMS.length}件`, line(TRIAL_NOTE)), section("種類ごとの件数", rows(counts))]
  }
  function digestOf(context, layer, box, view) {
    if (box === undefined) {
      if (layer === "structure") return `モジュール ${context.whole.boxes.length}（外部 ${context.whole.boxes.filter((b) => b.external).length}）`
      if (layer === "reason") return `記録のあるモジュール ${context.whole.boxes.filter((b) => (b.adrs ?? []).length > 0).length}`
      if (layer === "change") {
        const busiest = context.whole.boxes.reduce((top, other) => ((other.changeFrequency?.commitCount ?? 0) > (top.changeFrequency?.commitCount ?? 0) ? other : top))
        return `30日の最多は${busiest.title}`
      }
      return `${TRIAL_ITEMS.length}件（仮）`
    }
    if (layer === "structure") return box.external ? "外部のモジュール" : `${box.fileCount?.toLocaleString("en-US") ?? "—"} files・子モジュール ${box.childCount ?? 0}`
    if (layer === "reason") return (box.adrs ?? []).length > 0 ? `決定の記録 ${box.adrs.length}件` : "決定の記録なし"
    if (layer === "change") return box.changeFrequency === undefined ? "集計の外" : `30日で ${box.changeFrequency.commitCount} commits`
    const count = itemsOf(box.id).length
    return count === 0 ? "なし（仮）" : `${count}件（仮）`
  }

  // ---- 地図のタブ ----

  const STRUCTURE_ITEMS = ["overview", "paths", "paths-more", "counts", "entry", "terms", "deps", "dependents"]

  function itemOf(element, box) {
    const name = String(element.getAttribute("class") ?? "")
    if (element.tagName === "H3") return "title"
    if (name.includes("panel-parent")) return "parent"
    if (name.includes("panel-text")) {
      const text = element.textContent
      if (box !== undefined && text === box.summary) return "summary"
      if (box !== undefined && text === box.purpose) return "purpose"
      return "overview"
    }
    if (name.includes("_counts_")) return "counts"
    if (element.tagName === "BUTTON") return "paths-more"
    const label = element.firstElementChild?.textContent ?? ""
    if (label === "パス") return "paths"
    if (label === "用語") return "terms"
    if (label === "ADR") return "adr"
    if (label.startsWith("依存先")) return "deps"
    if (label.startsWith("依存元")) return "dependents"
    if (label.startsWith("変更頻度")) return "change"
    if (label === "エントリポイント") return "entry"
    return "other"
  }

  function switchHtml(context) {
    const { config, lenses } = context
    if (config.form === "segment") {
      return `<div class="ml-seg ml-switch" role="radiogroup" aria-label="地図のレイヤー">${lenses
        .map((lens) => `<button type="button" role="radio" aria-checked="${lens.id === config.lens}" tabindex="${lens.id === config.lens ? 0 : -1}">${lens.label}</button>`)
        .join("")}</div>`
    }
    return `<div class="ml-toggles ml-switch" role="group" aria-label="重ねるレイヤー">${lenses
      .filter((lens) => lens.id !== "structure")
      .map((lens) => {
        const on = config.overlays.includes(lens.id)
        return `<button type="button" class="ml-toggle" aria-pressed="${on}" data-ml-layer="${lens.id}"><i class="ml-dot" data-on="${on}"></i>${lens.label}</button>`
      })
      .join("")}</div>`
  }
  function captionHtml(context) {
    const { config, active } = context
    if (active.length === 0) return ""
    if (config.form === "overlay") {
      return `<span class="ml-key">明るいモジュールに、選んだレイヤーの中身がある</span>`
    }
    return `<span class="ml-ramp" aria-hidden="true"><i></i><i></i><i></i></span><span>${CAPTION[config.lens]}</span>`
  }

  function applyTab(context) {
    const { config } = context
    const tab = document.querySelector('[class*="sidebar-tab-map"]')
    const head = tab?.querySelector('[class*="panel-head"]')
    const body = tab?.querySelector('[class*="panel-body"]')
    const svg = head?.querySelector('svg[data-testid="architecture-map-diagram"]')
    if (head == null || body == null || svg == null) return
    const view = viewOfDiagram(context, svg)
    const selectedId = svg.querySelector('g[data-box][data-selected="true"]')?.getAttribute("data-box")
    const box = view?.boxes.find((other) => other.id === selectedId)

    const caption = captionHtml(context)
    if (config.form !== "panel" || caption !== "") head.setAttribute("data-ml-head", "")
    if (config.form !== "panel") head.append(fromHtml(switchHtml(context)))
    if (caption !== "") head.append(fromHtml(`<p class="ml-caption">${caption}</p>`))
    if (view !== undefined) markDiagram(context, svg, view, selectedId, "mini")

    for (const child of [...body.children]) child.setAttribute("data-ml-item", itemOf(child, box))
    const realOf = (item) => [...body.children].filter((child) => child.getAttribute("data-ml-item") === item)
    const hide = (items) => {
      for (const item of items) for (const node of realOf(item)) node.setAttribute("data-ml-off", "")
    }
    const place = (html, order) => {
      const node = fromHtml(html)
      node.style.order = String(order)
      body.append(node)
      return node
    }
    const partsOf = (layer) => (box === undefined ? repositoryParts(context, layer) : layerParts(context, layer, box, view))
    // 決定の記録は、実物の行（14px のボタン）を隠し、説明の枠のほかの行と同じ 12px の行で出し直す。
    hide(["adr"])
    // 目的の置き場。head は名前・役割と同じ頭に置いてどのレイヤーでも出し、structure・reason はそのレイヤーでだけ出す。
    const purposeLayer = config.purposeIn

    /** 入力欄へ渡すボタン。「広げる」の実物のボタンを写して字だけ替え、見た目を画面のボタンとそろえる。 */
    const askButton = (label, name) => {
      const expand = head.querySelector(":scope > button")
      if (expand == null) return undefined
      const ask = expand.cloneNode(true)
      ask.setAttribute("data-ml", "")
      ask.setAttribute("aria-label", name)
      ask.setAttribute("class", [...ask.classList].filter((token) => !token.includes("panel-expand")).join(" ") + " ml-ask")
      const texts = ask.querySelectorAll("span span")
      if (texts.length > 0) texts[0].textContent = label
      return ask
    }
    if (config.ask === "title" && box !== undefined) {
      const title = realOf("title")[0]
      const ask = askButton("聞く", `${box.title}について聞く`)
      if (title !== undefined && ask !== undefined) title.append(ask)
    }

    if (config.form === "segment") {
      const layer = config.lens
      if (layer === "structure") {
        hide(["change", ...(purposeLayer === "reason" ? ["purpose"] : [])])
        return
      }
      hide([...STRUCTURE_ITEMS, "change", ...(purposeLayer === "head" || layer === purposeLayer ? [] : ["purpose"])])
      for (const part of partsOf(layer)) place(part, 10)
      if (config.ask === "sign" && box !== undefined) {
        const slot = body.querySelector("[data-ml-ask-slot]")
        const ask = askButton("兆候について聞く", `${box.title}の兆候について聞く`)
        if (slot != null && ask !== undefined) slot.append(ask)
      }
      return
    }

    if (config.form === "overlay") {
      hide(["change", ...(purposeLayer === "reason" && !config.overlays.includes("reason") ? ["purpose"] : [])])
      for (const item of STRUCTURE_ITEMS) for (const node of realOf(item)) node.style.order = "50"
      if (purposeLayer === "structure") for (const node of realOf("purpose")) node.style.order = "50"
      config.overlays.forEach((layer, index) => {
        const lens = LENSES.find((other) => other.id === layer)
        const order = 10 + index * 10
        // 実物の目的の段は差し込んだ見出しより前の兄弟なので、見出しの順を1つ手前にして頭に出す。
        place(`<div class="ml-layer-heading" data-ml-layer="${layer}"><i class="ml-dot" data-on="true"></i>${lens.label}</div>`, order - 1)
        if (layer === "reason" && purposeLayer === "reason") for (const node of realOf("purpose")) node.style.order = String(order)
        for (const part of partsOf(layer)) place(part, order)
      })
      if (config.overlays.length > 0) place(`<div class="ml-layer-heading"><i class="ml-dot" data-on="true"></i>構造</div>`, 49)
      return
    }

    // 説明の枠の見出しで切り替える形。見出しの行と、開いた段の中身を order で縦に並べる。
    hide(["change"])
    context.lenses.forEach((lens, index) => {
      const order = 10 + index * 10
      const selected = lens.id === config.lens
      const chevron = selected ? '<path d="m6 9 6 6 6-6"/>' : '<path d="m9 18 6-6-6-6"/>'
      // 開いた段は中身に同じ数が出るので、見出しの要約は閉じた段にだけ出す。
      const digest = selected ? "" : escapeHtml(digestOf(context, lens.id, box, view))
      place(
        `<button type="button" class="ml-tab" aria-expanded="${selected}"><svg viewBox="0 0 24 24" aria-hidden="true">${chevron}</svg><span class="ml-tab-name">${lens.label}</span><span class="ml-tab-digest">${digest}</span></button>`,
        order,
      )
      const own = lens.id === "structure" ? STRUCTURE_ITEMS : []
      const items = lens.id === purposeLayer ? ["purpose", ...own] : own
      for (const item of items) {
        for (const node of realOf(item)) {
          if (selected) {
            node.style.order = String(order + 1)
            node.style.paddingInlineStart = "30px"
          } else {
            node.setAttribute("data-ml-off", "")
          }
        }
      }
      if (selected && lens.id !== "structure") {
        const inner = partsOf(lens.id).join("")
        if (inner !== "") place(`<div class="ml-tabpanel">${inner}</div>`, order + 2)
      }
    })
  }

  // ---- 広げた地図 ----

  function applyDialog(context, report) {
    const { config, active } = context
    const dialog = document.querySelector('[role="dialog"][aria-label="アーキテクチャの地図"]')
    const svg = dialog?.querySelector('svg[data-testid="architecture-map-diagram"]')
    if (dialog == null || svg == null) return
    const view = viewOfDiagram(context, svg)
    if (view === undefined) return
    const selectedId = svg.querySelector('g[data-box][data-selected="true"]')?.getAttribute("data-box")

    if (config.form !== "panel") {
      const controls = dialog.querySelector('[class*="expanded-controls"]')
      controls?.prepend(fromHtml(`<span class="ml-head-switch">${switchHtml(context)}</span>`))
    }
    const legend = dialog.querySelector('[class*="expanded-legend"]')
    if (legend != null && active.length > 0) {
      const [question, key] = legend.children
      question.setAttribute("data-ml-text", question.innerHTML)
      key.setAttribute("data-ml-text", key.innerHTML)
      if (config.form === "overlay") {
        question.textContent = "構造の図に、選んだレイヤーの印を重ねている"
        key.innerHTML = `<span class="ml-legend-key">${active
          .map((layer) => `<span class="ml-key" data-ml-layer="${layer}"><i class="ml-dot" data-on="true"></i>${LENSES.find((lens) => lens.id === layer).label}</span>`)
          .join("")}</span>`
      } else {
        question.textContent = LENSES.find((lens) => lens.id === config.lens).question
        key.innerHTML = `<span class="ml-legend-key"><span class="ml-ramp" aria-hidden="true"><i></i><i></i><i></i></span>${CAPTION[config.lens]}</span>`
      }
    }

    if (config.viewport !== undefined) viewport(config.viewport)
    markDiagram(context, svg, view, selectedId, "full")
    report.edges = markEdges(context, svg, view, selectedId)
    if (active.includes("sign")) drawPairSigns(context, svg, view, selectedId)
  }

  // ---- 図の印 ----

  function markDiagram(context, svg, view, selectedId, form) {
    const { config, active } = context
    svg.setAttribute("data-ml-root", "")
    svg.setAttribute("data-ml-form", form)
    if (active.length === 0) return
    svg.setAttribute("data-ml-tinted", "")
    const maxOf = (layer) => Math.max(...view.boxes.map((box) => amountOf(context, layer, box)))
    for (const group of svg.querySelectorAll("g[data-box]")) {
      const box = view.boxes.find((other) => other.id === group.getAttribute("data-box"))
      if (box === undefined) continue
      if (config.form === "overlay") {
        // 重ねる形の濃淡は「中身があるか」の1段だけ。ミニマップは字が出せないので、1段濃くして見分けを付ける。
        const filled = active.some((layer) => amountOf(context, layer, box) > 0)
        group.setAttribute("data-ml-step", filled ? (form === "mini" ? "2" : "1") : "0")
        if (form === "full") drawSlots(context, group, box)
        continue
      }
      const layer = config.lens
      group.setAttribute("data-ml-step", String(stepOf(amountOf(context, layer, box), maxOf(layer))))
      if (form === "full") drawLines(context, group, linesOf(context, layer, box))
    }
  }

  function linesOf(context, layer, box) {
    if (layer === "reason") {
      const adrs = box.adrs ?? []
      if (adrs.length === 0) return [{ text: "決定の記録なし", name: "ml-box-none" }]
      return [{ text: `決定の記録 ${adrs.length}件`, name: "ml-box-line" }, ...adrs.map((adr) => ({ text: `${adr.number} ${adr.title}`, name: "ml-box-sub", clip: true }))]
    }
    if (layer === "change") {
      const frequency = box.changeFrequency
      if (frequency === undefined) return [{ text: "集計の外", name: "ml-box-none" }]
      return [
        { text: `${frequency.commitCount} commits`, name: "ml-box-line" },
        { text: `最終 ${frequency.lastChangedOn ?? "—"}`, name: "ml-box-sub" },
      ]
    }
    const groups = groupedSigns(context, box.id)
    const count = groups.reduce((sum, group) => sum + group.items.length, 0)
    if (count === 0) return [{ text: "兆候なし", name: "ml-box-none" }]
    const kinds = groups.map((group) => (group.items.length > 1 ? `${KINDS[group.kind].name} ${group.items.length}` : KINDS[group.kind].name))
    return [{ text: `兆候 ${count}件`, name: "ml-box-line" }, { text: kinds.join("・"), name: "ml-box-sub", wrap: true }]
  }

  /** 全角を1、半角を0.56として数えた幅で、字を行に割る。 */
  function wrapText(text, maxUnits) {
    const lines = []
    let current = ""
    let width = 0
    for (const char of text) {
      const unit = char.charCodeAt(0) < 0x2000 ? 0.56 : 1
      if (width + unit > maxUnits && current !== "") {
        lines.push(current)
        current = ""
        width = 0
      }
      current += char
      width += unit
    }
    if (current !== "") lines.push(current)
    return lines
  }

  function boxGeometry(group) {
    const rect = group.querySelector(":scope > rect")
    const title = group.querySelector('text[class*="box-title"]')
    const spans = title.querySelectorAll("tspan")
    return {
      x: Number(rect.getAttribute("x")),
      y: Number(rect.getAttribute("y")),
      width: Number(rect.getAttribute("width")),
      height: Number(rect.getAttribute("height")),
      textX: Number(spans[0].getAttribute("x")),
      baseline: Number(spans[spans.length - 1].getAttribute("y")),
      clip: title.getAttribute("clip-path"),
    }
  }

  function drawLines(context, group, lines) {
    const geometry = boxGeometry(group)
    const maxUnits = (geometry.width - 36) / 12
    const first = geometry.baseline + 21
    // 名前の1行だけの低いモジュール（外部のモジュール）には行を足さず、濃淡だけで出す。
    const room = Math.floor((geometry.y + geometry.height - 6 - first) / 17) + 1
    if (room <= 0) return
    const laid = lines.flatMap((entry) => {
      if (!entry.wrap) return [entry]
      const pieces = wrapText(entry.text, maxUnits)
      return pieces.map((text, index) => ({ ...entry, text, more: index < pieces.length - 1 }))
    })
    const shown = laid.slice(0, room)
    const last = shown[shown.length - 1]
    // 折り返した行の続きがモジュールに入りきらないときだけ、最後に見える行の末尾を「…」にする。
    if (laid.length > room && last.more) shown[shown.length - 1] = { ...last, text: `${[...last.text].slice(0, -1).join("")}…` }
    const text = svgElement("text", geometry.clip === null ? {} : { "clip-path": geometry.clip })
    shown.forEach((entry, index) => {
      const span = document.createElementNS(SVG_NS, "tspan")
      span.setAttribute("x", String(geometry.textX))
      span.setAttribute("y", String(first + index * 17))
      span.setAttribute("class", entry.name)
      span.textContent = entry.text
      text.append(span)
    })
    group.append(text)
  }

  /** 重ねる形のモジュール。選んだレイヤーごとに、丸と値を横に並べる。 */
  function drawSlots(context, group, box) {
    const { active } = context
    const geometry = boxGeometry(group)
    const y = geometry.baseline + 21
    // 名前の1行だけの低いモジュール（外部のモジュール）には並べない。
    if (y > geometry.y + geometry.height - 6) return
    const holder = svgElement("g", {})
    let x = geometry.textX
    for (const layer of active) {
      const amount = amountOf(context, layer, box)
      const label = layer === "reason" ? (amount > 0 ? `記録 ${amount}` : "記録 —") : layer === "change" ? (box.changeFrequency === undefined ? "—" : String(amount)) : amount > 0 ? `兆候 ${amount}` : "兆候 —"
      const dot = document.createElementNS(SVG_NS, "circle")
      dot.setAttribute("cx", String(x + 4))
      dot.setAttribute("cy", String(y - 4))
      dot.setAttribute("r", "4")
      dot.setAttribute("class", "ml-slot-dot")
      dot.setAttribute("data-ml-layer", layer)
      const text = document.createElementNS(SVG_NS, "text")
      text.setAttribute("x", String(x + 12))
      text.setAttribute("y", String(y))
      text.setAttribute("class", amount > 0 ? "ml-box-line" : "ml-box-none")
      text.textContent = label
      holder.append(dot, text)
      x += 12 + wrapWidth(label) * 13 + 12
    }
    group.append(holder)
  }
  const wrapWidth = (text) => [...text].reduce((sum, char) => sum + (char.charCodeAt(0) < 0x2000 ? 0.56 : 1), 0)

  /**
   * エッジを、指したモジュールにつながるものだけ今の濃さにし、ほかを薄い線だけにする。
   * エッジの並びは図のデータの「実際のエッジ、意図したエッジ」の順と同じなので、位置で対応づける。
   * 対応が合っているかは、線の両端がモジュールの縁に乗っているかで数えて返す。
   */
  function markEdges(context, svg, view, selectedId) {
    const { config, active } = context
    const groups = [...svg.querySelectorAll("g[data-edge]")]
    const edges = [...view.edges, ...view.intendedEdges]
    if (groups.length !== edges.length) return `mismatch ${groups.length}/${edges.length}`
    const rects = new Map([...svg.querySelectorAll("g[data-box]")].map((group) => [group.getAttribute("data-box"), boxGeometry(group)]))
    const near = (rect, x, y) => x >= rect.x - 2 && x <= rect.x + rect.width + 2 && y >= rect.y - 2 && y <= rect.y + rect.height + 2
    let matched = 0
    const cycleMembers = active.includes("sign") ? TRIAL.cycles.map((cycle) => cycle.members) : []
    groups.forEach((group, index) => {
      const edge = edges[index]
      const lineElement = group.querySelector("line")
      const from = rects.get(edge.from)
      const to = rects.get(edge.to)
      if (lineElement != null && from !== undefined && to !== undefined) {
        const startsOn = near(from, Number(lineElement.getAttribute("x1")), Number(lineElement.getAttribute("y1")))
        const endsOn = near(to, Number(lineElement.getAttribute("x2")), Number(lineElement.getAttribute("y2")))
        if (startsOn && endsOn) matched += 1
      }
      const actual = index < view.edges.length
      const pointed = selectedId !== undefined && (edge.from === selectedId || edge.to === selectedId)
      const undeclared = group.getAttribute("data-edge") === "undeclared"
      const inCycle = actual && cycleMembers.some((members) => members.includes(edge.from) && members.includes(edge.to))
      group.setAttribute("data-ml-edge", inCycle ? "cycle" : undeclared || strongIn(config, actual, pointed, edge) ? "strong" : "thin")
      // 理由のレイヤーでは、意図したエッジのラベル（理由の字）を、モジュールより手前に写して読めるようにする。
      const label = group.querySelector("text")
      if (config.form !== "overlay" && config.lens === "reason" && !actual && edge.label !== undefined && label != null && lineElement != null) {
        const copy = label.cloneNode(true)
        copy.setAttribute("data-ml", "")
        copy.setAttribute("class", `${label.getAttribute("class") ?? ""} ml-edge-reason`)
        // 線の中点はほかのモジュールの下に入ることがあるので、字は両端のモジュールのあいだのすき間の中央に置く。
        const [x1, y1, x2, y2] = ["x1", "y1", "x2", "y2"].map((name) => Number(lineElement.getAttribute(name)))
        const gap = from !== undefined && to !== undefined && to.x > from.x + from.width ? (from.x + from.width + to.x) / 2 : (x1 + x2) / 2
        const along = x2 === x1 ? 0.5 : Math.min(0.85, Math.max(0.15, (gap - x1) / (x2 - x1)))
        copy.setAttribute("x", String(x1 + along * (x2 - x1)))
        copy.setAttribute("y", String(y1 + along * (y2 - y1) + 4))
        copy.setAttribute("text-anchor", "middle")
        svg.append(copy)
        group.setAttribute("data-ml-edge", "reason")
      }
    })
    return `${matched}/${edges.length}`
  }

  /**
   * 今の濃さで描くエッジ。レイヤーの問いに関わるものだけにする。
   * 構造は指したモジュールのエッジ、理由は指したモジュールの意図したエッジとラベルのあるエッジ、変化と兆候は無し（兆候の輪は別に描く）。
   * 重ねる形は、構造と同じ。
   */
  function strongIn(config, actual, pointed, edge) {
    if (config.form === "overlay" || config.lens === "structure") return pointed
    if (config.lens === "reason") return !actual && (pointed || edge.label !== undefined)
    return false
  }

  /** 選んだモジュールの隠れた結合を、相手のモジュールとの点線で描く。図に相手がいない組は説明の枠だけに出る。 */
  function drawPairSigns(context, svg, view, selectedId) {
    if (selectedId === undefined) return
    const groups = new Map([...svg.querySelectorAll("g[data-box]")].map((group) => [group.getAttribute("data-box"), group]))
    const self = groups.get(selectedId)
    if (self === undefined) return
    const firstBox = svg.querySelector("g[data-box]")
    const a = boxGeometry(self)
    for (const item of TRIAL_ITEMS.filter((other) => other.kind === "hidden" && other.modules.includes(selectedId))) {
      const partner = groups.get(item.modules.find((id) => id !== selectedId))
      if (partner === undefined) continue
      const b = boxGeometry(partner)
      const start = { x: a.x + a.width / 2, y: a.y + a.height / 2 }
      const end = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
      const from = exitPoint(a, start, end)
      const to = exitPoint(b, end, start)
      const link = svgElement("line", { x1: from.x, y1: from.y, x2: to.x, y2: to.y, class: "ml-link" })
      svg.insertBefore(link, firstBox)
      const label = svgElement("text", { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 + 4, "text-anchor": "middle", class: "ml-link-label" })
      label.textContent = `一緒に ${item.co}回`
      svg.append(label)
    }
  }
  /** モジュールの中心から相手へ向かう線が、モジュールの縁を出る点。 */
  function exitPoint(rect, from, to) {
    const dx = to.x - from.x
    const dy = to.y - from.y
    const scaleX = dx === 0 ? Infinity : rect.width / 2 / Math.abs(dx)
    const scaleY = dy === 0 ? Infinity : rect.height / 2 / Math.abs(dy)
    const scale = Math.min(scaleX, scaleY)
    return { x: from.x + dx * scale, y: from.y + dy * scale }
  }

  /**
   * 広げた地図の倍率と位置を、始めの倍率を決める先行するタスクの形に置き直す。
   * 枠の大きさが変わると画面が全体を収める倍率へ書き戻すので、撮る側は差し込みが落ち着いてからもう一度呼ぶ。
   */
  function viewport({ scale, left, top }) {
    const content = document.querySelector('[role="dialog"][aria-label="アーキテクチャの地図"] [class*="expanded-content"]')
    if (content != null) content.style.transform = `translate(${-left * scale}px, ${-top * scale}px) scale(${scale})`
  }

  window.mapLayers = { apply, clear, viewport }
})()
