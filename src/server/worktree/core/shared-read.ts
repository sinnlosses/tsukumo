// 同時に来た読みの要求を束ねる。

/**
 * `read` を重ねて走らせない口にする。
 * 走っているあいだに来た要求は、それが終わってから始まる次の1回を分け合う（要求より前に始まった読みの古い答えを返さない）。
 */
export function shareRead<T>(read: () => Promise<T>): () => Promise<T> {
  let running: Promise<T> | undefined
  let queued: Promise<T> | undefined

  const start = (): Promise<T> => {
    queued = undefined
    const current = read().finally(() => {
      running = undefined
    })
    running = current
    return current
  }

  return () => {
    if (queued !== undefined) {
      return queued
    }
    if (running === undefined) {
      return start()
    }
    queued = running.then(start, start)
    return queued
  }
}
