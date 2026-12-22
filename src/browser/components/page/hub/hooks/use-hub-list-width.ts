// ハブのサイドバーの幅。覚えた幅（無ければ設定の幅 `defaultPx`）を可動域に収めて `--hub-list-width` に書き、つまみの操作を受ける。
// ドラッグのあいだは描き直さず、ハブの根へ直接 `--hub-list-width` を書く。窓の幅が変わったら、覚えた幅はそのままに可動域へ収め直す。

import { useState, type CSSProperties, type RefObject } from "react"

import { useEventListener } from "../../../../hooks/use-event-listener.ts"
import type { LayoutResizerValue } from "../../../ui/layout-resizer/layout-resizer.tsx"
import { HUB_LIST_WIDTH_STEP_PX, hubListWidthRange } from "../domain/hub-list-width.ts"
import { forgetHubListWidth, loadHubListWidth, saveHubListWidth } from "../stores/hub-memory.ts"

export type HubListWidth = {
  readonly value: LayoutResizerValue
  readonly style: CSSProperties
  readonly stepPx: number
  readonly toValue: (ratio: number, rect: DOMRect) => number
  readonly onChange: (px: number) => void
  readonly onCommit: (px: number) => void
  readonly onCancel: () => void
  /** 覚えた幅を忘れて既定の幅に戻す。 */
  readonly onReset: () => void
}

const LIST_WIDTH_VARIABLE = "--hub-list-width"

/** `hubRef` はハブの根（窓いっぱいの器）。つまみのドラッグが比率の基準にし、ドラッグ中はここへ幅を書く。 */
export function useHubListWidth(
  hubRef: RefObject<HTMLElement | null>,
  defaultPx: number,
): HubListWidth {
  const [savedPx, setSavedPx] = useState(loadHubListWidth)
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth)
  const value = hubListWidthRange(viewportWidth, defaultPx, savedPx)

  useEventListener(window, "resize", () => {
    setViewportWidth(window.innerWidth)
  })

  return {
    value,
    style: { [LIST_WIDTH_VARIABLE]: `${String(value.now)}px` },
    stepPx: HUB_LIST_WIDTH_STEP_PX,
    toValue: (ratio, rect) => hubListWidthRange(rect.width, defaultPx, ratio * rect.width).now,
    onChange: (px) => {
      hubRef.current?.style.setProperty(LIST_WIDTH_VARIABLE, `${String(px)}px`)
    },
    onCommit: (px) => {
      const settled = hubListWidthRange(viewportWidth, defaultPx, px).now
      setSavedPx(settled)
      saveHubListWidth(settled)
    },
    onCancel: () => {
      hubRef.current?.style.setProperty(LIST_WIDTH_VARIABLE, `${String(value.now)}px`)
    },
    onReset: () => {
      setSavedPx(undefined)
      forgetHubListWidth()
    },
  }
}
