// サイドシートの面の枠。上から、前後の口・閉じる口の帯 → 中身（内側で転がる） → 下端の帯。
// 非モーダルの `<aside>` で、置く側の配置先いっぱいに広がる。最上位の層には出さず、位置も測らない。
// 外を押すと閉じる・Esc・フォーカスの戻しは置く側が持ち、ここは受け取った値と呼び先を置くだけ。
// 端の口の Tab だけは器が受け、置く側が渡した行き先（`tabOut`）へ移す。

import type { KeyboardEvent, ReactElement, ReactNode, RefObject } from "react"

import { redirectEdgeTab, type EdgeTabTarget } from "../../../utils/tab-order.ts"
import { Button } from "../button/button.tsx"
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from "../icon/icon.tsx"
import { Surface } from "../surface/surface.tsx"
import styles from "./side-sheet-frame.module.css"

type SideSheetFrameProps = {
  readonly domId: string
  /** 中身の題の DOM の id。`<aside>` の `aria-labelledby` が指す。 */
  readonly titleId: string
  readonly asideRef: RefObject<HTMLElement | null>
  readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  /** 最後の口の Tab と最初の口の Shift+Tab の行き先。 */
  readonly tabOut: EdgeTabTarget
  readonly step: {
    readonly previousLabel: string
    readonly nextLabel: string
    readonly canPrevious: boolean
    readonly canNext: boolean
    readonly onStep: (delta: 1 | -1) => void
  }
  /** 閉じる口の左に並べる口。 */
  readonly tools?: ReactNode
  readonly onClose: () => void
  /** 中身。子の `<section>` が内側で転がる。 */
  readonly children: ReactNode
  readonly footer?: ReactNode
}

export function SideSheetFrame(props: SideSheetFrameProps): ReactElement {
  const { step, asideRef } = props
  return (
    <Surface tone="surface" space="none" radius="xl" shadow="none" className={styles["face"]}>
      <aside
        ref={asideRef}
        id={props.domId}
        aria-labelledby={props.titleId}
        tabIndex={-1}
        className={styles["frame"]}
        onKeyDown={(event) => {
          props.onKeyDown(event)
          if (!event.defaultPrevented) {
            redirectEdgeTab(event, props.tabOut)
          }
        }}
      >
        <div className={styles["head"]}>
          <span className={styles["tools"]}>
            <Button
              variant="ghost"
              size="action"
              pressed="none"
              disabled={!step.canPrevious}
              ariaLabel={step.previousLabel}
              disclosure={{ kind: "none" }}
              className={styles["tool"]}
              onClick={() => {
                step.onStep(-1)
              }}
            >
              <ChevronLeftIcon />
            </Button>
            <Button
              variant="ghost"
              size="action"
              pressed="none"
              disabled={!step.canNext}
              ariaLabel={step.nextLabel}
              disclosure={{ kind: "none" }}
              className={styles["tool"]}
              onClick={() => {
                step.onStep(1)
              }}
            >
              <ChevronRightIcon />
            </Button>
          </span>
          <span className={styles["tools"]}>
            {props.tools}
            <Button
              variant="ghost"
              size="action"
              pressed="none"
              disabled={false}
              ariaLabel="閉じる"
              disclosure={{ kind: "none" }}
              className={styles["tool"]}
              onClick={props.onClose}
            >
              <CloseIcon />
            </Button>
          </span>
        </div>
        <div className={styles["body"]}>{props.children}</div>
        {props.footer}
      </aside>
    </Surface>
  )
}
