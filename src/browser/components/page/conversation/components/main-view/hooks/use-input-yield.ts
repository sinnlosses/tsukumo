// 上へ送る操作が位置を動かし始めるまで、追従を待たせる。

import { useRef } from "react"

/** 上へ送る操作が位置を動かし始めるのを待っているか。`missed` は、待つあいだに中身が増えて追従を見送ったとき。 */
type Yielding = { readonly kind: "none" | "waiting" | "missed"; readonly frame: number }

const NOT_YIELDING = { kind: "none", frame: 0 } as const satisfies Yielding

/** キーを押してから位置が動き始めるまでは、Chromium で 40 ミリ秒ほど空く。それより長いフレームの数。 */
const YIELDED_FRAMES = 10

export type InputYield = {
  /** @param onMissed 待つあいだに追従を見送っていたら、待ち終えたときに呼ぶ */
  readonly start: (onMissed: () => void) => void
  readonly stop: () => void
  /** 待っているあいだなら追従を見送ったことを覚えて `true` を返す。 */
  readonly postpone: () => boolean
  readonly isWaiting: () => boolean
}

export function useInputYield(): InputYield {
  const yieldingRef = useRef<Yielding>(NOT_YIELDING)

  function stop(): void {
    cancelAnimationFrame(yieldingRef.current.frame)
    yieldingRef.current = NOT_YIELDING
  }

  function start(onMissed: () => void): void {
    stop()
    let framesLeft = YIELDED_FRAMES
    const onFrame = (): void => {
      framesLeft -= 1
      const { kind } = yieldingRef.current
      if (framesLeft > 0) {
        yieldingRef.current = { kind, frame: requestAnimationFrame(onFrame) }
        return
      }
      yieldingRef.current = NOT_YIELDING
      if (kind === "missed") {
        onMissed()
      }
    }
    yieldingRef.current = { kind: "waiting", frame: requestAnimationFrame(onFrame) }
  }

  function isWaiting(): boolean {
    return yieldingRef.current.kind !== "none"
  }

  function postpone(): boolean {
    if (!isWaiting()) {
      return false
    }
    yieldingRef.current = { ...yieldingRef.current, kind: "missed" }
    return true
  }

  return { start, stop, postpone, isWaiting }
}
