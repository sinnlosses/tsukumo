// `<ReportOutline>` のロジック。
// 上の段に集計期間の中のやり取りを並べ、読んでいるやり取りの行の下に、そのレポートに描かれた見出し（`##` と `###`）を DOM から拾って並べる。
//
// 見出しの出どころを Markdown の文字ではなく描いた DOM にするのは、押したときに転がす先と、いま読んでいる見出しを決める位置が、どちらも DOM の要素そのものだから。
// 畳んだ `<details>` の中の見出しはスクロールしても見えないので拾わない。
//
// 列の幅と畳んだ状態は利用者が変えられ、`localStorage` に保つ。
// キーボードでは ↑↓ でやり取りの行・レポートの行・見出しの行を区別なく移り、Enter は行の `<button>` が受ける。

import { useEffectEvent, useRef, useState, type KeyboardEvent, type RefObject } from "react"

import { REVEAL_PENDING_ATTRIBUTE } from "../../../../../../domain/reveal/start-pop.ts"
import { useBeforePaintSync } from "../../../../../../hooks/use-before-paint-sync.ts"
import { useMountEffect } from "../../../../../../hooks/use-mount-effect.ts"
import {
  useReadingSection,
  type ReportOutlineEntry,
} from "../../../../../../stores/reading-section.ts"
import { subscribeScrollFrame } from "../../../../../../utils/scroll-frame.ts"
import { scrollerOf } from "../../../../../../utils/scroller.ts"
import { MAIN_VIEW_ATTRIBUTE } from "../../../domain/main-view-focus.ts"
import { outlineReportHeadOf } from "../../../domain/outline-report-head.ts"
import { isReportTitleHeading } from "../../../domain/outline-report-row.ts"
import { readableOutlineItems, type OutlineItem } from "../../../domain/report-heading.ts"
import { turnElementOf } from "../../../domain/turn-mark.ts"
import { chooseReadingTurn } from "../../../stores/reading-turn.ts"
import type { ReportOutlineTurnEntry } from "../../hooks/use-report-outline-turn-list.ts"
import {
  activeLineOf,
  bandRootMargin,
  scrollRowIntoView,
  topOf,
} from "../domain/outline-geometry.ts"
import { loadOutlinePanel, saveOutlinePanel, type OutlinePanel } from "../domain/outline-panel.ts"
import { isScrolledToEnd, readHeadingIndexOf } from "../domain/reading-section.ts"

export type ReportOutlineProps = {
  /** 集計期間の中のやり取り。古い順（末尾が最新）。 */
  readonly turns: readonly ReportOutlineTurnEntry[]
  readonly readingTurnId: number
  /** 読んでいるやり取りが畳んであるあいだは、レポートの行も見出しの行も出さない。 */
  readonly folded: boolean
  readonly onSelectTurn: (turnId: number) => void
}

/** 上の段の1行ぶん。 */
export type ReportOutlineTurnRow = ReportOutlineTurnEntry & {
  /** 読んでいるやり取りか。この行の下にだけ見出しの行を出す。 */
  readonly isActive: boolean
}

/** 一覧の1行ぶん。 */
export type ReportOutlineRow = ReportOutlineEntry & {
  /** 本文の見出しの並びでの番号。行を押したときの移り先。 */
  readonly headingIndex: number
  /** いま読んでいる見出しか。 */
  readonly isActive: boolean
  /** いま読んでいる見出しと同じ節（`section` の見出しとその下の `sub`）か。 */
  readonly inActiveSection: boolean
}

/** 読んでいるやり取りの行の下、見出しの行の上に出すレポートの行。 */
export type ReportOutlineReportRow =
  | { readonly kind: "none" }
  | {
      readonly kind: "shown"
      readonly label: "final" | "interim"
      readonly title: string
      /** 最初の見出しより上（先頭の見出しの行を兼ねるときは、その見出しも）を読んでいるとき、いま読んでいる印が付く。 */
      readonly isActive: boolean
    }

/** `<ReportOutline>` が画面に出す形。 */
export type ReportOutlineModel = {
  readonly turnRows: readonly ReportOutlineTurnRow[]
  readonly onSelectTurn: (turnId: number) => void
  readonly reportRow: ReportOutlineReportRow
  readonly onSelectReport: () => void
  /** 読んでいるやり取りの見出しの行。 */
  readonly rows: readonly ReportOutlineRow[]
  /** 見出しを探す本文の器。呼ぶ側が結ばなければ、画面にあるメインビューの根へ結ぶ。 */
  readonly contentRef: RefObject<HTMLDivElement | null>
  /** 列の器。いま読んでいる見出しを決める基準の高さになる。行が溢れたら、中の一覧（`listRef`）だけを転がす。 */
  readonly navRef: RefObject<HTMLElement | null>
  readonly listRef: RefObject<HTMLDivElement | null>
  readonly onNavKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  readonly onSelect: (index: number) => void
  /** 畳んでいるか。畳んでいる間は一覧を隠し、頭の行だけ残す。 */
  readonly collapsed: boolean
  readonly onToggleCollapse: () => void
}

/** 固定した見出しの上端が、固定したときの位置からこの距離までは動いていないとみなす（px）。 */
const PIN_TOLERANCE_PX = 1

/** やり取りの行の `<button>` が持つ属性。値はやり取りの id。 */
export const TURN_ROW_ATTRIBUTE = "data-outline-turn"

export function useReportOutline(props: ReportOutlineProps): ReportOutlineModel {
  const contentRef = useRef<HTMLDivElement>(null)
  const navRef = useRef<HTMLElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const itemsRef = useRef<readonly OutlineItem[]>([])
  const readHeadingsRef = useRef<(read: HeadingRead) => void>(() => undefined)
  /** 見出しを最後に読んだやり取り。購読の中から引く。 */
  const headedTurnRef = useRef(props.readingTurnId)
  const pinnedRef = useRef<{ readonly index: number; readonly top: number } | undefined>(undefined)

  const entries = useReadingSection((state) => state.headings)
  const activeIndex = useReadingSection((state) => state.activeIndex)
  const reached = useReadingSection((state) => state.reached)
  const showHeadings = useReadingSection((state) => state.showHeadings)
  const readAt = useReadingSection((state) => state.readAt)
  const jumpTo = useReadingSection((state) => state.jumpTo)
  const setOutlineCollapsed = useReadingSection((state) => state.setOutlineCollapsed)
  const clear = useReadingSection((state) => state.clear)
  const [panel, setPanel] = useState<OutlinePanel>(loadOutlinePanel)
  const collapsed = panel.collapse === "collapsed"

  // 幅と畳みの唯一の更新点。離したとき・畳む/開くを押したときだけ通る。
  function commitPanel(update: (current: OutlinePanel) => OutlinePanel): void {
    const next = update(panel)
    setPanel(next)
    saveOutlinePanel(next)
  }

  // 本文はメインビューの中にあり、列は左の列に置くので、描く前にメインビューの根を探して結ぶ。
  // 次の購読より先に宣言する。
  useBeforePaintSync(() => {
    const root = document.querySelector(`[${MAIN_VIEW_ATTRIBUTE}]`)
    if (contentRef.current === null && root instanceof HTMLDivElement) {
      contentRef.current = root
    }
  }, [])

  // 読んでいるやり取りの節の欄の ID は、描き直しで配列の identity が変わるので、字の鍵で変わったことだけ拾う。
  // 購読の effect より先に宣言し、最初の読み取りが ID を持った状態で走るようにする。
  const { readingTurnId, folded } = props
  const headedKey = (
    props.turns.find((turn) => turn.id === readingTurnId)?.headedSectionIds ?? []
  ).join(",")
  const readLatestHeadings = useEffectEvent((): void => {
    readHeadingsRef.current({
      turnId: readingTurnId,
      folded,
      headedIds: headedIdsOf(headedKey),
    })
  })
  useBeforePaintSync(() => {
    readHeadingsRef.current({
      turnId: readingTurnId,
      folded,
      headedIds: headedIdsOf(headedKey),
    })
  }, [readingTurnId, folded, headedKey])

  // 本文の DOM（React の外）を購読する。
  // 本文は書き上げる演出や畳みの開閉で React を通らずに変わるので、描き直しの合図では拾えない。
  // 最初の読み取りは描く前に済ませる。
  useBeforePaintSync(() => {
    const found = contentRef.current
    if (found === null) {
      return
    }
    const content: HTMLDivElement = found

    const scrollerOfContent = content.closest('[data-region="main"]')

    let passedHeadings = new Set<Element>()
    let headingObserver: IntersectionObserver | undefined = undefined
    let observedHeadings: readonly HTMLElement[] = []
    let observedBand = ""

    function updateActive(): void {
      const items = itemsRef.current
      const pinned = pinnedRef.current
      if (pinned !== undefined) {
        const heading = items[pinned.index]?.element
        if (heading !== undefined && Math.abs(topOf(heading) - pinned.top) <= PIN_TOLERANCE_PX) {
          readAt(pinned.index, true)
          return
        }
        pinnedRef.current = undefined
      }
      const passedAtTop = items.findLastIndex((item) => passedHeadings.has(item.element))
      const passed = readHeadingIndexOf(
        passedAtTop,
        items.map((item) => item.level),
        isScrolledToEnd(scrollerOfContent ?? undefined),
      )
      readAt(Math.max(passed, 0), passed >= 0)
    }

    function observeHeadings(checkLine: boolean): void {
      const headings = itemsRef.current.map((item) => item.element)
      const sameHeadings =
        headings.length === observedHeadings.length &&
        headings.every((heading, index) => heading === observedHeadings[index])
      if (sameHeadings && !checkLine) {
        return
      }
      const line = activeLineOf(
        content,
        navRef.current ?? undefined,
        scrollerOfContent ?? undefined,
      )
      const rootMargin = bandRootMargin(line, scrollerOfContent ?? undefined)
      const bandKey = `${String(Math.round(line))}:${rootMargin}`
      if (sameHeadings && bandKey === observedBand) {
        return
      }
      headingObserver?.disconnect()
      observedHeadings = headings
      observedBand = bandKey
      passedHeadings = new Set(headings.filter((heading) => passedHeadings.has(heading)))
      if (headings.length === 0) {
        headingObserver = undefined
        return
      }
      headingObserver = new IntersectionObserver(
        (observed) => {
          for (const entry of observed) {
            if (entry.boundingClientRect.top <= line) {
              passedHeadings.add(entry.target)
            } else {
              passedHeadings.delete(entry.target)
            }
          }
          updateActive()
        },
        { root: scrollerOfContent, rootMargin },
      )
      for (const heading of headings) {
        headingObserver.observe(heading)
      }
    }

    function readHeadings(read: HeadingRead): void {
      headedTurnRef.current = read.turnId
      const turn = turnElementOf(content, read.turnId)
      // 演出がまだ出していない節と、畳んだやり取りの中身は並べない。
      const items =
        turn === undefined || read.folded ? [] : readableOutlineItems(turn, read.headedIds)
      itemsRef.current = items
      showHeadings(
        items.map((item): ReportOutlineEntry => ({ level: item.level, text: item.text })),
      )
      observeHeadings(false)
      updateActive()
    }

    function onFrame(): void {
      observeHeadings(true)
      updateActive()
    }

    readHeadingsRef.current = readHeadings
    readLatestHeadings()
    // 見出しの増減と、畳みの開閉・節が出た印だけを見る。字が伸びるだけの変化では読み直さない。
    const observer = new MutationObserver(() => {
      readLatestHeadings()
    })
    observer.observe(content, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["open", REVEAL_PENDING_ATTRIBUTE],
    })
    const unsubscribeScroll = subscribeScrollFrame(onFrame)
    // ビューポート・上下の境界・キャラ欄の畳みなど、どの経路でも器の寸法が変われば読む線と帯を引き直す。
    const resizeObserver = new ResizeObserver(onFrame)
    resizeObserver.observe(scrollerOfContent ?? content)
    if (navRef.current !== null) {
      resizeObserver.observe(navRef.current)
    }
    return () => {
      observer.disconnect()
      resizeObserver.disconnect()
      headingObserver?.disconnect()
      unsubscribeScroll()
    }
  }, [readAt, showHeadings])

  // 見出しへ移れと頼まれたら、その見出しへ転がして固定する。
  useMountEffect(() =>
    useReadingSection.subscribe((state, previous) => {
      if (state.jump === previous.jump || state.jump.kind === "none") {
        return
      }
      const { index } = state.jump
      const heading = itemsRef.current[index]?.element
      if (heading === undefined) {
        return
      }
      heading.scrollIntoView({ block: "start" })
      // 利用者のスクロールとみなされないように、読んでいるやり取りを今の位置で置き直す。
      // 末尾の近くでは頭が線に届かず、置き直さないと印が別のやり取りへ移る。
      if (contentRef.current !== null) {
        chooseReadingTurn(headedTurnRef.current, scrollerOf(contentRef.current).scrollTop)
      }
      pinnedRef.current = { index, top: topOf(heading) }
    }),
  )

  const noReport = { kind: "none" } as const
  const activeReport = folded
    ? noReport
    : (props.turns.find((turn) => turn.id === readingTurnId)?.report ?? noReport)

  // 題が先頭の見出しと同じ字なら、レポートの行がその見出しの行を兼ねる。
  const firstHeading = entries[0]
  const titleIsFirstHeading =
    activeReport.kind !== "none" &&
    firstHeading !== undefined &&
    isReportTitleHeading(activeReport.title, firstHeading.text)
  const headingRows = outlineRows(entries, activeIndex, reached)

  function selectReport(): void {
    const content = contentRef.current
    const turn = content === null ? undefined : turnElementOf(content, readingTurnId)
    if (turn === undefined || activeReport.kind === "none") {
      return
    }
    outlineReportHeadOf(turn, activeReport.label === "final").scrollIntoView({
      block: "start",
    })
    chooseReadingTurn(readingTurnId, scrollerOf(turn).scrollTop)
    pinnedRef.current = undefined
    readAt(0, false)
  }

  useBeforePaintSync(() => {
    setOutlineCollapsed(collapsed)
  }, [setOutlineCollapsed, collapsed])
  // 中身の種類が替わって列が作り直されると、新しい列が見出しを書いたあとに古い列の passive な後始末が走る。
  // 描く前のフェーズの後始末なら新しい列の書き込みより先に走るので、こちらで消す。
  useBeforePaintSync(
    () => () => {
      clear()
    },
    [clear],
  )

  // 読んでいるやり取りの行を、列の中の転がり（DOM）で見える位置へ寄せる。
  // 開いたときと、読んでいるやり取りが替わったとき・やり取りが増えたときに寄せる。
  // `scrollIntoView` は転がる祖先まで動かすので、一覧の `scrollTop` だけを動かす。
  const turnCount = props.turns.length
  useBeforePaintSync(() => {
    const list = listRef.current
    if (list === null || turnCount < 1 || collapsed) {
      return
    }
    const row = list.querySelector<HTMLElement>(
      `[${TURN_ROW_ATTRIBUTE}="${String(readingTurnId)}"]`,
    )
    if (row === null) {
      return
    }
    scrollRowIntoView(list, row)
  }, [readingTurnId, turnCount, collapsed])

  function focusRow(step: 1 | -1): void {
    const rows = [...(listRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])]
    const current = rows.findIndex((row) => row === document.activeElement)
    const from = current === -1 ? (step === 1 ? -1 : rows.length) : current
    rows[Math.min(Math.max(from + step, 0), rows.length - 1)]?.focus()
  }

  return {
    turnRows: props.turns.map((turn) => ({
      ...turn,
      isActive: turn.id === readingTurnId,
    })),
    onSelectTurn: props.onSelectTurn,
    reportRow:
      activeReport.kind === "none"
        ? activeReport
        : {
            kind: "shown",
            label: activeReport.label,
            title: activeReport.title,
            isActive: !reached || (titleIsFirstHeading && activeIndex === 0),
          },
    onSelectReport: selectReport,
    rows: titleIsFirstHeading ? headingRows.slice(1) : headingRows,
    contentRef,
    navRef,
    listRef,
    onNavKeyDown: (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault()
        focusRow(event.key === "ArrowDown" ? 1 : -1)
      }
    },
    onSelect: jumpTo,
    collapsed,
    onToggleCollapse: () => {
      commitPanel((current) => ({ ...current, collapse: collapsed ? "open" : "collapsed" }))
    },
  }
}

type HeadingRead = {
  readonly turnId: number
  readonly folded: boolean
  readonly headedIds: readonly number[]
}

function headedIdsOf(headedKey: string): readonly number[] {
  return headedKey === "" ? [] : headedKey.split(",").map(Number)
}

/**
 * 見出しの並びに、いま読んでいる見出しとその節の印を付ける。
 * 見出しを1つも通り過ぎていない間（`reached` が偽）は、いま読んでいる印をレポートの行が持つので、見出しの行にも節の明るい字にも付けない。
 * 節は `section` の見出しから次の `section` の見出しの手前まで（先頭の `sub` は、手前に `section` が無いので自分だけの節）。
 */
function outlineRows(
  entries: readonly ReportOutlineEntry[],
  activeIndex: number,
  reached: boolean,
): readonly ReportOutlineRow[] {
  const sectionOf = (index: number): number =>
    entries.findLastIndex((entry, at) => at <= index && entry.level === "section")
  const activeSection = sectionOf(activeIndex)
  return entries.map((entry, index) => ({
    ...entry,
    headingIndex: index,
    isActive: reached && index === activeIndex,
    inActiveSection:
      reached &&
      (index === activeIndex || (activeSection !== -1 && sectionOf(index) === activeSection)),
  }))
}
