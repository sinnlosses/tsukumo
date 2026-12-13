// ステップの本文の顔（枠・地・角丸・余白）。外側の要素（section・Disclosure）は置き方・役目・状態の class を持ち、中身をこの顔で包む。

import type { ReactElement, ReactNode } from "react"

import type { MainViewLaneMark } from "../../../../../../shared/session/main-view-shape.ts"
import { Surface } from "../../../../ui/surface/surface.tsx"
import styles from "./main-view.module.css"

/** 最終レポート・草稿・失敗の表示の顔。 */
export function StepFace(props: { readonly children: ReactNode }): ReactElement {
  return (
    <Surface
      tone="surface"
      space="none"
      radius="md"
      shadow="none"
      className={styles["main-step-face"]}
    >
      {props.children}
    </Surface>
  )
}

/** 中間レポートの顔（破線の枠）。`Disclosure` の外に置く。`lane` があれば左の縁に線を足す。 */
export function InterimStepFace(props: {
  readonly children: ReactNode
  readonly lane?: MainViewLaneMark
}): ReactElement {
  if (props.lane?.edge === "solid") {
    return (
      <Surface
        tone="surface"
        space="none"
        radius="md"
        shadow="none"
        className={styles["main-step-face-lane-solid"]}
      >
        {props.children}
      </Surface>
    )
  }
  if (props.lane?.edge === "dotted") {
    return (
      <Surface
        tone="surface"
        space="none"
        radius="md"
        shadow="none"
        className={styles["main-step-face-lane-dotted"]}
      >
        {props.children}
      </Surface>
    )
  }
  return (
    <Surface
      tone="surface"
      space="none"
      radius="md"
      shadow="none"
      className={styles["main-step-face-interim"]}
    >
      {props.children}
    </Surface>
  )
}
