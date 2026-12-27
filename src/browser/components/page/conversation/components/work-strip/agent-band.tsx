// 担当のバッジの状態の印と、末尾の語の色。印は読み上げの名前が状態を言うので読み上げない。

import type { ReactElement } from "react"

import type { WorkflowDiagramBoxState } from "../../../../../domain/workflow-box-state.ts"
import { CheckIcon } from "../../../../ui/icon/icon.tsx"
import type { TextTone } from "../../../../ui/text/text.tsx"
import type { BandTail } from "./domain/band-group.ts"
import styles from "./work-strip.module.css"

/** 末尾の語の色。赤は失敗だけ。 */
export const TAIL_TONE = {
  running: "ink-quiet",
  waiting: "ink-quiet",
  done: "ink-quiet",
  sentBack: "state-warn",
  failed: "state-ng",
  stopped: "ink-quiet",
} as const satisfies Record<BandTail["kind"], TextTone>

/** 作業中は点・済みはチェック・待ちは輪・失敗と止まったは四角。 */
export function BandMark(props: { readonly state: WorkflowDiagramBoxState }): ReactElement {
  return (
    <span aria-hidden="true" className={styles["agent-band-mark"]} data-state={props.state}>
      {props.state === "running" && <span className={styles["agent-band-dot"]} />}
      {props.state === "done" && <CheckIcon />}
      {props.state === "waiting" && <span className={styles["agent-band-ring"]} />}
      {(props.state === "failed" || props.state === "stopped") && (
        <span className={styles["agent-band-square"]} />
      )}
    </span>
  )
}
