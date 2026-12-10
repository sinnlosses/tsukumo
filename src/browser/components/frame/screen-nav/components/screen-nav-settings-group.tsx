// 設定の面の中で行を束ねる群。見出し（名前と任意の注）は面を転がしても上端に残る。

import { useId, type ReactElement, type ReactNode } from "react"

import styles from "./screen-nav-settings.module.css"

export function ScreenNavSettingsGroup(props: {
  readonly label: string
  readonly note?: string
  readonly children: ReactNode
}): ReactElement {
  const id = useId()
  const labelId = `${id}-label`
  const noteId = `${id}-note`

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      aria-describedby={props.note === undefined ? undefined : noteId}
      className={styles["screen-nav-settings-group"]}
    >
      <div className={styles["screen-nav-settings-group-heading"]}>
        <h3 id={labelId} className={styles["screen-nav-settings-group-label"]}>
          {props.label}
        </h3>
        {props.note !== undefined && (
          <p id={noteId} className={styles["screen-nav-settings-group-note"]}>
            {props.note}
          </p>
        )}
      </div>
      {props.children}
    </div>
  )
}
