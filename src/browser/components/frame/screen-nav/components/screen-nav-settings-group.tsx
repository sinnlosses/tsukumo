// 設定の面の中で行を束ねる群。見出し（名前と任意の注）は面を転がしても上端に残る。

import { useId, type ReactElement, type ReactNode } from "react"

import { useResizeObservedRef } from "../../../../hooks/use-observed-ref.ts"
import styles from "./screen-nav-settings.module.css"

export function ScreenNavSettingsGroup(props: {
  readonly label: string
  readonly note?: string
  readonly children: ReactNode
}): ReactElement {
  const id = useId()
  const labelId = `${id}-label`
  const noteId = `${id}-note`
  const headingRef = useResizeObservedRef<HTMLDivElement>(reserveHeadingHeight, () => {})

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      aria-describedby={props.note === undefined ? undefined : noteId}
      className={styles["screen-nav-settings-group"]}
    >
      <div
        ref={headingRef}
        data-group-heading=""
        className={styles["screen-nav-settings-group-heading"]}
      >
        <h3 id={labelId} className={styles["screen-nav-settings-group-label"]}>
          {props.label}
        </h3>
        {props.note !== undefined && (
          <p id={noteId} className={styles["screen-nav-settings-group-note"]}>
            {props.note}
          </p>
        )}
      </div>
      {props.children}
    </div>
  )
}

/**
 * 留まった見出しの下へフォーカスが隠れないよう、面の器の `scroll-padding` に使う高さを、器の中でいちばん高い見出しに合わせる。
 * 注が折り返す行数は幅で変わるので、CSS の行数では決められない。
 */
function reserveHeadingHeight(heading: HTMLElement): void {
  const scroller = heading.closest<HTMLElement>("[data-face-scroll]")
  if (scroller === null) {
    return
  }
  const tallest = Math.max(
    ...Array.from(scroller.querySelectorAll<HTMLElement>("[data-group-heading]")).map(
      (each) => each.offsetHeight,
    ),
  )
  scroller.style.setProperty("--face-heading-height", `${String(tallest)}px`)
}
