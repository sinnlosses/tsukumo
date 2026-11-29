// 候補の形を、実物の成果の画面・灯りの暦・見開きに差し込む。shoot.mjs が page.evaluate で読み込み、
// window.diaryMock.apply({ form, date, composing }, data) を呼ぶ。
// 実物の DOM の class は CSS Modules のハッシュ付きなので `[class*="名前_"]` で引く。
// 誘導の候補: n1 暦の印と区画の誘い・n2 今日だけ誘う・n3 白紙のページへ誘う。
// 往復の候補: r1 区画の吹き出しの下に返す・r2 見開きの余白に書く・r1now r1 にその場の返事を足す（要件 4.11 に触れる）。
;(() => {
  const $ = (selector, root = document) => root.querySelector(selector)
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)]
  const el = (tag, className, text) => {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }
  const PENCIL =
    '<svg class="dm-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M10.8 2.7l2.5 2.5-7.6 7.6-3.1.6.6-3.1z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>'
  const PAGE =
    '<svg class="dm-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5h5.5L12 5v8.5H4z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M6 8h4M6 10.5h3" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>'
  const KANJI = ["〇", "一", "二", "三", "四", "五", "六", "七", "八", "九"]
  const kanjiNumber = (n) => (n < 10 ? KANJI[n] : `${n >= 20 ? KANJI[Math.floor(n / 10)] : ""}十${n % 10 === 0 ? "" : KANJI[n % 10]}`)
  const monthDay = (date) => `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日`
  const timeOf = (iso) => iso.slice(11, 16)

  function writerName() {
    const label = $('[class*="achievement-diary-name_"]')?.textContent ?? ""
    return label.replace(/の日記$/, "")
  }
  function bookWriterName() {
    return $('[class*="diary-book-signature-name_"]')?.textContent ?? writerName()
  }

  function once(node, key) {
    if (node === null || node === undefined || node.dataset[key] === "1") return false
    node.dataset[key] = "1"
    return true
  }

  // ---- 誘導（論点 1〜3） ----

  /** n1: 成果があって日記の無い日に、白紙の印を付ける（今日を除く）。凡例にも1つ足す。 */
  function calendarMarks(data) {
    const root = $('section[aria-label="灯りの暦"]')
    if (!once(root, "dmCal")) return
    const cells = $$('[class*="achievement-calendar-day_"]', root)
    const days = data.calendar.days
    cells.forEach((cell, index) => {
      const day = days[index]
      if (day === undefined || day.count === 0 || data.calendar.diaryDates.includes(day.date) || day.date === data.today) return
      const mark = el("span", "dm-blank-mark")
      mark.setAttribute("aria-hidden", "true")
      cell.append(mark)
      cell.setAttribute("aria-label", `${cell.getAttribute("aria-label")}・まだ白紙`)
    })
    const legend = $('[class*="achievement-calendar-legend_"]', root)
    if (legend !== null) {
      const item = el("span", "dm-legend-item")
      const mark = el("span", "dm-blank-mark dm-blank-mark-legend")
      item.append(mark, "まだ白紙")
      legend.append(item)
    }
  }

  function solidReview(root, label) {
    const button = $('[class*="achievement-review-button_"]', root)
    if (button === null) return
    button.classList.add("dm-solid")
    if (label !== undefined) button.querySelector("span").textContent = label
  }

  function nudgeSection(form, data, date) {
    const root = $('section[aria-label="この日の日記"]')
    const empty = $('[class*="achievement-diary-bubble-empty_"]', root)
    if (empty === null || !once(root, "dmNudge")) return
    const name = writerName()
    const isToday = date === data.today

    if (form === "n1") {
      const invite = el("div", "dm-invite")
      invite.append(el("p", "dm-invite-lead", "この日のページは、まだ白紙です。"))
      invite.append(el("p", "dm-invite-sub", `${name}と振り返ると、終えたタスクから日記が書かれます。`))
      empty.replaceWith(invite)
      solidReview(root)
    }

    if (form === "n2") {
      if (!isToday) return
      const invite = el("div", "dm-invite dm-invite-today")
      invite.append(el("p", "dm-invite-lead", "今日のページは、まだ白紙です。"))
      invite.append(el("p", "dm-invite-sub", `${name}と振り返ると、ここに今日の日記が書かれます。`))
      empty.replaceWith(invite)
      solidReview(root)
    }

    if (form === "n3") {
      // 白紙のページの小さな写しを置き、押すと見開きの白紙のページが開く。日記帳で読むも押せるようにする。
      const thumb = el("button", "dm-blank-thumb")
      thumb.type = "button"
      const paper = el("span", "dm-blank-thumb-paper")
      const day = Number(date.slice(8, 10))
      paper.append(el("span", "dm-blank-thumb-date", `${kanjiNumber(Number(date.slice(5, 7)))}月${kanjiNumber(day)}日`))
      const text = el("span", "dm-blank-thumb-text")
      text.innerHTML = `${PAGE}<span><b>この日のページは白紙のまま</b><span class="dm-blank-thumb-hint">日記帳で白紙のページを開く</span></span>`
      thumb.append(paper, text)
      empty.replaceWith(thumb)
      const open = $('[class*="achievement-diary-open-book_"]', root)
      if (open !== null) {
        open.disabled = false
        open.removeAttribute("aria-disabled")
        open.classList.add("dm-enabled")
      }
      // 振り返りの入口は白紙のページの1か所にする（区画の振り返りのボタンは出さない）。
      $('[class*="achievement-review_"]', root)?.classList.add("dm-hidden")
    }
  }

  /** n3: 白紙のページに、この日に終えたタスクの題を罫の上へ薄く並べる（材料の下書き）。 */
  function nudgeSpread(form, data, date) {
    const blank = $('[class*="diary-book-blank-body_"]')
    if (blank === null || !once(blank, "dmNudge")) return
    if (form !== "n3") return
    const tasks = data.tasks[date] ?? []
    blank.textContent = ""
    blank.classList.add("dm-blank-material")
    blank.append(el("span", "dm-blank-material-lead", "このページは、まだ白紙。"))
    for (const task of tasks) blank.append(el("span", "dm-blank-material-line", task.summary))
    const note = $('[class*="diary-book-review-note_"]')
    if (note !== null) note.textContent = `${bookWriterName()}が、この題を材料に日記を書きます`
  }

  // ---- 往復（論点 4〜8） ----

  function replyNote(data, options) {
    const note = el("figure", `dm-reply-note${options.where === "book" ? " dm-reply-note-book" : ""}`)
    const head = el("figcaption", "dm-reply-head")
    head.append(el("span", "dm-reply-who", options.where === "book" ? "余白のひとこと" : "あなたのひとこと"), el("span", "dm-reply-time", `${monthDay(data.repliedDate)} ${timeOf(data.reply.writtenAt)}`))
    const actions = el("span", "dm-reply-actions")
    actions.append(el("button", "dm-link", "直す"), el("button", "dm-link", "消す"))
    head.append(actions)
    note.append(head, el("blockquote", "dm-reply-text", data.reply.text))
    return note
  }

  function replyForm(options) {
    const form = el("form", `dm-reply-form${options.where === "book" ? " dm-reply-form-book" : ""}`)
    const label = el("label", "dm-reply-label", options.where === "book" ? "余白にひとこと" : "ひとこと返す")
    label.htmlFor = `dm-reply-${options.where}`
    const textarea = el("textarea", "dm-reply-input")
    textarea.id = `dm-reply-${options.where}`
    textarea.maxLength = 140
    textarea.rows = 2
    textarea.value = "目次の見出し、めくらずに分かるのがいい。"
    textarea.setAttribute("aria-describedby", `dm-reply-hint-${options.where}`)
    const foot = el("div", "dm-reply-foot")
    const hint = el("span", "dm-reply-hint", "次の日記を書くときに読まれます")
    hint.id = `dm-reply-hint-${options.where}`
    foot.append(hint, el("span", "dm-reply-count", `${textarea.value.length} / 140`))
    const cancel = el("button", "dm-button dm-button-quiet", "やめる")
    cancel.type = "button"
    const save = el("button", "dm-button dm-button-accent", "残す")
    save.type = "submit"
    foot.append(cancel, save)
    form.append(label, textarea, foot)
    return form
  }

  function replyOpener(text) {
    const button = el("button", "dm-reply-open")
    button.type = "button"
    button.innerHTML = `${PENCIL}<span>${text}</span>`
    return button
  }

  function characterReply() {
    const box = el("div", "dm-char-reply")
    const portrait = $('section[aria-label="この日の日記"] img') ?? $('[class*="diary-book-signature-image_"] img') ?? $('[class*="diary-book-signature-portrait_"] img')
    if (portrait !== null) {
      const face = el("span", "dm-char-face")
      const img = el("img")
      img.src = portrait.currentSrc || portrait.src
      img.alt = ""
      face.append(img)
      box.append(face)
    }
    // 返事の文は書き手が書くもので、画面の固定の文ではない（ここは架空の例）。
    box.append(el("p", "dm-char-text", "見てくれてうれしい。暦も、次に歩かせてみるね。"))
    return box
  }

  function replySection(form, data, date, composing) {
    const root = $('section[aria-label="この日の日記"]')
    const bubble = $('[class*="achievement-diary-bubble_"]', root)
    if (bubble === null) return
    $(".dm-reply", root)?.remove()
    const wrap = el("div", "dm-reply")
    const replied = date === data.repliedDate

    if (form === "r1" || form === "r1now") {
      if (replied) {
        wrap.append(replyNote(data, { where: "section" }))
        if (form === "r1now") wrap.append(characterReply())
      } else if (composing) wrap.append(replyForm({ where: "section" }))
      else if (date !== data.touchedDate || form === "r1") wrap.append(replyOpener("ひとこと返す"))
    }

    if (form === "r2") {
      if (replied) {
        const line = el("p", "dm-reply-pointer")
        line.innerHTML = `${PENCIL}<span>日記帳の余白に、あなたのひとことがあります</span>`
        wrap.append(line)
      } else wrap.append(replyOpener("日記帳の余白にひとこと書く"))
    }
    bubble.after(wrap)
  }

  function replySpread(form, data, date, composing) {
    const right = $('[class*="diary-book-right_"]')
    const left = $('[class*="diary-book-left_"]')
    if (right === null || left === null) return
    $$(".dm-book-reply", document).forEach((node) => node.remove())
    const replied = date === data.repliedDate

    if (form === "r1" || form === "r1now") {
      const body = $('[class*="diary-book-body_"]', right)
      if (body === null) return
      if (replied) {
        // 本文の最後の列の次に、利用者の文と分かる列を1つ足す（縦書きのまま）。
        const column = el("div", "dm-book-reply dm-reply-column")
        column.append(el("span", "dm-reply-column-label", `ひとこと　${monthDay(data.repliedDate)} ${timeOf(data.reply.writtenAt)}`), el("span", "dm-reply-column-text", data.reply.text))
        body.append(column)
        if (form === "r1now") {
          const answer = el("div", "dm-book-reply dm-reply-column dm-reply-column-answer")
          answer.append(el("span", "dm-reply-column-label", `${bookWriterName()}の返事`), el("span", "dm-reply-column-text", "見てくれてうれしい。暦も、次に歩かせてみるね。"))
          body.append(answer)
        }
      } else if (composing) {
        const holder = el("div", "dm-book-reply dm-book-reply-left")
        holder.append(replyForm({ where: "book" }))
        left.append(holder)
      }
    }

    if (form === "r2") {
      const holder = el("div", "dm-book-reply dm-book-reply-left")
      if (replied) holder.append(replyNote(data, { where: "book" }))
      else if (composing) holder.append(replyForm({ where: "book" }))
      else if (date !== data.touchedDate) holder.append(replyOpener("余白にひとこと書く"))
      if (date === data.touchedDate) {
        // 前の日のひとことを、この日の左ページの終わりに引く（往復が続いていることを見せる。名前の題からの並びは崩さない）。
        const quote = el("figure", "dm-book-reply dm-prev-reply")
        const head = el("figcaption", "dm-reply-head")
        head.append(el("span", "dm-reply-who", `${monthDay(data.repliedDate)}の余白から`))
        const link = el("button", "dm-link", `‹ ${monthDay(data.repliedDate)}を開く`)
        const actions = el("span", "dm-reply-actions")
        actions.append(link)
        head.append(actions)
        quote.append(head, el("blockquote", "dm-reply-text", data.reply.text))
        quote.classList.add("dm-prev-reply-end")
        left.append(quote)
      }
      if (holder.childElementCount > 0) left.append(holder)
    }
  }

  window.diaryMock = {
    apply(config, data) {
      const form = config.form
      if (form === undefined) return
      if (form.startsWith("n")) {
        if (form === "n1") calendarMarks(data)
        nudgeSection(form, data, config.date)
        nudgeSpread(form, data, config.date)
      } else {
        replySection(form, data, config.date, config.composing === true)
        replySpread(form, data, config.date, config.composing === true)
      }
      document.documentElement.classList.toggle("dm-narrow", window.innerWidth <= 760)
    },
  }
})()
