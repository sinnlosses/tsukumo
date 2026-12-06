// 説明の枠の、承知した兆候の区画と傾向の字。承知は知らせる兆候の件数に数えず、弱い字で理由を添える。

import type { ReactElement } from "react"

import type {
  MapAcknowledged,
  MapTrend,
} from "../../../../shared/architecture-map/architecture-map.ts"
import { signKindLabelOf } from "../domain/map-sign-label.ts"
import { trendDiffOf, trendLineOf } from "../domain/map-sign-trend.ts"
import descriptionStyles from "./map-layer-description.module.css"
import { Rows, Section } from "./map-layer-description.tsx"
import styles from "./map-sign-acknowledged.module.css"

export function AcknowledgedSigns(props: {
  readonly acknowledged: readonly MapAcknowledged[]
}): ReactElement {
  return (
    <Section label={`承知した兆候 ${String(props.acknowledged.length)}件`}>
      <Rows>
        {props.acknowledged.map((sign, index) => {
          return (
            <li key={`${sign.boxes.join(",")}:${String(index)}`} className={styles["acknowledged"]}>
              <span className={descriptionStyles["row"]}>
                <span>{signKindLabelOf(kindNameOf(sign))}</span>
                <span>{countLabelOf(sign)}</span>
              </span>
              <span>{sign.reason}</span>
            </li>
          )
        })}
      </Rows>
    </Section>
  )
}

export function SignTrend(props: {
  readonly trend: MapTrend
  readonly kinds: readonly string[]
}): ReactElement {
  const shown = props.trend.filter((entry) => props.kinds.includes(entry.kind))
  if (shown.length === 0) {
    return <></>
  }
  return (
    <Section label="傾向（地図全体の件数）">
      <Rows>
        {shown.map((entry) => {
          const diff = trendDiffOf(entry.points)
          return (
            <li key={entry.kind} className={descriptionStyles["row"]}>
              <span>{signKindLabelOf(entry.kind)}</span>
              <span>
                {diff === "" ? trendLineOf(entry.points) : `${trendLineOf(entry.points)}　${diff}`}
              </span>
            </li>
          )
        })}
      </Rows>
    </Section>
  )
}

/** 承知した兆候の種類の名前。知らない種類は `name`。 */
export function kindNameOf(sign: MapAcknowledged): string {
  return sign.kind === "unknown" ? sign.name : sign.kind
}

/** 承知した時点の数と今の根拠の数。知らない種類は今の数を出さない。 */
function countLabelOf(sign: MapAcknowledged): string {
  const then = `承知した時点 ${String(sign.acknowledgedCount)}`
  switch (sign.kind) {
    case "cycle":
      return `${then} → 今 ${String(sign.edges.reduce((sum, edge) => sum + edge.count, 0))}`
    case "hidden-coupling":
      return `${then} → 今 ${String(sign.coChanges)}`
    case "unstable-base":
      return `${then} → 今 ${String(sign.dependents)}`
    case "reason-gap":
      return `${then} → 今 ${String(sign.commits)}`
    case "outcome":
      return `${then} → 今 ${String(sign.reworked)}`
    case "unknown":
      return then
  }
}
