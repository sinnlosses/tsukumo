// ピルの上段でフォーカスを持っていたタブか「ほか」が、幅の都合で画面から消えたとき、選んだタブへフォーカスを移すフック。

import { useRef } from "react"

import { useExternalSync } from "../../../../../../hooks/use-external-sync.ts"

/** `shownTabIds` は、いま描いているタブの要素の id。 */
export function useLostTabFocus(
  shownTabIds: readonly string[],
  selectedTabId?: string,
): { readonly onFocus: () => void; readonly onBlur: () => void } {
  const within = useRef(false)

  // 消えた要素の `blur` は React に届かないので、中にあった印が残ったまま `body` へ戻っていれば失われている。
  useExternalSync(() => {
    const target = shownTabIds.find((id) => id === selectedTabId)
    if (target !== undefined && within.current && document.activeElement === document.body) {
      document.getElementById(target)?.focus()
    }
  }, [shownTabIds, selectedTabId])

  return {
    onFocus: () => {
      within.current = true
    },
    onBlur: () => {
      within.current = false
    },
  }
}
