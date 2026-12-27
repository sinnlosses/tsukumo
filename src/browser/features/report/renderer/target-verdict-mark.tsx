// 目標に対する達否の印。状態の色を持つのは図柄だけで、語と差は地の字。

import type { ReactElement } from "react"

import { StatusIcon } from "../../../components/ui/status-icon/status-icon.tsx"
import { TARGET_VERDICTS, type TargetVerdict } from "../domain/target-verdict.ts"
import notationStyles from "./report-notation.module.css"

type TargetVerdictMarkProps = {
  readonly verdict: TargetVerdict
  /** 目標との差の字。空なら語だけを書く。 */
  readonly gap: string
}

export function TargetVerdictMark(props: TargetVerdictMarkProps): ReactElement {
  const { status, label } = TARGET_VERDICTS[props.verdict]
  return (
    <span className={notationStyles["report-stat-verdict"]}>
      <StatusIcon status={status} label="" />
      {props.gap.trim() === "" ? label : `${label} ${props.gap}`}
    </span>
  )
}
