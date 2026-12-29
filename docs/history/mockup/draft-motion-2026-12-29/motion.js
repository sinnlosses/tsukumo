// 書きかけのレポートが部品ごとに届いて完了するまでを、写した画面の上で再生する。題材・数値はすべて架空。
// 選べる動きは compare.html が問い合わせ文字列で渡す。計測の結果は親の画面へ送る。
const query = new URLSearchParams(location.search)
const option = {
  follow: query.get("follow") ?? "jump",
  finish: query.get("finish") ?? "jump",
  reading: query.get("reading") === "on",
  above: query.get("above") ?? "stay",
  gap: Number(query.get("gap") ?? 600),
  still: query.get("still") === "on",
}
const NEAR_BOTTOM_PX = 120
const FADE_OUT_MS = 120
const main = document.querySelector('main[data-region="main"]')
const view = document.querySelector("[data-main-view]")
const draft = document.querySelector("[data-report-draft]")
const body = draft.querySelector("[data-report-body]")
const stat = { moves: 0, moved: 0, finish: undefined, arrived: 0, total: 0, done: false }

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const maxTop = () => main.scrollHeight - main.clientHeight
const report = () =>
  parent.postMessage({ kind: "motion-stat", id: query.get("id"), stat: { ...stat } }, "*")

const leadTop = () =>
  view.querySelector('[class*="_report-conclusion-lead_"]').getBoundingClientRect().top

/** 届く順に、いちどに現れる要素の並び。先に全部を隠し、順に出す。 */
function arrivalSteps() {
  const steps = [[draft, body.querySelector('[data-report-region="head"]')]]
  const hidden = []
  for (const slide of body.querySelectorAll('[data-report-region="section"]')) {
    const parts = [...slide.children].filter((part) => part.matches(":not(h3)"))
    steps.push([slide])
    for (const part of parts) {
      const cells = part.matches("[data-part-grid]") ? [...part.children] : []
      steps.push([part, ...cells.slice(0, 1)], ...cells.slice(1).map((cell) => [cell]))
      hidden.push(part, ...cells)
    }
    hidden.push(slide)
  }
  for (const element of [draft, ...hidden]) {
    element.setAttribute("data-wait", "")
  }
  return steps
}

/** 動く先まで寄せる。動いたら数え、滑らかなときは止まるまでの1回を1回と数える。 */
function moveTo(top, smooth) {
  const target = Math.max(0, Math.min(top, maxTop()))
  const distance = Math.abs(target - main.scrollTop)
  if (distance < 1) {
    return
  }
  stat.moves += 1
  stat.moved += distance
  main.scrollTo({ top: target, behavior: smooth && !option.still ? "smooth" : "instant" })
}

const reportTop = () => {
  const target = view.querySelector("[data-report-draft], [data-report-step='final']")
  const head = view.querySelector('[class*="_turn-card-head_"]')?.getBoundingClientRect().height ?? 0
  return target.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - head - 16
}

let readingAbove = false
function follow(slideClosed) {
  if (readingAbove) {
    return
  }
  if (option.follow === "pin") {
    moveTo(reportTop(), false)
  } else if (option.follow !== "slide" || slideClosed) {
    moveTo(maxTop(), option.follow !== "jump")
  }
}

/** 読んでいる区切りと、その画面上の位置。確定版へ替わっても同じ位置に置くために使う。 */
function readingMark() {
  const line = main.getBoundingClientRect().top + 120
  const blocks = [...view.querySelectorAll("[data-report-body] [data-report-region]")]
  const index = blocks.findIndex((block) => block.getBoundingClientRect().bottom > line)
  return index < 0 ? undefined : { index, top: blocks[index].getBoundingClientRect().top }
}
function restoreMark(mark) {
  const block = [...view.querySelectorAll("[data-report-body] [data-report-region]")][mark?.index]
  if (block !== undefined) {
    main.scrollTop += block.getBoundingClientRect().top - mark.top
  }
}

function showFinal() {
  const regions = [...document.querySelectorAll("[data-region]")].filter(
    (region) => region.parentElement.closest("[data-region]") === null,
  )
  for (const template of document.querySelectorAll("template[data-final]")) {
    const [name, order] = template.dataset.final.split("#")
    const region = name === "voice" ? document.querySelector("[data-voice-slot]") : regions[Number(order)]
    const target = region === main ? view : region
    target.replaceChildren(template.content.cloneNode(true))
  }
}

async function finish() {
  const before = main.scrollTop
  const mark = readingMark()
  if (readingAbove && option.above === "stay") {
    showFinal()
    restoreMark(mark)
    stat.finish = Math.round(Math.abs((readingMark()?.top ?? mark.top) - mark.top))
    return
  }
  if (option.follow === "pin" && !readingAbove) {
    const pinned = reportTop() - main.scrollTop
    const lead = leadTop()
    showFinal()
    main.scrollTop = reportTop() - pinned
    stat.finish = Math.round(Math.abs(leadTop() - lead))
    return
  }
  if (option.finish === "fade" && !option.still) {
    document.body.classList.add("motion-fading")
    await wait(FADE_OUT_MS)
    showFinal()
    main.scrollTop = 0
    document.body.classList.replace("motion-fading", "motion-shown")
    stat.finish = 0
    return
  }
  showFinal()
  if (option.finish === "end") {
    main.scrollTop = maxTop()
    stat.finish = 0
    offerTop()
    return
  }
  restoreMark(mark)
  stat.finish = Math.round(before)
  main.scrollTo({ top: 0, behavior: option.finish === "smooth" && !option.still ? "smooth" : "instant" })
}

/** 末尾に留めたときだけ出す、頭へ移る口。 */
function offerTop() {
  const button = document.createElement("button")
  button.type = "button"
  button.className = "motion-to-top"
  button.textContent = "↑ 先頭から読む"
  const box = main.getBoundingClientRect()
  button.style.left = `${box.left + box.width / 2}px`
  const head = view.querySelector('[class*="_turn-card-head_"]')?.getBoundingClientRect().height ?? 0
  button.style.top = `${box.top + head + 12}px`
  button.addEventListener("click", () => {
    main.scrollTo({ top: 0, behavior: "instant" })
    button.remove()
  })
  document.body.append(button)
}

async function play() {
  const steps = arrivalSteps()
  stat.total = steps.length
  main.scrollTop = maxTop()
  report()
  await Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)))
  await wait(700)
  for (const [index, elements] of steps.entries()) {
    for (const element of elements) {
      element.removeAttribute("data-wait")
    }
    const next = steps[index + 1]?.[0]
    follow(next === undefined || next.matches('[data-report-region="section"]'))
    stat.arrived = index + 1
    report()
    if (option.reading && index === Math.floor(steps.length * 0.6)) {
      await wait(option.gap / 2)
      readingAbove = true
      main.scrollTo({ top: Math.max(0, main.scrollTop - 600), behavior: "instant" })
    }
    await wait(option.gap)
  }
  await wait(900)
  await finish()
  stat.done = true
  report()
}

// 利用者が見本の中で実際に上へ送ったときも、画面と同じく追従を止める。
main.addEventListener("wheel", () => {
  requestAnimationFrame(() => {
    readingAbove = maxTop() - main.scrollTop > NEAR_BOTTOM_PX
  })
}, { passive: true })

void play()
