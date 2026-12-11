// 読めなかった絵の URL をマウントの間だけ覚え、候補の並びの次の絵へ落とす。
// 無い・0バイト・画像でない中身は、どれも `<img>` の `error` でしか分からない。

import { useState } from "react"

export type ReadableImage = {
  /** いま `<img>` に渡す URL。候補がどれも読めなければ undefined（`<img>` を出さない）。 */
  readonly src?: string
  /** `<img>` の `onError` に渡す。いまの `src` を読めなかった URL として覚える。 */
  readonly onError: () => void
}

/** `candidates` は出したい順の URL。 */
export function useReadableImage(candidates: readonly string[]): ReadableImage {
  const [unreadable, setUnreadable] = useState<ReadonlySet<string>>(() => new Set())
  const src = candidates.find((url) => !unreadable.has(url))
  return {
    src,
    onError: () => {
      if (src === undefined) {
        return
      }
      setUnreadable((previous) => new Set([...previous, src]))
    },
  }
}
