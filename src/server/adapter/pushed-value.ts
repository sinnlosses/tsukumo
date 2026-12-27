// コールバックの購読を、手続きの Event Iterator が流せる async generator へ写す。

/**
 * 接続を購読に加える口。呼んだ瞬間に最初の1つを同期で `send` へ渡し、以後の値を配る。
 * 外すための関数を返す。
 */
export type Subscribe<Value> = (send: (value: Value) => void) => () => void

/**
 * - 取りこぼさず、捨てない: 読み手が次を取りに来るまでの値は全部溜める（oRPC の `EventPublisher` は既定で100件を超えると古いものから捨て、畳み込みが食い違う）
 * - 手続きの `signal` で購読を外す: 接続が切れると oRPC は `signal` を中断するだけで、次の値が届くまで generator の `finally` は走らない。
 *   値を待っている間も中断で起こす
 */
export async function* pushedValuesOf<Value extends object>(
  subscribe: Subscribe<Value>,
  signal?: AbortSignal,
): AsyncGenerator<Value> {
  const buffered: Value[] = []
  // 次の値（か中断）を待っている読み手を起こす関数。待っていない間は空。
  let wake: (() => void) | undefined = undefined
  const unsubscribe = subscribe((value) => {
    buffered.push(value)
    wake?.()
  })
  const onAbort = (): void => {
    wake?.()
  }
  signal?.addEventListener("abort", onAbort)
  try {
    for (;;) {
      if (signal?.aborted === true) {
        return
      }
      const next = buffered.shift()
      if (next !== undefined) {
        yield next
        continue
      }
      await new Promise<void>((resolve) => {
        wake = resolve
      })
      wake = undefined
    }
  } finally {
    signal?.removeEventListener("abort", onAbort)
    unsubscribe()
  }
}
