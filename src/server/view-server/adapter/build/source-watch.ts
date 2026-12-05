// ソースの置き場の下を再帰で見張り、短い間に続いた変更を1回の知らせにまとめる。
// 見張りもまとめのタイマーも、プロセスの終了を妨げない。

import { watch } from "node:fs"

/** 保存1回で届く知らせ（エディタの一時ファイル・書き戻し）を1つに数える間。 */
const SETTLE_MILLISECONDS = 300

export type SourceWatch = { readonly close: () => void }

export type SourceWatchHandlers = {
  readonly onChange: () => void
  /** 見張りが続けられなくなった1回だけ呼ばれる。見張りはもう閉じている。 */
  readonly onError: (error: unknown) => void
}

export function watchSource(root: string, handlers: SourceWatchHandlers): SourceWatch {
  let changed = false
  // `refresh` は発火済みのタイマーも掛け直し、`clearTimeout` のあとは掛け直さない。
  const settling = setTimeout(() => {
    if (changed) {
      changed = false
      handlers.onChange()
    }
  }, SETTLE_MILLISECONDS)
  settling.unref()
  const watcher = watch(root, { recursive: true, persistent: false }, () => {
    changed = true
    settling.refresh()
  })
  const close = (): void => {
    clearTimeout(settling)
    watcher.close()
  }
  // `FSWatcher` の `error` を受けないと、常駐のプロセスが落ちる。
  watcher.once("error", (error) => {
    close()
    handlers.onError(error)
  })
  return { close }
}
