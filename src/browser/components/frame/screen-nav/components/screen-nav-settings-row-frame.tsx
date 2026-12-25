// 設定の面の1行の配置。左に名前と説明、右に幅を決めた操作の列（操作と ↺ の枠）を置き、印のある行は左端に差し色の線を引く。
// `idle` は ↺ が無くても枠を空けて、操作の左端と右端を行どうしでそろえる。`none` は枠を持たず、操作が列の幅をすべて使う。

import { RotateCcw } from "lucide-react"
import type { ReactElement, ReactNode, Ref } from "react"

import { Button } from "../../../ui/button/button.tsx"
import { Text } from "../../../ui/text/text.tsx"
import styles from "./screen-nav-settings.module.css"

export function ScreenNavSettingsRowFrame({
  ref,
  ...props
}: {
  readonly ref?: Ref<HTMLDivElement>
  readonly label: string
  /** 名前を `<label for>` で結ぶ入力欄の id。無ければ名前は `<span>`。 */
  readonly labelFor?: string
  readonly description: string
  readonly marked: boolean
  readonly reset:
    | { readonly kind: "idle" }
    | { readonly kind: "shown"; readonly title: string; readonly onReset: () => void }
    | { readonly kind: "none" }
  readonly children: ReactNode
}): ReactElement {
  const { label, labelFor, reset } = props

  return (
    <div ref={ref} className={styles["screen-nav-settings-row"]}>
      <div className={styles["screen-nav-settings-name"]}>
        {labelFor === undefined ? <span>{label}</span> : <label htmlFor={labelFor}>{label}</label>}
        <Text
          element="p"
          size="label"
          tone="ink-quiet"
          weight="inherit"
          className={styles["screen-nav-settings-description"]}
        >
          {props.description}
        </Text>
      </div>
      <div
        className={
          reset.kind === "none"
            ? styles["screen-nav-settings-control-without-reset"]
            : styles["screen-nav-settings-control"]
        }
      >
        <div className={styles["screen-nav-settings-control-main"]}>{props.children}</div>
        {reset.kind === "shown" && (
          <Button
            variant="ghost"
            size="label"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            ariaLabel={reset.title}
            title={reset.title}
            className={styles["screen-nav-settings-item-reset"]}
            onClick={reset.onReset}
          >
            <RotateCcw size={14} strokeWidth={1.8} />
          </Button>
        )}
      </div>
      {props.marked && (
        <span className={styles["screen-nav-settings-row-mark"]} aria-hidden="true" />
      )}
    </div>
  )
}
