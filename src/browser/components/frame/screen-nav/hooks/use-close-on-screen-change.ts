// 開いているあいだ、ブラウザの戻る・進むで画面（ページ）が替わったら閉じる。見ているターンなど画面のほかの hash だけの変化では閉じない。
// 描いた画面の移り変わりを effect で見る。`hashchange` のリスナで描画中の画面と比べると、ほかのリスナが起こした再描画が先にコミットされたときに替わりを見落とす。

import { useRef } from "react"

import { useExternalSync } from "../../../../hooks/use-external-sync.ts"
import { useScreen } from "../../../../stores/screen.tsx"

export function useCloseOnScreenChange(open: boolean, onClose: () => void): void {
  const screen = useScreen()
  const shownRef = useRef(screen)
  useExternalSync(() => {
    const changed = shownRef.current !== screen
    shownRef.current = screen
    if (changed && open) {
      onClose()
    }
  }, [screen, open, onClose])
}
