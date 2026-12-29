// メインビューの中身の器。中身が入れ替わって行き場を失ったフォーカスを、メインビューの根へ移す。

import { useRef, type ReactElement, type ReactNode, type RefObject } from "react"

import { useBeforePaintSync } from "../../../../../hooks/use-before-paint-sync.ts"
import styles from "./main-view.module.css"

/**
 * 作り直しで外れる器の中にフォーカスがあったら、新しい器を付けた直後にメインビューの根へ移す。
 * 外れた要素のフォーカスは `body` に落ち、そのままだと入力欄がフォーカスを寄せてしまう。
 */
export function ContentFrame({
  kind,
  rootRef,
  carriedFocusRef,
  children,
}: {
  /** 出している中身の種類。 */
  readonly kind: string
  readonly rootRef: RefObject<HTMLElement | null>
  readonly carriedFocusRef: RefObject<boolean>
  readonly children: ReactNode
}): ReactElement {
  const frameRef = useRef<HTMLDivElement>(null)
  // ref コールバックにしないのは、付け直しのたびに記録と復元が走って、再描画でフォーカスを根へ奪うため。
  // 付け直しを止めるのは Compiler だけで、通さない単体テストでは止まらない。
  useBeforePaintSync(() => {
    const frame = frameRef.current
    if (carriedFocusRef.current) {
      carriedFocusRef.current = false
      rootRef.current?.focus({ preventScroll: true })
    }
    return () => {
      carriedFocusRef.current = frame !== null && frame.contains(document.activeElement)
    }
  }, [rootRef, carriedFocusRef])
  // 作り直さずに種類が替わったときも、器の中で消えた要素から行き場を失ったフォーカスだけを根へ移す。
  // フォーカスが器の外（入力欄など）にあるときは動かさない。
  const lastFocusedRef = useRef<{ readonly element?: Element }>({})
  const shownKindRef = useRef(kind)
  useBeforePaintSync(() => {
    if (shownKindRef.current === kind) {
      return
    }
    shownKindRef.current = kind
    const last = lastFocusedRef.current.element
    const lost = document.activeElement === null || document.activeElement === document.body
    if (last !== undefined && !last.isConnected && lost) {
      lastFocusedRef.current = {}
      rootRef.current?.focus({ preventScroll: true })
    }
  }, [kind, rootRef])
  return (
    <div
      ref={frameRef}
      className={styles["main-view-content"]}
      data-main-view-content={kind}
      onFocus={(event) => {
        lastFocusedRef.current = { element: event.target }
      }}
    >
      {children}
    </div>
  )
}
