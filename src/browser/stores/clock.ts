// 画面の1秒の時計。購読者がいるあいだだけ `setInterval` を1本立て、次の秒の境目から刻む。

import { useState } from "react"

import { useExternalSync } from "../hooks/use-external-sync.ts"
import { nowEpochMilliseconds } from "../utils/clock.ts"

const TICK_INTERVAL_MS = 1000

type ClockListener = (now: number) => void

const listeners = new Set<ClockListener>()

let alignTimer: ReturnType<typeof setTimeout> | undefined
let tickTimer: ReturnType<typeof setInterval> | undefined

/** `active` のあいだだけ1秒ごとに刻む、いまの時刻（エポックミリ秒）。止まっているあいだは最後に刻んだ値のまま。 */
export function useNowWhile(active: boolean): number {
  const [now, setNow] = useState(() => nowEpochMilliseconds())

  // 部品ごとに最後の刻みを持つため、共有のスナップショットの `useSyncExternalStore` には載らない。
  useExternalSync(() => {
    if (!active) {
      return undefined
    }
    return subscribeClock(setNow)
  }, [active])

  return now
}

/** 刻みを受け取る。戻り値で購読をやめ、最後の購読者がやめると時計も止まる。 */
function subscribeClock(listener: ClockListener): () => void {
  listeners.add(listener)
  if (listeners.size === 1) {
    document.addEventListener("visibilitychange", onVisibilityChange)
    start()
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      document.removeEventListener("visibilitychange", onVisibilityChange)
      stop()
    }
  }
}

// 隠れたタブの描き直しを避けるため、隠れているあいだは刻まず、表に戻った直後に1回刻み直す。
function onVisibilityChange(): void {
  if (document.hidden) {
    stop()
    return
  }
  stop()
  tick()
  start()
}

function start(): void {
  if (document.hidden) {
    return
  }
  // oxlint-disable-next-line tsukumo/render-clock-read -- React の外で、購読の effect とタイマーの手から呼ばれる
  const untilNextSecond = TICK_INTERVAL_MS - (nowEpochMilliseconds() % TICK_INTERVAL_MS)
  alignTimer = setTimeout(() => {
    alignTimer = undefined
    tickTimer = setInterval(tick, TICK_INTERVAL_MS)
    tick()
  }, untilNextSecond)
}

function stop(): void {
  clearTimeout(alignTimer)
  clearInterval(tickTimer)
  alignTimer = undefined
  tickTimer = undefined
}

function tick(): void {
  // oxlint-disable-next-line tsukumo/render-clock-read -- React の外で、購読の effect とタイマーの手から呼ばれる
  const now = nowEpochMilliseconds()
  for (const listener of listeners) {
    listener(now)
  }
}
