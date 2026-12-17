// 設定のダイアログの面の枠。スクロールする中に面の名前と中身の表を置き、下の帯（`foot`）を面の下端に置く。
// 下の帯を持たない面は `foot` に `undefined` を渡す。

import type { ReactElement, ReactNode } from "react"

import { Text } from "../../../ui/text/text.tsx"
import type { ScreenNavSettingsSaveNotice } from "../hooks/use-preference-save.ts"
import styles from "./screen-nav-settings-face-frame.module.css"
import {
  ScreenNavSettingsStore,
  type ScreenNavSettingsStoreProps,
} from "./screen-nav-settings-store.tsx"
import gearStyles from "./screen-nav-settings.module.css"

export function ScreenNavSettingsFaceFrame(props: {
  readonly title: string
  readonly store: ScreenNavSettingsStoreProps
  readonly children: ReactNode
  readonly foot?: ReactNode
  readonly saveNotice?: ScreenNavSettingsSaveNotice
}): ReactElement {
  return (
    <>
      <div data-face-scroll="" className={styles["face-scroll"]}>
        <Text element="h2" size="heading" tone="ink" weight="bold" className={styles["face-title"]}>
          {props.title}
        </Text>
        <ScreenNavSettingsStore {...props.store} />
        {props.saveNotice !== undefined && (
          <div role="status">
            {props.saveNotice.kind === "shown" && (
              <Text
                element="p"
                size="label"
                tone="state-warn"
                weight="inherit"
                className={styles["save-notice"]}
              >
                {props.saveNotice.text}
              </Text>
            )}
          </div>
        )}
        <div className={gearStyles["screen-nav-settings-table"]}>{props.children}</div>
      </div>
      {props.foot !== undefined && <footer className={styles["foot"]}>{props.foot}</footer>}
    </>
  )
}
