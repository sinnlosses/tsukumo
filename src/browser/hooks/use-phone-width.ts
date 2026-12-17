// ビューポートが狭い画面の幅（760px 以下）か。

import { useMediaQuery } from "./use-media-query.ts"

export const PHONE_QUERY = "(max-width: 760px)"

/** 狭い幅のうち、背が低い窓（境目は narrow-screen.md の「背が低いときの配分」）。 */
export const PHONE_SHORT_QUERY = "(max-width: 760px) and (height < 386px)"

export function usePhoneWidth(): boolean {
  return useMediaQuery(PHONE_QUERY)
}

export function isPhoneWidth(): boolean {
  return window.matchMedia(PHONE_QUERY).matches
}
