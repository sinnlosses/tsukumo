// 設定のダイアログのナビの器。広い幅は左の列（side）、狭い幅は頭の下の札（chip）、背の低い窓は探す欄を頭へ寄せた札（chip-low）。

import { useMediaQuery } from "../../../../hooks/use-media-query.ts"
import { PHONE_QUERY, PHONE_SHORT_QUERY } from "../../../../hooks/use-phone-width.ts"

export type SettingsNavLayout = "side" | "chip" | "chip-low"

export function useSettingsNavLayout(): SettingsNavLayout {
  const phone = useMediaQuery(PHONE_QUERY)
  const short = useMediaQuery(PHONE_SHORT_QUERY)
  if (!phone) {
    return "side"
  }
  return short ? "chip-low" : "chip"
}
