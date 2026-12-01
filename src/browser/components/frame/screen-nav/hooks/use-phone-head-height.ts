// 頭の外寸を測り、板の高さの上限が引く `--phone-head-height` をページの根に書く ref コールバック。
// 付けるのは頭の2段目（`<PhoneHead>`）だが、測るのは1段目ごと包む帯（親の要素）。
// 1段目は入力欄にフォーカスがあるあいだ畳まれるので、帯の高さを測らないと板の上限がずれる。

import type { RefCallback } from "react"

import { useHeightVariableRef } from "../../../../hooks/use-height-variable-ref.ts"

const HEIGHT_PROPERTY = "--phone-head-height"

export function usePhoneHeadHeight(): RefCallback<HTMLElement> {
  const observe = useHeightVariableRef(HEIGHT_PROPERTY, () => document.documentElement)
  return (element) => observe(element?.parentElement ?? element)
}
