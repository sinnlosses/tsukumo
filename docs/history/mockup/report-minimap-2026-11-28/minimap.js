// 見本の差し込み。レポートの変えたファイルの節のミニマップの所に、候補の形を組んで置く。
// window.reportMinimap.apply(設定, データ) で差し替え、設定が null なら今の画面へ戻す。
// 設定: form（a 大の箱の中に描く・b 潜った図・c 図の横に並べる）・many（all 全部・top 上位と残りの数）・ask（none 置かない・pick 選んだ行・foot 図の下）・pick（中のモジュールを1つ選んだ形）
;(() => {
  const TOP = { a: 3, b: 1, c: 5 }

  let host
  const minimap = () => {
    if (host !== undefined && host.isConnected) return host
    const found = [...document.querySelectorAll('[class^="_minimap_"], [class*=" _minimap_"]')].find((node) =>
      node.querySelector('[data-testid="architecture-map-diagram"]'),
    )
    if (found === undefined) throw new Error("レポートのミニマップが見つからない")
    host = found
    return found
  }

  const el = (tag, className, text) => {
    const node = document.createElement(tag)
    if (className !== undefined) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }

  /** 箱ごとの件数。大の段は boxes の先頭、中の段は2つ目で数える（大の直下のファイルは中に入れない）。 */
  const countsOf = (data) => {
    const kindOf = new Map(data.changed.map((file) => [file.path, file.change]))
    const large = new Map()
    const mid = new Map()
    const bump = (table, id, kind) => {
      const count = table.get(id) ?? { added: 0, other: 0 }
      table.set(id, kind === "added" ? { ...count, added: count.added + 1 } : { ...count, other: count.other + 1 })
    }
    for (const file of data.map.files) {
      const kind = kindOf.get(file.path)
      bump(large, file.boxes[0], kind)
      if (file.boxes[1] !== undefined) bump(mid, file.boxes[1], kind)
    }
    return { large, mid }
  }
  const total = (count) => count.added + count.other
  const kindOf = (count) => (count === undefined || total(count) === 0 ? "none" : count.other === 0 ? "added" : "modified")
  const label = (count) => (kindOf(count) === "added" ? `+${count.added}` : String(total(count)))

  /** 変えた大のモジュールを件数の多い順に。同数は全体の図の並び順。 */
  const changedLarge = (data, counts) =>
    data.map.view.boxes.filter((box) => counts.large.has(box.id)).sort((x, y) => total(counts.large.get(y.id)) - total(counts.large.get(x.id)))

  /** 大の1つの中の変えた中のモジュールを、件数の多い順に（表示名つき）。 */
  const changedMid = (data, counts, largeId) => {
    const view = data.focusViews[largeId]
    if (view === undefined) return []
    return view.boxes
      .filter((box) => counts.mid.has(box.id))
      .map((box) => ({ id: box.id, title: box.title, count: counts.mid.get(box.id) }))
      .sort((x, y) => total(y.count) - total(x.count))
  }

  /** 中のモジュール1つの札。色は変更が黄・追加が緑の今の文法、件数は今の大の箱と同じ書き方。 */
  const chip = (mid, picked) => {
    const node = el("span", "rm-chip")
    node.dataset.change = kindOf(mid.count)
    if (picked) node.dataset.picked = "true"
    node.setAttribute("role", "button")
    node.setAttribute("tabindex", "0")
    node.append(el("span", "rm-chip-title", mid.title))
    if (mid.count !== undefined && total(mid.count) > 0) node.append(el("span", "rm-chip-count", label(mid.count)))
    return node
  }
  const rest = (n, unit = "つ") => el("span", "rm-rest", `ほか ${n} ${unit}`)

  const pickedOf = (data, counts) => {
    const first = changedLarge(data, counts)[0]
    return first === undefined ? undefined : changedMid(data, counts, first.id)[0]
  }

  /** 選んだ中のモジュールの絞りの行（今の「◯◯ の n 件」と同じ形）。ask が pick なら、行の右端に聞くボタン。 */
  const pickRow = (picked, ask) => {
    const row = el("div", "rm-pick-row")
    row.append(el("span", "rm-pick-text", `${picked.title} の ${total(picked.count)} 件`))
    if (ask === "pick") row.append(askButton("このモジュールについて聞く"))
    return row
  }
  const askButton = (text) => {
    const button = el("button", "rm-ask")
    button.type = "button"
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg")
    icon.setAttribute("viewBox", "0 0 16 16")
    icon.setAttribute("aria-hidden", "true")
    icon.innerHTML = '<path d="M3 3.5h10v6.5H7.5L4.5 12.5V10H3z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>'
    button.append(icon, el("span", undefined, text))
    return button
  }

  // ---- A: 全体の図の箱の中に、変えた中のモジュールを描く ----
  // 今の図の箱と区画の枠の位置から格子を組み、変えた箱だけを中身に合わせて伸ばす（並びは今の図のまま）
  const formA = (data, counts, config, picked, diagram) => {
    const root = el("div", "rm rm-a")
    const viewWidth = Number(diagram.getAttribute("viewBox").split(" ")[2])
    const scale = Math.min(diagram.getBoundingClientRect().width / viewWidth, 1.4)
    const num = (node, name) => Number(node.getAttribute(name))
    const rectOf = (node) => ({ x: num(node, "x"), y: num(node, "y"), w: num(node, "width"), h: num(node, "height") })
    const lanes = [...diagram.querySelectorAll("g[data-lane]")].map((g) => ({
      kind: "lane",
      g,
      title: g.querySelector("text")?.textContent ?? "",
      ...rectOf(g.querySelector(":scope > rect")),
    }))
    const boxes = [...diagram.querySelectorAll("g[data-box]")].map((g) => ({ kind: "box", g, ...rectOf(g.querySelector(":scope > rect")) }))
    // 区画の枠の中の箱は、枠の中に縦に積む（格子の線にしない。伸びた行に引かれて離れないように）
    const inside = (box, lane) => box.x >= lane.x && box.y >= lane.y && box.x + box.w <= lane.x + lane.w && box.y + box.h <= lane.y + lane.h
    for (const lane of lanes) lane.children = boxes.filter((box) => inside(box, lane)).sort((x, y) => x.y - y.y)
    const nested = new Set(lanes.flatMap((lane) => lane.children))
    const items = [...lanes, ...boxes.filter((box) => !nested.has(box))]
    const linesOf = (values) =>
      [...values].sort((x, y) => x - y).reduce((lines, value) => (lines.length > 0 && value - lines.at(-1) < 2 ? lines : [...lines, value]), [])
    const xs = linesOf(items.flatMap((item) => [item.x, item.x + item.w]))
    const ys = linesOf(items.flatMap((item) => [item.y, item.y + item.h]))
    const at = (lines, value) => lines.findIndex((line) => Math.abs(line - value) < 2) + 1
    root.style.width = `${viewWidth * scale}px`
    root.style.gridTemplateColumns = xs.slice(1).map((x, index) => `${x - xs[index]}fr`).join(" ")
    root.style.gridTemplateRows = ys.slice(1).map((y, index) => `minmax(${(y - ys[index]) * scale}px, auto)`).join(" ")
    const viewBoxes = new Map(data.map.view.boxes.map((box) => [box.id, box]))
    const toned = (cell, g) => {
      const tone = g.getAttribute("style")
      if (tone !== null) cell.setAttribute("style", `${cell.getAttribute("style") ?? ""};${tone}`)
    }
    const boxCell = (item) => {
      const cell = el("div", "rm-a-box")
      toned(cell, item.g)
      const box = viewBoxes.get(item.g.dataset.box)
      const count = counts.large.get(box.id)
      cell.dataset.rmBox = box.id
      cell.dataset.change = kindOf(count)
      cell.dataset.external = String(box.external)
      cell.dataset.laneBox = item.g.dataset.laneBox
      const head = el("div", "rm-a-head")
      head.append(el("span", "rm-a-title", box.title))
      if (count !== undefined) head.append(el("span", "rm-a-count", label(count)))
      cell.append(head)
      if (count !== undefined) {
        const mids = changedMid(data, counts, box.id)
        const shown = config.many === "top" ? mids.slice(0, TOP.a) : mids
        const list = el("div", "rm-chips")
        for (const mid of shown) list.append(chip(mid, picked?.id === mid.id))
        if (shown.length < mids.length) list.append(rest(mids.length - shown.length))
        cell.append(list)
      }
      return cell
    }
    for (const item of items) {
      const cell = item.kind === "lane" ? el("div", "rm-a-lane") : boxCell(item)
      cell.style.gridColumn = `${at(xs, item.x)} / ${at(xs, item.x + item.w)}`
      cell.style.gridRow = `${at(ys, item.y)} / ${at(ys, item.y + item.h)}`
      if (item.kind === "lane") {
        toned(cell, item.g)
        cell.dataset.laneKind = item.g.dataset.laneKind
        cell.append(el("span", "rm-a-lane-title", item.title))
        for (const child of item.children) cell.append(boxCell(child))
      }
      root.append(cell)
    }
    const declared = data.map.view.edges.map((edge) => ({ ...edge, intended: false }))
    const intended = (data.map.view.intendedEdges ?? [])
      .filter((edge) => !declared.some((other) => other.from === edge.from && other.to === edge.to))
      .map((edge) => ({ ...edge, intended: true }))
    root.rmAfter = () => drawEdges(root, [...declared, ...intended])
    return root
  }

  /** 箱の中心どうしを結ぶ矢印を、箱の縁で切って描く（伸ばしたあとの位置で）。 */
  const drawEdges = (root, edges) => {
    const ns = "http://www.w3.org/2000/svg"
    const svg = document.createElementNS(ns, "svg")
    svg.setAttribute("class", "rm-a-edges")
    svg.innerHTML =
      '<defs><marker id="rm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs>'
    const base = root.getBoundingClientRect()
    const boxOf = (id) => {
      const node = root.querySelector(`[data-rm-box="${CSS.escape(id)}"]`)
      if (node === null) return undefined
      const rect = node.getBoundingClientRect()
      return { cx: rect.x - base.x + rect.width / 2, cy: rect.y - base.y + rect.height / 2, hw: rect.width / 2, hh: rect.height / 2 }
    }
    const cut = (box, dx, dy) => Math.min(dx === 0 ? Infinity : box.hw / Math.abs(dx), dy === 0 ? Infinity : box.hh / Math.abs(dy))
    for (const edge of edges) {
      const from = boxOf(edge.from)
      const to = boxOf(edge.to)
      if (from === undefined || to === undefined) continue
      const dx = to.cx - from.cx
      const dy = to.cy - from.cy
      const start = cut(from, dx, dy) + 0.02
      const end = 1 - cut(to, dx, dy) - 0.02
      if (end <= start) continue
      const line = document.createElementNS(ns, "line")
      line.setAttribute("x1", String(from.cx + dx * start))
      line.setAttribute("y1", String(from.cy + dy * start))
      line.setAttribute("x2", String(from.cx + dx * end))
      line.setAttribute("y2", String(from.cy + dy * end))
      line.setAttribute("marker-end", "url(#rm-arrow)")
      if (edge.intended) line.setAttribute("stroke-dasharray", "4 3")
      svg.append(line)
    }
    root.prepend(svg)
  }

  // ---- B: 変えた大のモジュールへ潜った図（中の段の全部の箱。変えていない箱は薄く） ----
  // 地図のタブが描いたその大の中の図（縮めた形）を写し、今のミニマップと同じ data-change で色を付ける
  const diveOf = (data, counts, large, picked, diagram) => {
    const frame = el("div", "rm-b-frame")
    const head = el("div", "rm-b-head")
    head.append(el("span", "rm-b-crumb", "全体 ›"), el("span", "rm-b-title", large.title))
    frame.append(head)
    const holder = document.createElement("template")
    holder.innerHTML = data.dives[large.id]
    const svg = holder.content.firstElementChild
    svg.removeAttribute("data-testid")
    svg.removeAttribute("data-shaded")
    const countClass = diagram.querySelector('text[class*="box-change"]')?.getAttribute("class") ?? ""
    for (const g of svg.querySelectorAll("g[data-box]")) {
      const id = g.dataset.box
      const count = counts.mid.get(id) ?? (g.dataset.laneOuter === "true" ? counts.large.get(id) : undefined)
      g.dataset.lit = "false"
      g.dataset.selected = String(picked?.id === id)
      g.removeAttribute("data-shade")
      g.dataset.change = kindOf(count)
      if (count === undefined) continue
      const body = g.querySelector(":scope > rect")
      const title = g.querySelector('text[class*="box-title"]')
      const y = title?.querySelector("tspan")?.getAttribute("y") ?? title?.getAttribute("y")
      const text = document.createElementNS("http://www.w3.org/2000/svg", "text")
      text.setAttribute("x", String(Number(body.getAttribute("x")) + Number(body.getAttribute("width")) - 4))
      text.setAttribute("y", y)
      text.setAttribute("text-anchor", "end")
      text.setAttribute("class", countClass)
      text.setAttribute("font-size", title?.getAttribute("font-size") ?? "10")
      text.textContent = label(count)
      g.append(text)
    }
    frame.append(svg)
    return frame
  }
  const formB = (data, counts, config, picked, diagram) => {
    const root = el("div", "rm rm-b")
    const larges = changedLarge(data, counts)
    // 全体の段は、変えた大のモジュールの札の列にする（変えていない大は出さず、数だけ）
    const strip = el("div", "rm-b-strip")
    strip.append(el("span", "rm-b-strip-label", "変えた大のモジュール"))
    larges.forEach((large, order) => {
      const tab = chip({ id: large.id, title: large.title, count: counts.large.get(large.id) }, false)
      tab.classList.add("rm-tab")
      if (config.many === "top" && order === 0) tab.dataset.current = "true"
      strip.append(tab)
    })
    const quiet = data.map.view.boxes.length - larges.length
    strip.append(el("span", "rm-rest", `変えていない ${quiet} つ`))
    root.append(strip)
    const dives = config.many === "top" ? larges.slice(0, TOP.b) : larges
    for (const large of dives) root.append(diveOf(data, counts, large, picked, diagram))
    return root
  }

  // ---- C: 今の全体の図の横に、変えた中のモジュールを大ごとに並べる ----
  const formC = (data, counts, config, picked, diagram) => {
    const root = el("div", "rm rm-c")
    if (config.side === true) root.dataset.side = "true"
    const figure = el("div", "rm-c-figure")
    figure.append(diagram)
    root.append(figure)
    const side = el("div", "rm-c-side")
    const larges = changedLarge(data, counts)
    const all = larges.flatMap((large) => changedMid(data, counts, large.id).map((mid) => ({ ...mid, large })))
    const keep = new Set((config.many === "top" ? [...all].sort((x, y) => total(y.count) - total(x.count)).slice(0, TOP.c) : all).map((mid) => mid.id))
    for (const large of larges) {
      const mids = changedMid(data, counts, large.id)
      const shown = mids.filter((mid) => keep.has(mid.id))
      if (shown.length === 0) continue
      const group = el("div", "rm-c-group")
      group.append(el("div", "rm-c-large", large.title))
      const list = el("div", "rm-c-list")
      for (const mid of shown) {
        const row = chip(mid, picked?.id === mid.id)
        row.classList.add("rm-row")
        list.append(row)
      }
      group.append(list)
      side.append(group)
    }
    const hidden = all.length - keep.size
    if (hidden > 0) {
      const files = all.filter((mid) => !keep.has(mid.id)).reduce((sum, mid) => sum + total(mid.count), 0)
      side.append(el("div", "rm-rest rm-c-rest", `ほか ${hidden} つ（${files} 件）`))
    }
    root.append(side)
    return root
  }

  let saved
  window.reportMinimap = {
    apply(config, data) {
      const host = minimap()
      if (saved === undefined) saved = [...host.childNodes]
      host.replaceChildren(...saved)
      host.querySelectorAll('[aria-label="地図の図"]').forEach((svg) => svg.removeAttribute("data-rm-hidden"))
      if (config !== null) {
        const counts = countsOf(data)
        const picked = config.pick === true ? pickedOf(data, counts) : undefined
        const diagram = host.querySelector('[data-testid="architecture-map-diagram"]')
        const built =
          config.form === "a"
            ? formA(data, counts, config, picked, diagram)
            : config.form === "b"
              ? formB(data, counts, config, picked, diagram)
              : formC(data, counts, config, picked, diagram)
        built.setAttribute("aria-label", "地図の図")
        const parts = [built]
        if (picked !== undefined) parts.push(pickRow(picked, config.ask))
        if (config.ask === "foot") {
          const foot = el("div", "rm-foot")
          foot.append(askButton("変えたところについて聞く"))
          parts.push(foot)
        }
        host.replaceChildren(...parts)
        built.rmAfter?.()
      }
      const fold = host.parentElement
      // 箱の名前の字の、画面での最小の大きさ（px）。SVG は viewBox からの倍率を掛ける
      const sizes = [...host.querySelectorAll("svg text")].map((text) => {
        const svg = text.ownerSVGElement
        const scale = svg.getBoundingClientRect().width / Number(svg.getAttribute("viewBox").split(" ")[2])
        return Number(text.getAttribute("font-size") ?? getComputedStyle(text).fontSize.replace("px", "")) * scale
      })
      for (const node of host.querySelectorAll(".rm-chip-title, .rm-a-title")) sizes.push(Number(getComputedStyle(node).fontSize.replace("px", "")))
      const minFont = sizes.length === 0 ? 0 : Math.round(Math.min(...sizes) * 10) / 10
      return { fold: fold.clientWidth, content: host.scrollWidth, scroll: host.scrollWidth > host.clientWidth, minFont }
    },
    /** 撮る範囲。変えたファイルの節（ミニマップと畳んだ一覧）に、上下左右 12px の余白を足す。 */
    clip() {
      const fold = minimap().parentElement
      fold.scrollIntoView({ block: "center" })
      const rect = fold.getBoundingClientRect()
      return { x: rect.x - 12, y: rect.y - 12, width: rect.width + 24, height: rect.height + 24 }
    },
  }
})()
