// 作業ツリーの着手中のタスクの読みを、作業ツリーのパスごとに覚える。
// 覚えるのはタスク ID と Beads の印だけで、会話は入らない。

/** 印が同じでも読み直す間隔。印が書き込みを取りこぼしたときに表示が古いまま残る長さの上限になる。 */
const CLAIMS_REREAD_INTERVAL_MS = 5 * 60_000

/** `.beads` が無ければ `missing`。あれば課題の変化の印（取れないときは `stamp` が無い）。 */
export type ClaimStamp =
  | { readonly kind: "missing" }
  | {
      readonly kind: "present"
      readonly stamp?: { readonly workspace: string; readonly commit: string }
    }

export type ClaimedTaskMemoryParts = {
  /** 作業ツリー1つの印の読み手を作る。パスごとに1回だけ呼ぶ。 */
  readonly createStampReader: (path: string) => () => Promise<ClaimStamp>
  /** 壁時計（エポックミリ秒）。 */
  readonly now: () => number
}

/** `path` の着手中のタスクを返す。覚えが使えなければ `read` を呼ぶ。`read` の undefined（時間切れ）は覚えない。 */
export type ClaimedTaskMemory = (
  path: string,
  read: () => Promise<readonly string[] | undefined>,
) => Promise<readonly string[] | undefined>

type RememberedClaims = {
  readonly workspace: string
  readonly commit: string
  readonly readStartedAt: number
  readonly tasks: readonly string[]
}

export function createClaimedTaskMemory(parts: ClaimedTaskMemoryParts): ClaimedTaskMemory {
  const stampReaders = new Map<string, () => Promise<ClaimStamp>>()
  const remembered = new Map<string, RememberedClaims>()

  const readStampOf = (path: string): Promise<ClaimStamp> => {
    const reader = stampReaders.get(path) ?? parts.createStampReader(path)
    stampReaders.set(path, reader)
    return reader()
  }

  return async (path, read) => {
    // 印はタスクより先に読む。読みのあいだの書き込みは、次の回に印の違いとして現れる。
    const found = await readStampOf(path)
    const stamp = found.kind === "present" ? found.stamp : undefined
    if (stamp === undefined) {
      return read()
    }
    const known = remembered.get(path)
    if (
      known?.workspace === stamp.workspace &&
      known.commit === stamp.commit &&
      isWithinRereadInterval(parts.now() - known.readStartedAt)
    ) {
      return known.tasks
    }
    const readStartedAt = parts.now()
    const tasks = await read()
    if (tasks !== undefined) {
      remembered.set(path, { ...stamp, readStartedAt, tasks })
    }
    return tasks
  }
}

/** 時計が戻ったとき（負の経過）は間隔の外として読み直す。 */
function isWithinRereadInterval(elapsedMs: number): boolean {
  return elapsedMs >= 0 && elapsedMs <= CLAIMS_REREAD_INTERVAL_MS
}
