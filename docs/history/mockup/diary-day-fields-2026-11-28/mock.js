// 候補の形を、実物の成果の画面・見開き・目次に差し込む。shoot.mjs が page.evaluate で読み込み、
// window.diaryMock.apply({ form, date, paragraph }, { fields, toc, fieldedDate }) を呼ぶ。
// 実物の DOM の class は CSS Modules のハッシュ付きなので `[class*="名前_"]` で引く。
;(() => {
  const $ = (selector, root = document) => root.querySelector(selector)
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)]
  const el = (tag, className, text) => {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }
  const RIBBON =
    '<svg class="dm-ribbon" viewBox="0 0 10 14" aria-hidden="true"><path d="M1 0h8v13l-4-3-4 3z" fill="currentColor"/></svg>'
  const CHEVRON =
    '<svg class="dm-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.5 7.5 6 4 9.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'

  /** 実物の画面に出ているしおり（成果の画面の区画か、見開きの左ページ）の ID と理由。 */
  function bookmarkOnScreen() {
    const section = $('section[aria-label="この日のいちばん"]')
    if (section !== null) {
      return {
        taskId: $('[class*="achievement-bookmark-task-id_"]', section)?.textContent ?? "",
        reason: $('[class*="achievement-bookmark-reason_"]', section)?.textContent ?? "",
        node: section,
      }
    }
    const book = $('[class*="diary-book-bookmark_"]')
    if (book !== null) {
      return {
        taskId: $('[class*="diary-book-bookmark-task-id_"]', book)?.textContent ?? "",
        reason: $('[class*="diary-book-bookmark-reason_"]', book)?.textContent ?? "",
        node: book,
      }
    }
    return undefined
  }

  /** 本文の空行で段落を分ける（論点 5 の「段落にする」形）。 */
  function splitParagraphs(paragraph) {
    if (paragraph !== "split") return
    const bubble = $('[class*="achievement-diary-bubble_"] p')
    if (bubble !== null) {
      const parts = bubble.textContent.split(/\n\s*\n/)
      const parent = bubble.parentElement
      parent.classList.add("dm-split")
      for (const part of parts) {
        const p = bubble.cloneNode(false)
        p.textContent = part
        parent.insertBefore(p, bubble)
      }
      bubble.remove()
    }
    for (const node of $$('[class*="diary-book-paragraph_"]')) {
      const time = $('[class*="diary-book-paragraph-time_"]', node)
      const text = [...node.childNodes].filter((child) => child.nodeType === Node.TEXT_NODE).map((child) => child.textContent).join("")
      const parts = text.split(/\n\s*\n/)
      if (parts.length < 2) continue
      for (const child of [...node.childNodes]) if (child.nodeType === Node.TEXT_NODE) child.remove()
      node.append(parts[0])
      let after = node
      for (const part of parts.slice(1)) {
        const p = node.cloneNode(false)
        p.textContent = part
        after.after(p)
        after = p
      }
      if (time !== null) node.prepend(time)
    }
  }

  /** できるようになったことの1行。links は論点 4 の辿り方（none・book・disclose）。 */
  function abilityRow(ability, options) {
    const isBookmark = options.bookmark?.taskId === ability.taskId
    const row = el(options.links === "book" ? "button" : "li", "dm-ability")
    if (options.links === "book") row.type = "button"
    if (isBookmark && options.mergeBookmark) row.classList.add("is-bookmark")
    row.append(el("span", "dm-ability-text", ability.text))
    if (options.links === "disclose") {
      const details = el("details", "dm-ability-more")
      const summary = el("summary", "dm-ability-id", ability.taskId)
      details.append(summary, el("span", "dm-ability-summary", ability.summary))
      row.append(details)
      return row
    }
    const meta = el("span", "dm-ability-meta")
    if (isBookmark && options.mergeBookmark) {
      const mark = el("span", "dm-ability-mark")
      mark.insertAdjacentHTML("afterbegin", RIBBON)
      mark.append("しおり")
      meta.append(mark)
    }
    meta.append(el("span", "dm-ability-id", ability.taskId))
    // しおりと同じタスクは、題をしおりの側だけに出す（同じ情報を2か所に出さない）。
    if (isBookmark && !options.mergeBookmark) meta.append(el("span", "dm-ability-note", "しおりのタスク"))
    else if (options.showSummary) meta.append(el("span", "dm-ability-summary", ability.summary))
    if (isBookmark && options.mergeBookmark) meta.append(el("span", "dm-ability-reason", options.bookmark.reason))
    row.append(meta)
    if (options.links === "book") row.insertAdjacentHTML("beforeend", CHEVRON)
    if (options.links === "book") {
      const li = el("li", "dm-ability-item")
      li.append(row)
      return li
    }
    return row
  }

  function abilityList(abilities, options) {
    const block = el("section", `dm-abilities dm-abilities-${options.where}`)
    block.setAttribute("aria-label", "できるようになったこと")
    block.append(el("h3", "dm-abilities-heading", "できるようになったこと"))
    const list = el("ul", "dm-ability-list")
    for (const ability of abilities) list.append(abilityRow(ability, options))
    block.append(list)
    return block
  }

  /** 見開きの左ページの「この日に終えたこと」から、できるようになったことのタスクを除く。 */
  function restTasks(abilities, heading, compact) {
    const listing = $('[class*="diary-book-tasks-heading_"]')?.parentElement
    if (listing == null) return
    const used = new Set(abilities.map((ability) => ability.taskId))
    const rows = $$('[class*="diary-book-task-row_"]', listing)
    const rest = rows.filter((row) => !used.has($('[class*="diary-book-task-id_"]', row)?.textContent))
    for (const row of rows) if (!rest.includes(row)) row.remove()
    $('[class*="diary-book-tasks-heading_"]', listing).textContent = `${heading}（${rest.length + Number(/\d+/.exec($('[class*="diary-book-tasks-footer_"]', listing)?.textContent ?? "0")?.[0] ?? 0)} 件）`
    if (compact) listing.classList.add("dm-rest-compact")
  }

  // ---- 成果の画面の日記の区画 ----

  function section(form, fields) {
    const root = $('section[aria-label="この日の日記"]')
    if (root === null || root.dataset.dmDone === "1") return
    root.dataset.dmDone = "1"
    root.classList.add("dm-section", `dm-form-${form}`)
    const header = $('[class*="achievement-diary-header_"]', root)
    const name = $('[class*="achievement-diary-name_"]', root)
    const cards = $('[class*="achievement-cards_"]', root)
    const count = $('[class*="achievement-card-value_"]', root)?.textContent ?? "0"
    const bubble = $('[class*="achievement-diary-bubble_"]', root) ?? $('[class*="achievement-diary-bubble-empty_"]', root)
    const bookmark = bookmarkOnScreen()

    if (form === "a") {
      // 名前は頭の行の主（見出し）。書き手と時刻はその右の添え書き。数は札をやめて、できることの下の1行にする。
      if (fields !== undefined) {
        const title = el("h2", "dm-day-name", fields.dayName)
        header.prepend(title)
        bubble.after(abilityList(fields.abilities, { where: "section", bookmark, mergeBookmark: false, showSummary: true, links: "none" }))
      }
      const line = el("p", "dm-count-line", `この日に終えたタスク ${count} 件`)
      cards.replaceWith(line)
    }

    if (form === "b") {
      // 名前を区画の題に。できることの3行にしおりを溶かし、しおりの区画と数の札を外す。
      if (fields !== undefined) {
        const title = el("h2", "dm-day-name dm-day-name-hero", fields.dayName)
        header.after(title)
        const merged = bookmark !== undefined && fields.abilities.some((ability) => ability.taskId === bookmark.taskId)
        title.after(abilityList(fields.abilities, { where: "section", bookmark, mergeBookmark: merged, showSummary: false, links: "book" }))
        if (merged) bookmark.node.remove()
        cards.remove()
      } else {
        cards.replaceWith(el("p", "dm-count-line", `この日に終えたタスク ${count} 件`))
      }
    }

    if (form === "c") {
      // 今の並びを保ち、名前は頭の行の書き手の後ろに、できることは数の札の隣の札に入れる。
      if (fields !== undefined) {
        const title = el("span", "dm-day-name dm-day-name-inline", `「${fields.dayName}」`)
        name.after(title)
        cards.classList.add("dm-cards-wide")
        const card = el("div", "dm-card")
        card.append(abilityList(fields.abilities, { where: "card", bookmark, mergeBookmark: false, showSummary: false, links: "disclose" }))
        cards.append(card)
      }
    }
    if (bubble !== null) bubble.dataset.dm = "bubble"
  }

  // ---- 見開き ----

  function spread(form, fields) {
    const left = $('[class*="diary-book-left_"]')
    const right = $('[class*="diary-book-right_"]')
    if (left === null || right === null || left.dataset.dmDone === "1") return
    left.dataset.dmDone = "1"
    left.parentElement.classList.add("dm-spread", `dm-form-${form}`)
    const bookmark = bookmarkOnScreen()
    if (fields === undefined) return

    if (form === "a") {
      // 名前は右ページの日付の隣の1列（縦書き）。左ページはしおり → できること → ほかに終えたこと。
      const head = $('[class*="diary-book-date-head_"]', right)
      head.after(el("div", "dm-spread-name-vertical", fields.dayName))
      const listing = $('[class*="diary-book-tasks-heading_"]').parentElement
      listing.before(abilityList(fields.abilities, { where: "book", bookmark, mergeBookmark: false, showSummary: true, links: "none" }))
      restTasks(fields.abilities, "ほかに終えたこと", false)
    }

    if (form === "b") {
      // 名前は左ページの題。しおりはできることの行に溶かし、ほかに終えたことは畳んだ1段にする。
      const title = el("h2", "dm-spread-name-title", fields.dayName)
      left.prepend(title)
      const merged = bookmark !== undefined && fields.abilities.some((ability) => ability.taskId === bookmark.taskId)
      title.after(abilityList(fields.abilities, { where: "book", bookmark, mergeBookmark: merged, showSummary: true, links: "book" }))
      if (merged) bookmark.node.remove()
      restTasks(fields.abilities, "ほかに終えたこと", true)
    }

    if (form === "c") {
      // 名前は頭の行の題の隣。左ページの一覧は今のまま全件で、できることのタスクの行に文を添える。
      const title = $('[class*="diary-book-title_"]')
      title.after(el("span", "dm-topbar-name", fields.dayName))
      for (const row of $$('[class*="diary-book-task-row_"]')) {
        const id = $('[class*="diary-book-task-id_"]', row)?.textContent
        const ability = fields.abilities.find((item) => item.taskId === id)
        if (ability === undefined) continue
        row.classList.add("dm-row-ability")
        const summary = $('[class*="diary-book-task-summary_"]', row)
        const wrap = el("span", "dm-row-stack")
        summary.replaceWith(wrap)
        wrap.append(summary, el("span", "dm-row-ability-text", ability.text))
      }
      const heading = $('[class*="diary-book-tasks-heading_"]')
      heading.append(el("span", "dm-heading-note", "　文の添えられた行が、できるようになったこと"))
    }
  }

  // ---- 目次 ----

  function toc(form, days) {
    const buttons = $$('[class*="diary-book-toc-day_"]')
    buttons.forEach((button, index) => {
      const day = days[index]
      if (day === undefined || button.dataset.dmDone === "1") return
      button.dataset.dmDone = "1"
      const label = button.textContent
      button.textContent = ""
      button.classList.add("dm-toc-row", `dm-toc-${form}`)
      const date = el("span", "dm-toc-date", label)
      const name = day.dayName === undefined ? undefined : el("span", "dm-toc-name", day.dayName)
      if (form === "b") {
        if (name !== undefined) button.append(name, date)
        else {
          button.classList.add("is-unnamed")
          button.append(date)
        }
      } else {
        button.append(date)
        if (name !== undefined) button.append(name)
      }
    })
  }

  window.diaryMock = {
    apply(config, data) {
      const fields = config.date === data.fieldedDate ? data.fields : undefined
      if (config.form !== undefined) {
        section(config.form, fields)
        spread(config.form, fields)
        if ($('[class*="diary-book-toc-frame_"]') !== null) toc(config.form, data.toc)
      }
      splitParagraphs(config.paragraph)
      document.documentElement.classList.toggle("dm-narrow", window.innerWidth <= 760)
    },
  }
})()
