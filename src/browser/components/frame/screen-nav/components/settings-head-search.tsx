import { Search } from "lucide-react"
import { useState, type ReactElement } from "react"

import { useExternalSync } from "../../../../hooks/use-external-sync.ts"
import { Button } from "../../../ui/button/button.tsx"
import styles from "./screen-nav-settings-dialog.module.css"
import { SettingsSearchField } from "./settings-search-field.tsx"

/**
 * 背の低い窓で頭に寄せる探す欄。虫眼鏡を押すと欄に替わり、語が空のまま欄からフォーカスが外れたら虫眼鏡へ戻る。
 * 開閉はここだけが持ち、語は呼び出し側が持つ。
 */
export function SettingsHeadSearch(props: {
  readonly value: string
  readonly onChange: (value: string) => void
}): ReactElement {
  const { value, onChange } = props
  const [open, setOpen] = useState(false)

  useExternalSync(() => {
    if (open) {
      document.getElementById("settings-search")?.focus()
    }
  }, [open])

  if (!open) {
    return (
      <Button
        variant="ghost"
        size="subheading"
        pressed="none"
        disabled={false}
        disclosure={{ kind: "none" }}
        ariaLabel="設定を探す"
        className={styles["head-search"]}
        onClick={() => {
          setOpen(true)
        }}
      >
        <Search size={18} strokeWidth={1.8} />
      </Button>
    )
  }
  return (
    <div
      className={styles["head-field"]}
      onBlur={() => {
        if (value.trim() === "") {
          setOpen(false)
        }
      }}
    >
      <SettingsSearchField value={value} onChange={onChange} />
    </div>
  )
}
