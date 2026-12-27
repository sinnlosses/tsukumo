// 進み具合のプログレスバーの下端に沿う区間の下線と、区間を押すと開くフェーズの詳細。

import type { ReactElement } from "react"

import { Popover } from "../../../../ui/popover/popover.tsx"
import type { WorkStripPhaseDetail } from "./hooks/use-work-strip-phase-detail.ts"
import type { WorkStripSegmentsModel } from "./hooks/use-work-strip-segment-list.ts"
import { PhaseDetailBody } from "./phase-detail-body.tsx"
import styles from "./work-strip.module.css"

/** 区間が開く面の、まだ区間を選んでいないときの読み上げの名前。 */
const PHASE_DETAIL_LABEL = "フェーズの詳細"

/**
 * 帯の下端に沿う、フェーズを等分した区間の並び。区間はそれぞれボタンで、名前は読み上げと `title` で持つ。
 * 押すとその区間の下にフェーズの詳細が重なって出る。面は最後に押した区間を口にする。
 * `pressable` でないとき（狭い画面）は押せない飾りの線だけを描く。
 */
export function SegmentTrack(props: {
  readonly track: Extract<WorkStripSegmentsModel, { readonly kind: "shown" }>
  readonly phaseDetail: WorkStripPhaseDetail
  readonly pressable: boolean
}): ReactElement {
  const { track, phaseDetail } = props
  const { popup, place, anchorRef, onSegmentPress } = phaseDetail
  const settle = track.settle === "open" ? undefined : track.settle
  if (!props.pressable) {
    return (
      <ol aria-hidden="true" className={styles["work-strip-segment-list"]} data-settle={settle}>
        {track.segments.map((segment) => (
          <li key={segment.key}>
            <span
              className={styles["work-strip-segment"]}
              data-segment-key={segment.key}
              data-segment-state={segment.state}
              data-unseen={segment.unseen ? "true" : undefined}
              data-landing={segment.landing ? "true" : undefined}
              onAnimationEnd={() => {
                track.onLanded(segment.key)
              }}
            >
              <span className={styles["work-strip-segment-line"]} />
            </span>
          </li>
        ))}
      </ol>
    )
  }
  return (
    <>
      <ol className={styles["work-strip-segment-list"]} data-settle={settle}>
        {track.segments.map((segment) => (
          <li key={segment.key}>
            <button
              type="button"
              className={styles["work-strip-segment"]}
              aria-label={segment.label}
              title={segment.label}
              aria-expanded={popup.kind === "open" && popup.segmentKey === segment.key}
              data-segment-key={segment.key}
              data-segment-state={segment.state}
              data-unseen={segment.unseen ? "true" : undefined}
              data-landing={segment.landing ? "true" : undefined}
              onClick={(event) => {
                onSegmentPress(segment.key, event.currentTarget)
              }}
              onAnimationEnd={() => {
                track.onLanded(segment.key)
              }}
            >
              <span aria-hidden="true" className={styles["work-strip-segment-line"]} />
            </button>
          </li>
        ))}
      </ol>
      <Popover
        open={popup.kind === "open"}
        anchorRef={anchorRef}
        ariaLabel={popup.kind === "open" ? `${popup.detail.name} の詳細` : PHASE_DETAIL_LABEL}
        width={place.width}
        placement={{ kind: "at", left: place.left, top: place.top }}
        onClose={phaseDetail.onClose}
        className=""
      >
        {popup.kind === "open" && <PhaseDetailBody detail={popup.detail} />}
      </Popover>
    </>
  )
}
