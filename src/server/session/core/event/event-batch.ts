// 届いたイベントをまとめて配るための束。
// 書きかけの本文がトークン単位で届くので、続けて届くものは1件ずつ配らず間隔ごとにまとめる。
// 待ちが無いときに届いた書きかけの本文以外の1件目は、間隔を待たずにその場で配る。
//
// 駆動1代ぶんの持ち物で、起こし直すと作り直す（前の代で登録したまま配っていないものを新しい画面へ配らない）。
//
// 会話の内容がイベントとして通るが、ログにもファイルにも書かない。配る先は渡された `EventBatchOptions.deliver` だけ。

import type { StampedEvent } from "../../../../shared/session/session-event.ts"

/** イベントをまとめて配る間隔。 */
export const EVENT_BATCH_INTERVAL_MS = 100

/** 時刻を打ったイベントを登録し、間隔ごとに1回だけまとめて渡す入れ物。 */
export type EventBatch = {
  /**
   * 1件登録する。待っている配りが無く、書きかけの本文でないものは、登録せずにその場で配る。
   * どちらも待っている配りが無いときだけそこから間隔を数え始める。
   */
  readonly add: (stamped: StampedEvent) => void
  /** 登録したものを配らずに捨て、待っている配りも取り消す。 */
  readonly discard: () => void
}

export type EventBatchOptions = {
  /** まとめる間隔（ミリ秒）。既定は {@link EVENT_BATCH_INTERVAL_MS}。 */
  readonly intervalMs: number
  /** まとまったイベントを配る先。1件も無いときは呼ばれない。 */
  readonly deliver: (events: readonly StampedEvent[]) => void
}

export function createEventBatch(options: EventBatchOptions): EventBatch {
  let buffered: readonly StampedEvent[] = []
  // 配りを待っているタイマー（`docs/coding-standards.md`「「無いかもしれない」値」の例外4）。
  let timer: ReturnType<typeof setTimeout> | undefined = undefined

  const cancel = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
  }

  const flush = (): void => {
    timer = undefined
    if (buffered.length === 0) {
      return
    }
    const events = joinPartialUtterances(buffered)
    buffered = []
    options.deliver(events)
  }

  return {
    add: (stamped) => {
      if (timer === undefined && stamped.event.kind !== "partial-utterance") {
        options.deliver([stamped])
      } else {
        buffered = [...buffered, stamped]
      }
      if (timer === undefined) {
        timer = setTimeout(flush, options.intervalMs)
      }
    },
    discard: () => {
      cancel()
      buffered = []
    },
  }
}

/**
 * 1バッチの中で連続する書きかけの本文（`partial-utterance`）を1件に連結する（畳み込みの結果は同じで、転送量だけが減る）。
 * 時刻は連なりの最後の1件のもの（届いた時点に合わせる）。
 */
function joinPartialUtterances(events: readonly StampedEvent[]): readonly StampedEvent[] {
  return events.reduce<readonly StampedEvent[]>((joined, stamped) => {
    const previous = joined[joined.length - 1]
    if (
      previous === undefined ||
      previous.event.kind !== "partial-utterance" ||
      stamped.event.kind !== "partial-utterance"
    ) {
      return [...joined, stamped]
    }

    return [
      ...joined.slice(0, -1),
      {
        at: stamped.at,
        event: { kind: "partial-utterance", text: previous.event.text + stamped.event.text },
      },
    ]
  }, [])
}
