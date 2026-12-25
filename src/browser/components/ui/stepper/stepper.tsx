// 手順の並び（番号の丸・縦の線・題・本文）を描く部品。中身は Astryx の `Stepper` と `Step`。

import { Step as AstryxStep, Stepper as AstryxStepper } from "@astryxdesign/core/Stepper"
import type { ReactElement, ReactNode } from "react"

import { CirclePauseIcon } from "../icon/icon.tsx"
import styles from "./stepper.module.css"

/**
 * 並びが進み具合を持つか。
 * progress は今のフェーズまで線と番号に色を付ける。sequence は進み具合の無い順番の並びで、
 * どのフェーズの題も地の色で描く。
 * 印は、sequence か横の並びなら1本の線の上に置き、縦の progress なら `joinedTrack` が無ければ線と分けて置く
 * （横で分けると、Astryx が狭い器で畳んだときに印を描かず横棒だけになる）。
 */
export type StepperProgress =
  | {
      readonly kind: "progress"
      /** 今の手順の番号（0 始まり）。どれも今でないときは -1。 */
      readonly activeStep: number
      /** 今のフェーズの題を太字・地の色に、済んだフェーズとこれからのフェーズの題を控えめの色にするか。 */
      readonly emphasizeActive: boolean
    }
  | { readonly kind: "sequence" }

export type StepperProps = {
  readonly progress: StepperProgress
  /** 手順の並びの名前（読み上げ用）。 */
  readonly label: string
  /** 並べる向き。省くと縦。 */
  readonly orientation?: "horizontal" | "vertical"
  /**
   * 縦の progress でも印を1本の線の上に置き、段ごとの線の継ぎ目を重ね、
   * これからの段の丸を地から浮かせるか。
   */
  readonly joinedTrack?: boolean
  /** 行の詰め方（Astryx の既定は balanced）。 */
  readonly density: "compact" | "balanced" | "spacious"
  /** 題の字の段。standard は Astryx の既定、secondary は `--font-secondary`。 */
  readonly textSize: "standard" | "secondary"
  readonly children: ReactNode
}

export function Stepper(props: StepperProps): ReactElement {
  const { progress } = props
  const orientation = props.orientation ?? "vertical"
  return (
    <AstryxStepper
      className={styles["stepper"]}
      data-emphasis={emphasisOf(progress)}
      data-text-size={props.textSize}
      data-joined-track={props.joinedTrack}
      density={props.density}
      activeStep={progress.kind === "progress" ? progress.activeStep : -1}
      indicatorPosition={
        progress.kind === "sequence" || orientation === "horizontal" || props.joinedTrack === true
          ? "on-track"
          : "separated"
      }
      label={props.label}
      orientation={orientation}
    >
      {props.children}
    </AstryxStepper>
  )
}

export type StepProps = {
  /** 0 始まりの番号。 */
  readonly step: number
  readonly label: string
  readonly children?: ReactNode
  /** 番号の丸の行で、題の後ろに置くもの。 */
  readonly end?: ReactNode
  /** 済み・今・これからに関わらず、いつも番号の丸で描くか。省くと進み具合で変わる。 */
  readonly alwaysNumbered?: boolean
  readonly description?: string
  /** 止めた段階か。`alwaysNumbered` より先に効く。 */
  readonly stopped?: boolean
  /** 止めた段階の印の色。省くと失敗の赤、`waiting` は答えを待って止めた橙。 */
  readonly stoppedTone?: "error" | "waiting"
}

export function Step(props: StepProps): ReactElement {
  return (
    <AstryxStep
      step={props.step}
      label={props.label}
      description={props.description}
      endContent={props.end}
      status={props.stopped === true ? STOPPED_STATUS[props.stoppedTone ?? "error"] : undefined}
      indicator={indicatorOf(props)}
    >
      {props.children}
    </AstryxStep>
  )
}

const STOPPED_STATUS = { error: "error", waiting: "warning" } as const

// Astryx は今の段階の印に status の色も絵も付けず、印を渡したときだけ status の色で塗る。
function indicatorOf(props: StepProps): ReactNode {
  if (props.stopped === true) {
    return <CirclePauseIcon />
  }
  return props.alwaysNumbered === true ? "number" : "auto"
}

function emphasisOf(progress: StepperProgress): "active" | "none" | "sequence" {
  if (progress.kind === "sequence") {
    return "sequence"
  }
  return progress.emphasizeActive ? "active" : "none"
}
