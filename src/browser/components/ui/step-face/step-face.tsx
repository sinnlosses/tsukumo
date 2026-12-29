// 番号つきの手順の顔（番号の丸と罫・条件の囲み・コマンドの枠・対処の地・題の一時的な強調）。
// 並べ方は呼び出し側が持つ。

import clsx from "clsx"
import type { ReactElement, ReactNode } from "react"

import styles from "./step-face.module.css"

export function StepNumber(props: {
  readonly value: number
  readonly size: "md" | "sm"
}): ReactElement {
  return (
    <span className={clsx(styles["step-number"], props.size === "sm" && styles["step-number-sm"])}>
      {props.value}
    </span>
  )
}

/** 番号の丸の列。`connected` は次の手順の丸まで罫を引く。番号は並び（`ol`）が伝えるので読み上げから外す。 */
export function StepRail(props: {
  readonly value: number
  readonly connected: boolean
  /** 置き方（並びの中の位置）だけを渡す。 */
  readonly className: string
}): ReactElement {
  return (
    <div
      className={clsx(
        styles["step-rail"],
        props.connected && styles["step-rail-connected"],
        props.className,
      )}
      aria-hidden="true"
    >
      <StepNumber value={props.value} size="md" />
    </div>
  )
}

/** 色を持たない枠だけの囲み。長い文は中で折り返す。 */
export function ConditionBox(props: { readonly children: ReactNode }): ReactElement {
  return <span className={styles["condition-box"]}>{props.children}</span>
}

/**
 * 1つのコマンドの枠。空白の位置でだけ折り返す（`--table` をハイフンで切らない）。枠より長い1語だけ途中で切る。
 * `action` は右端に置く操作。
 */
export function CommandFrame(props: {
  readonly text: string
  readonly action: ReactNode
}): ReactElement {
  // 1つ目の括りは空白と改行の並びで、そのまま置く。
  const pieces = [...props.text.matchAll(/(\s+)|\S+/g)]
  return (
    <div className={styles["command-frame"]}>
      <code className={styles["command-text"]}>
        {pieces.map((piece) =>
          piece[1] === undefined ? (
            <span key={piece.index} className={styles["command-word"]}>
              {piece[0]}
            </span>
          ) : (
            piece[0]
          ),
        )}
      </code>
      {props.action}
    </div>
  )
}

/** 一段持ち上げた地の箱。 */
export function RaisedPanel(props: {
  /** 置き方と中の並びだけを渡す。 */
  readonly className: string
  readonly children: ReactNode
}): ReactElement {
  return <div className={clsx(styles["raised-panel"], props.className)}>{props.children}</div>
}

/**
 * `count` が増えるたびに地を一度だけ強調する。0 は強調しない。
 * `onEnd` で呼び出し側が 0 に戻す（印が残ると、書き出した写しや開き直した畳みでもう一度光る）。
 * 動きを減らす設定は長さを潰すだけなので、終わりの知らせはそのときも来る。
 */
export function Flash(props: {
  readonly count: number
  readonly onEnd: () => void
  readonly children: ReactNode
}): ReactElement {
  return (
    <span
      key={props.count}
      className={props.count > 0 ? styles.flash : undefined}
      data-emphasized={props.count > 0 ? "" : undefined}
      onAnimationEnd={props.onEnd}
    >
      {props.children}
    </span>
  )
}
