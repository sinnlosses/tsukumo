// 歯車の設定の、セッションのサイドバーの既定の幅。覚え先は `~/.tsukumo/state.json`（手続き `setGearPreference`）。
// 動かしたあとは動かした値を操作子に出し、覚えた値が届く前に操作子が元の位置へ戻らないようにする。

import { useState } from "react"

import { BUILTIN_GEAR_PREFERENCES } from "../../../../../shared/session/gear-preference.ts"
import { useGearPreferences } from "../../../../stores/gear-preference-seed.ts"
import type { PreferenceSend } from "./use-preference-save.ts"

export type ScreenNavSettingsHubListWidth = {
  readonly value: number
  readonly onChange: (px: number) => void
}

type HubListWidthControl = {
  readonly hubListWidth: ScreenNavSettingsHubListWidth
  /** 既定（320px）のままなら 0、変えてあれば 1。 */
  readonly changedCount: number
  readonly onReset: () => void
}

export function useHubListWidthSetting(send: PreferenceSend): HubListWidthControl {
  const stored = useGearPreferences().hubListWidth
  const [committed, setCommitted] = useState<number>()
  const value = committed ?? stored

  function onChange(px: number): void {
    setCommitted(px)
    send((client) => client.session.setGearPreference({ field: "hubListWidth", value: px }))
  }

  return {
    hubListWidth: { value, onChange },
    changedCount: value === BUILTIN_GEAR_PREFERENCES.hubListWidth ? 0 : 1,
    onReset: () => {
      onChange(BUILTIN_GEAR_PREFERENCES.hubListWidth)
    },
  }
}
