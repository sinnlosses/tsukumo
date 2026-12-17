import type { ReactElement } from "react"

import { TextField } from "../../../ui/text-field/text-field.tsx"
import styles from "./screen-nav-settings-dialog.module.css"

/** 設定を探す欄。語があるときの Esc は語を消すだけで、ダイアログを閉じない。 */
export function SettingsSearchField(props: {
  readonly value: string
  readonly onChange: (value: string) => void
}): ReactElement {
  const { value, onChange } = props
  return (
    <TextField
      element="input"
      id="settings-search"
      className={styles["search-input"]}
      value={value}
      label="設定を探す"
      placeholder="設定を探す"
      onChange={onChange}
      onInputKeyDown={(event) => {
        // preventDefault した押下には Astryx のダイアログの層が退き、閉じない。
        if (event.key === "Escape" && value.trim() !== "" && !event.nativeEvent.isComposing) {
          event.preventDefault()
          onChange("")
        }
      }}
    />
  )
}
