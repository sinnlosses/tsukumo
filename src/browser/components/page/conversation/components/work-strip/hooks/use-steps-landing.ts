// 「手順」の一覧を開いたとき、フォーカスを面の根へ移すフック。
// 失敗した手順を指して開いたときは、最初の失敗の行までスクロールしてその行へ移す。
// 開くレーンが替わったときは、フォーカスを面の根に置いたまま、開いたレーンの区画を見える位置まで転がす。

import { useRef, type RefObject } from "react"

import { useExternalSync } from "../../../../../../hooks/use-external-sync.ts"
import type { StepsLanding } from "../../../stores/work-strip-step-list.ts"
import styles from "../work-strip.module.css"

/** 失敗の行の開閉の見出し（`CurrentWorkStepGroup` の行の包みに付く `data-step-failed` の中のボタン）。 */
const FAILED_STEP_TRIGGER = "[data-step-failed] button[aria-expanded]"

/** 開いたレーンの区画（`LaneItem` が開いたレーンだけに付ける）。 */
const OPEN_LANE = "[data-open-lane='true']"

/** 面の中で転がしても貼り付く、頭と下端の案内の行（`StepsList` が付ける class）。 */
const STICKY_HEAD = `.${styles["work-strip-steps-head"]}`
const STICKY_KEYS = `.${styles["work-strip-steps-keys"]}`

/** 押した畳んだ行の、転がす祖先の上端からの位置。押していない（↑↓・プルダウン）ときは `none`。 */
type PressedRow = { readonly kind: "none" } | { readonly kind: "at"; readonly top: number }

const NO_PRESSED_ROW = { kind: "none" } as const satisfies PressedRow

/** 一覧の根に付ける ref。`landing` が `top` のとき、または失敗の行が無いときは、根へフォーカスを移す。 */
export function useStepsLanding(landing: StepsLanding): {
  readonly listRef: RefObject<HTMLDivElement | null>
  /** 畳んだ行を押す直前に、その行の位置を控える。次のレーンへの着地で、開いたレーンの頭をその位置へそろえる。 */
  readonly rememberRow: (taskId: string) => void
} {
  const listRef = useRef<HTMLDivElement>(null)
  const pressedRow = useRef<PressedRow>(NO_PRESSED_ROW)

  const rememberRow = (taskId: string): void => {
    const row = listRef.current?.querySelector<HTMLElement>(`[data-lane="${CSS.escape(taskId)}"]`)
    const [scroller] = row === undefined || row === null ? [] : scrollersOf(row)
    pressedRow.current =
      row === undefined || row === null || scroller === undefined
        ? NO_PRESSED_ROW
        : {
            kind: "at",
            top: row.getBoundingClientRect().top - scroller.getBoundingClientRect().top,
          }
  }

  useExternalSync(() => {
    const list = listRef.current
    if (list === null) {
      return
    }
    if (landing.kind === "lane") {
      list.focus({ preventScroll: true })
      scrollOpenLaneIn(list, pressedRow.current)
      pressedRow.current = NO_PRESSED_ROW
      return
    }
    const trigger =
      landing.kind === "top"
        ? undefined
        : (list.querySelector<HTMLElement>(FAILED_STEP_TRIGGER) ?? undefined)
    if (trigger === undefined) {
      list.focus({ preventScroll: true })
      return
    }
    trigger.scrollIntoView({ block: "nearest" })
    trigger.focus({ preventScroll: true })
  }, [landing])

  return { listRef, rememberRow }
}

/** 中身があふれて転がる祖先を、近い順に並べる。 */
function scrollersOf(element: HTMLElement): readonly HTMLElement[] {
  const ancestors: HTMLElement[] = []
  for (let up = element.parentElement; up !== null; up = up.parentElement) {
    ancestors.push(up)
  }
  return ancestors.filter(
    (candidate) =>
      ["auto", "scroll"].includes(getComputedStyle(candidate).overflowY) &&
      candidate.scrollHeight > candidate.clientHeight,
  )
}

/**
 * 開いたレーンの区画を押した行の位置へそろえてから、頭と手元（下端）が転がす祖先の中に入るまで転がす。区画が祖先より高いときは頭をそろえる。
 * 面全体が1つの転がす器なので、図の中に別の器は無い。
 */
function scrollOpenLaneIn(list: HTMLElement, pressed: PressedRow): void {
  const section = list.querySelector<HTMLElement>(OPEN_LANE)
  if (section === null) {
    return
  }
  const [scroller] = scrollersOf(section)
  if (scroller === undefined) {
    section.scrollIntoView({ block: "nearest" })
    return
  }
  const view = scroller.getBoundingClientRect()
  if (pressed.kind === "at") {
    scroller.scrollTop += section.getBoundingClientRect().top - view.top - pressed.top
  }
  // 面の頭と下端の案内の行は貼り付いて中身を覆うので、見える範囲から除く。
  const visibleTop = view.top + stickyHeightOf(scroller, STICKY_HEAD)
  const visibleBottom = view.bottom - stickyHeightOf(scroller, STICKY_KEYS)
  const box = section.getBoundingClientRect()
  if (box.height >= visibleBottom - visibleTop || box.top < visibleTop) {
    scroller.scrollTop += box.top - visibleTop
  } else if (box.bottom > visibleBottom) {
    scroller.scrollTop += box.bottom - visibleBottom
  }
}

function stickyHeightOf(scroller: HTMLElement, selector: string): number {
  return scroller.querySelector<HTMLElement>(selector)?.offsetHeight ?? 0
}
