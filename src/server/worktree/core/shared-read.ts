// 同時に来た読みの要求を束ねる。

/**
 * 走っているあいだに来た要求に、走っているその1回の答えを返す。走り終わったあとの要求は、もう一度走らせる。
 * 利用者に何度も見せてはいけない操作に使う。
 */
export function joinRunning<T>(run: () => Promise<T>): () => Promise<T> {
  let running: Promise<T> | undefined
  return () => {
    running ??= run().finally(() => {
      running = undefined
    })
    return running
  }
}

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
