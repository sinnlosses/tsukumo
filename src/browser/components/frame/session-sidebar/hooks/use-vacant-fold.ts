// プロジェクトごとの「空き n」の開閉。覚えないので、再読み込みで閉じる。

import { useState } from "react"

export type VacantFold = {
  /** `key` は群の鍵（プロジェクトのパス）。 */
  readonly isOpen: (key: string) => boolean
  readonly setOpen: (key: string, open: boolean) => void
}

export function useVacantFold(): VacantFold {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set())
  return {
    isOpen: (key) => opened.has(key),
    setOpen: (key, open) => {
      setOpened((current) =>
        open ? new Set([...current, key]) : new Set([...current].filter((other) => other !== key)),
      )
    },
  }
}
