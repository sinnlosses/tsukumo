// 設定の面の1行。名前と説明を `SETTING_ENTRIES` から引き、既定と違う項目には左端の線と、その項目だけ既定へ戻す ↺ を足す。
// パレットから「この行」を指して開かれたときは、マウント時に見える位置へ送り、動きを減らす設定でなければ一瞬光らせる。

import { useRef, type ReactElement, type ReactNode } from "react"

import { settingEntryOf, type SettingEntryKey } from "../../../../domain/setting-entry.ts"
import { useMountEffect } from "../../../../hooks/use-mount-effect.ts"
import { useSettingsRequest } from "../../../../stores/settings-request.ts"
import type { ScreenNavSettingsItem } from "../hooks/use-settings.ts"
import { ScreenNavSettingsRowFrame } from "./screen-nav-settings-row-frame.tsx"

const FOUND_MILLISECONDS = 1200

export function ScreenNavSettingsRow(props: {
  readonly itemKey: SettingEntryKey
  readonly item: ScreenNavSettingsItem
  /** 名前を `<label for>` で結ぶ入力欄の id。無ければ名前は `<span>`。 */
  readonly labelFor?: string
  /** 操作子。 */
  readonly children: ReactNode
}): ReactElement {
  const { item, itemKey, labelFor } = props
  const { label, description } = settingEntryOf(itemKey)
  const rowRef = useRef<HTMLDivElement>(null)

  useMountEffect(() => {
    const row = rowRef.current
    const { itemKey: target, clearItem } = useSettingsRequest.getState()
    if (row === null || target !== itemKey) {
      return
    }
    clearItem()
    row.scrollIntoView({ block: "center" })
    if (document.documentElement.dataset["motion"] === "reduce") {
      return
    }
    row.dataset["found"] = "true"
    const timer = window.setTimeout(() => {
      delete row.dataset["found"]
    }, FOUND_MILLISECONDS)
    return () => {
      window.clearTimeout(timer)
    }
  })

  return (
    <ScreenNavSettingsRowFrame
      ref={rowRef}
      label={label}
      labelFor={labelFor}
      description={description}
      marked={item.changed}
      reset={
        item.changed
          ? { kind: "shown", title: item.resetTitle, onReset: item.onReset }
          : { kind: "idle" }
      }
    >
      {props.children}
    </ScreenNavSettingsRowFrame>
  )
}
