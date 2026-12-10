// 設定の面の1行の配置。左に名前と説明、右に幅を決めた操作の列（操作と ↺ の枠）を置き、印のある行は左端に差し色の線を引く。
// ↺ の無い行も枠を空けて、操作の左端と右端を行どうしでそろえる。

import { RotateCcw } from "lucide-react"
import type { ReactElement, ReactNode, Ref } from "react"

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
      <div className={styles["screen-nav-settings-control"]}>
        <div className={styles["screen-nav-settings-control-main"]}>{props.children}</div>
        {reset.kind === "shown" && (
          <button
            type="button"
            className={styles["screen-nav-settings-item-reset"]}
            aria-label={reset.title}
            title={reset.title}
            onClick={reset.onReset}
          >
            <RotateCcw size={14} strokeWidth={1.8} />
          </button>
        )}
      </div>
      {props.marked && (
        <span className={styles["screen-nav-settings-row-mark"]} aria-hidden="true" />
      )}
    </div>
  )
}
