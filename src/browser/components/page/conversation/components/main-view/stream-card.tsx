// 会話の流れの中の、投稿（右寄せ）・セリフ（左寄せ）・フェーズの札。
// 依頼は依頼の塊（札と地の文）、補足は小見出し「作業中に送信」の下に文面と添えた画像を置いて投稿にする。

import type { ReactElement, ReactNode } from "react"

import type { TaskSummaryResult } from "../../../../../../shared/repository/task-summary.ts"
import type { MainViewTurn } from "../../../../../../shared/session/main-view-shape.ts"
import { currentPhaseOf } from "../../../../../../shared/session/work-plan.ts"
import { MapBoxBadge } from "../../../../../features/architecture-map/map-box-badge.tsx"
import { splitMapBoxMention } from "../../../../../features/architecture-map/map-box-mention.ts"
import { usePhoneWidth } from "../../../../../hooks/use-phone-width.ts"
import { localTimeZoneId } from "../../../../../utils/clock.ts"
import { Text } from "../../../../ui/text/text.tsx"
import { recordClockStamp, type ClockStamp } from "../../domain/clock-stamp.ts"
import { useViewedSpeech } from "../../stores/viewed-speech.ts"
import type { VoiceSeat } from "../../stores/voice-band.ts"
import { PromptDocumentCards, PromptImageThumbnails } from "../prompt-image/prompt-image.tsx"
import { StreamPostRow, StreamSpeechRow, StreamTyping } from "../stream-row/stream-row.tsx"
import type { ProgressItem, StreamItem } from "./domain/stream-item-list.ts"
import { USER_SPEAKER_NAME, type RowPresentation } from "./domain/stream-presentation.ts"
import type { VoiceSlot } from "./domain/voice-slot.ts"
import { useArrivingBubble } from "./hooks/use-arriving-bubble.ts"
import styles from "./main-view.module.css"
import { PhoneVoiceBubble } from "./phone-voice-bubble.tsx"
import { RequestBlock } from "./request-block.tsx"
import { StreamAim } from "./stream-aim.tsx"

type PostRowProps = {
  readonly turn: MainViewTurn
  readonly tasks: TaskSummaryResult
  readonly row: Extract<StreamItem, { readonly kind: "post" }>
  readonly presentation: RowPresentation
}

/** 右寄せの投稿。狭い画面の依頼は、投稿の行の代わりに依頼の塊が自分の吹き出しと時刻を持つ。 */
export function PostRow(props: PostRowProps): ReactElement {
  const { row, turn } = props
  const phoneWidth = usePhoneWidth()
  if (phoneWidth && row.record.kind === "request" && turn.request !== undefined) {
    return <RequestBlock request={turn.request} tasks={props.tasks} withTime />
  }
  const aside = row.record.kind === "aside" ? splitMapBoxMention(row.record.text) : undefined
  const asideBadge = aside?.badge
  const asideText = aside?.rest
  const copyText = row.record.kind === "aside" ? row.record.text : turn.request?.text
  return (
    <StreamPostRow
      time={clockOf(row.at)}
      speakerName={USER_SPEAKER_NAME}
      className={styles["stream-post"] ?? ""}
      {...(copyText === undefined ? {} : { copyText })}
    >
      {row.record.kind === "aside" ? (
        <>
          <Text
            element="p"
            size="label"
            tone="ink-quiet"
            weight="inherit"
            className={styles["stream-post-heading"] ?? ""}
          >
            作業中に送信
          </Text>
          {asideBadge !== undefined && <MapBoxBadge badge={asideBadge} />}
          {asideText}
          <PromptImageThumbnails images={row.record.images} />
          <PromptDocumentCards documents={row.record.documents} />
        </>
      ) : (
        turn.request !== undefined && (
          <RequestBlock request={turn.request} tasks={props.tasks} withTime={false} />
        )
      )}
    </StreamPostRow>
  )
}

/**
 * 左寄せのセリフ・反応。押すと立ち絵がそのセリフの表情になる。
 * 尾の付いている行（留めた行か、留めていないときの最新の行）を押すと最新へ戻る。
 * `seat` は声の1件として器へ描くときだけ渡し、狭い画面の席（`balloon`）では立ち絵の横の吹き出しにする。
 */
export function SayRow(props: {
  readonly row: Extract<StreamItem, { readonly kind: "say" }>
  readonly turnId: number
  readonly presentation: RowPresentation
  readonly speakerName: string
  readonly seat?: VoiceSeat
}): ReactElement {
  const toggle = useViewedSpeech((state) => state.toggle)
  const release = useViewedSpeech((state) => state.release)
  const onPress = (): void => {
    if (props.presentation.followed) {
      release()
    } else {
      toggle(props.turnId, props.row.speechIndex)
    }
  }
  if (props.seat === "balloon") {
    return (
      <PhoneVoiceBubble
        line={{ kind: "text", text: props.row.record.text, time: clockOf(props.row.at) }}
        pressed={props.presentation.pinned}
        onPress={onPress}
      />
    )
  }
  return (
    <StreamSpeechRow
      text={props.row.record.text}
      mapBadges
      time={clockOf(props.row.at)}
      liveness={props.presentation.liveness}
      aim={props.presentation.followed ? <StreamAim /> : undefined}
      speakerName={props.speakerName}
      selected={props.presentation.pinned}
      pop={false}
      {...(props.presentation.arrival === undefined ? {} : { arrival: props.presentation.arrival })}
      onToggle={onPress}
      onRelease={release}
    />
  )
}

/**
 * 声の器に出す迎える反応（迎えの挨拶・おかえり）。流れのセリフの行と同じ部品で、いまの一言として明るくする。
 * 押すと最新へ戻る（器の迎える反応は留める先にしない）。別の行を留めているあいだは落ち着いた面にして尾を付けない。
 * 書いている途中は「…」を出す。狭い画面の席（`seat` が `balloon`）では立ち絵の横の吹き出しにする。
 */
export function VoiceSlotRow(props: {
  readonly voice: VoiceSlot
  readonly speakerName: string
  readonly seat?: VoiceSeat
}): ReactNode {
  const pinned = useViewedSpeech((state) => state.viewed.kind === "pinned")
  const release = useViewedSpeech((state) => state.release)
  const arriving = useArrivingBubble()
  const { voice } = props
  if (voice.kind === "none") {
    return undefined
  }
  if (props.seat === "balloon") {
    return (
      <PhoneVoiceBubble
        line={
          voice.kind === "writing"
            ? { kind: "writing" }
            : {
                kind: "text",
                text: voice.text,
                time: recordClockStamp(voice.time, localTimeZoneId()),
              }
        }
        pressed={false}
        onPress={release}
      />
    )
  }
  if (voice.kind === "writing") {
    return <StreamTyping />
  }
  return (
    <StreamSpeechRow
      text={voice.text}
      mapBadges
      time={recordClockStamp(voice.time, localTimeZoneId())}
      liveness={pinned ? "plain" : "live"}
      aim={pinned ? undefined : <StreamAim />}
      speakerName={props.speakerName}
      selected={false}
      pop={false}
      {...(!pinned && arriving.kind === "arriving" ? { arrival: arriving.bubble } : {})}
      onToggle={release}
    />
  )
}

/** 離れていたあいだに足された行の手前の線。固定の文で、キャラクターのセリフにしない。 */
export function AwaySeamLine(props: { readonly label: string }): ReactElement {
  return (
    <div role="separator" className={styles["away-seam"]} data-away-seam="">
      <Text
        element="span"
        size="label"
        tone="ink-quiet"
        weight="inherit"
        className={styles["away-seam-text"]}
      >
        <span className={styles["away-seam-lead"]}>ここから新しい</span>
        {props.label}
      </Text>
    </div>
  )
}

type PlanRecord = Extract<ProgressItem, { readonly kind: "plan" }>["record"]

/** フェーズの札。ワークプランの記録が指す、そのとき走っているフェーズ。 */
export function PlanCard(props: { readonly record: PlanRecord }): ReactElement {
  return (
    <div className={styles["stream-plan"]}>
      <Text element="span" size="label" tone="ink-quiet" weight="inherit" className="">
        {planLabel(props.record)}
      </Text>
    </div>
  )
}

function clockOf(at?: number): ClockStamp {
  return at === undefined
    ? { kind: "unknown" }
    : recordClockStamp({ kind: "stamped", at }, localTimeZoneId())
}

function planLabel(record: PlanRecord): string {
  const phase = currentPhaseOf({ ...record, kind: "planned" })
  const first = phase.kind === "phase" ? phase.indexes.at(0) : undefined
  if (phase.kind !== "phase" || first === undefined) {
    return "フェーズが済んだ"
  }
  return `フェーズ ${String(first + 1)}/${String(phase.count)} ${phase.name}`
}
