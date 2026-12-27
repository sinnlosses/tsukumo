// 届いたフレームを、描画の手前か、ページが表に戻るまでまとめて渡すところ。

import type { ServerFrame } from "../../shared/frame.ts"
import type { SessionEvent, StampedEvent } from "../../shared/session/session-event.ts"

/** 隠れていてもすぐ渡すイベント。ターンの始まり・続き・終わりと答え待ちの変化で、タブの題の印と知らせはこの境目の前後で決まる。 */
const DELIVERED_WHILE_HIDDEN_EVENT_KINDS: ReadonlySet<SessionEvent["kind"]> = new Set([
  "request",
  "turn-started",
  "pending-changed",
  "turn-finished",
  "turn-resumed",
  "session-ended",
] satisfies SessionEvent["kind"][])

type FrameBatch = {
  readonly push: (frame: ServerFrame) => void
  /** 溜めたフレームを渡さずに捨て、予約した呼び出しと `visibilitychange` の購読を外す。 */
  readonly cancel: () => void
}

/**
 * 見えている間は、届いた `events` を次の描画の手前（`requestAnimationFrame`）まで溜め、到着順につないだ1つの `events` にして store へ畳む。
 * ページが隠れている間（`document.hidden`）は、届くたびに store の手元の姿へ畳み（`hold`）、イベントの列は持たない。
 * `set` は表に戻った `visibilitychange` で1回にまとめる（隠れたタブでも `requestAnimationFrame` が呼ばれるホストがあるので、描画の手前でも隠れていれば `set` しない）。
 * ただし {@link DELIVERED_WHILE_HIDDEN_EVENT_KINDS} を含むフレームは、隠れていても畳んだ分と合わせてすぐ `set` する。
 * `hello` は隠れていても溜めずにすぐ置き換え、それまでに畳んだ分は捨てる（`hello` の姿がそれより新しい）。
 */
export function batchByAnimationFrame(store: {
  readonly hold: (frame: ServerFrame) => void
  readonly commit: () => void
  readonly receive: (frame: ServerFrame) => void
}): FrameBatch {
  // 見えている間に描画の手前まで溜める分。隠れたら手元の姿へ畳んで空にする。
  const queued: StampedEvent[] = []
  const foldQueued = (): void => {
    if (queued.length > 0) {
      store.hold({ type: "events", events: queued.splice(0) })
    }
  }
  let scheduled: number | undefined = undefined
  const unschedule = (): void => {
    if (scheduled !== undefined) {
      cancelAnimationFrame(scheduled)
      scheduled = undefined
    }
  }
  const deliver = (): void => {
    unschedule()
    foldQueued()
    store.commit()
  }
  const flush = (): void => {
    if (document.hidden) {
      unschedule()
      return
    }
    deliver()
  }
  document.addEventListener("visibilitychange", flush)
  return {
    push: (frame) => {
      if (frame.type !== "events") {
        unschedule()
        queued.splice(0)
        store.receive(frame)
        return
      }
      if (!document.hidden) {
        queued.push(...frame.events)
        scheduled ??= requestAnimationFrame(flush)
        return
      }
      foldQueued()
      store.hold(frame)
      if (frame.events.some(({ event }) => DELIVERED_WHILE_HIDDEN_EVENT_KINDS.has(event.kind))) {
        deliver()
      }
    },
    cancel: () => {
      unschedule()
      queued.splice(0)
      document.removeEventListener("visibilitychange", flush)
    },
  }
}
