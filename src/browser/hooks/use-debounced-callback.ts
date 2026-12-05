// 値の変化のたびに起きる副作用（送信・書き込み）を、鍵ごとにためて最後の1回だけにする。
// 見た目の即時反映（state 更新・DOM への直接反映）はここを通さず呼び出し側がそのまま行い、重い副作用だけをここに渡す。
// 同じ鍵の呼び出しが連続するとタイマーを引き直し、`delayMs` 止まった1回だけが効く。
// 鍵が違えば互いのタイマーに干渉しない（複数の入力を続けて動かしても、それぞれの最後の値を落とさない）。
//
// アンマウント時と、ページを離れる前（`pagehide`・隠れた `visibilitychange`）に待機中の鍵が残っていれば、待たずにそのまま実行する。
// 再読み込みやタブを閉じる操作ではアンマウントが起きないので、離脱の合図でも流さないと、まだ送っていない最後の値を失う。

import { useEffectEvent, useRef } from "react"

import { useEventListener } from "./use-event-listener.ts"
import { useUnmountEffect } from "./use-mount-effect.ts"

type PendingCall<Value> = {
  readonly timer: ReturnType<typeof setTimeout>
  readonly value: Value
}

export function useDebouncedCallback<Key, Value>(
  callback: (key: Key, value: Value) => void,
  delayMs: number,
): (key: Key, value: Value) => void {
  const run = useEffectEvent(callback)
  const pending = useRef(new Map<Key, PendingCall<Value>>())

  const runPendingNow = (): void => {
    const calls = [...pending.current]
    pending.current.clear()
    for (const [key, call] of calls) {
      clearTimeout(call.timer)
      // oxlint-disable-next-line react/rules-of-hooks -- 後始末とリスナの中で呼ぶ（docs/coding-standards/react.md）
      run(key, call.value)
    }
  }

  useUnmountEffect(runPendingNow)
  useEventListener(window, "pagehide", runPendingNow)
  useEventListener(document, "visibilitychange", () => {
    if (document.hidden) {
      runPendingNow()
    }
  })

  return (key: Key, value: Value) => {
    const existing = pending.current.get(key)
    if (existing !== undefined) {
      clearTimeout(existing.timer)
    }
    pending.current.set(key, {
      timer: setTimeout(() => {
        pending.current.delete(key)
        // oxlint-disable-next-line react/rules-of-hooks -- タイマーの中で呼ぶ（docs/coding-standards/react.md）
        run(key, value)
      }, delayMs),
      value,
    })
  }
}
