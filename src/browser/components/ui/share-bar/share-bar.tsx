// 件数の割合を 1 本の帯に区間で並べる部品。区間の幅は `count` の比で決め、0 件の区間は描かない。
// 色は `Badge` の `tone` と同じ意味（`ng`・`warn`・`neutral`）で引く。色だけで意味を伝えないため、`label` に読み上げの文を入れ、帯のそばに件数の語を置く。

import clsx from "clsx"
import type { ReactElement } from "react"

import styles from "./share-bar.module.css"

type ShareBarTone = "ng" | "warn" | "neutral"

export type ShareBarSegment = {
  readonly tone: ShareBarTone
  readonly count: number
}

export type ShareBarProps = {
  readonly segments: readonly ShareBarSegment[]
  /** 読み上げの文（例: 重大 2・軽微 2・見送り 1 の割合）。 */
  readonly label: string
  /** 置き方（margin・flex・align-self など）だけを渡す。 */
  readonly className: string
}

const TONE_FACE = {
  ng: styles["share-bar-segment-ng"],
  warn: styles["share-bar-segment-warn"],
  neutral: styles["share-bar-segment-neutral"],
} satisfies Record<ShareBarTone, string>

export function ShareBar(props: ShareBarProps): ReactElement {
  return (
    <div role="img" aria-label={props.label} className={clsx(styles["share-bar"], props.className)}>
      {props.segments
        .filter((segment) => segment.count > 0)
        .map((segment, index) => (
          <span
            key={`${String(index)}:${segment.tone}`}
            data-tone={segment.tone}
            className={TONE_FACE[segment.tone]}
            style={{ "--share-count": String(segment.count) }}
          />
        ))}
    </div>
  )
}
