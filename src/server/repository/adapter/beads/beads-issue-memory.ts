// 課題の一覧の読みを、`.beads` の場所ごとに覚えて束ねる。
// サーバは1つで全セッションを持つので、同じ `.beads` を見るセッションの間の共有はこのプロセスの中の覚えだけで足りる。
// 覚えるのは Beads の課題の要約と本文だけで、会話は入らない。本文を含むのでログには出さない。

import type { BeadsIssuesReader, BeadsOutcome, BeadsStampKey } from "./beads-port.ts"

/** 外の世界に触る口。 */
export type BeadsIssueMemoryParts = {
  /** 覚えを使わずに課題を読む。 */
  readonly listIssues: (cwd: string) => Promise<BeadsOutcome>
  /** 壁時計（エポックミリ秒）。 */
  readonly now: () => number
}

/** 印が動かなくても読み直す間隔。印が書き込みを取りこぼしたときに結果が古いまま残る長さの上限になる。 */
const BEADS_REREAD_INTERVAL_MS = 60_000

/** 覚えた1回ぶんの読み。`readStartedAt` は読み始める直前の壁時計。 */
type RememberedRead = {
  readonly commit: string
  readonly readStartedAt: number
  readonly outcome: BeadsOutcome
}

/**
 * 覚えて束ねる読みを作る。覚えは場所ごとに1つで、同じ場所・同じ印の読みが走っていれば束ねる。
 * 読めなかった結果は覚えず、印が無ければ毎回読む。
 */
export function createBeadsIssueMemory(parts: BeadsIssueMemoryParts): BeadsIssuesReader {
  const remembered = new Map<string, RememberedRead>()
  const running = new Map<
    string,
    { readonly commit: string; readonly outcome: Promise<BeadsOutcome> }
  >()

  const isFresh = (read: RememberedRead, stamp: BeadsStampKey): boolean =>
    read.commit === stamp.commit && isWithinRereadInterval(parts.now() - read.readStartedAt)

  const readAndRemember = async (cwd: string, stamp: BeadsStampKey): Promise<BeadsOutcome> => {
    const readStartedAt = parts.now()
    const outcome = await parts.listIssues(cwd)
    if (outcome.kind === "issues") {
      remembered.set(stamp.workspace, { commit: stamp.commit, readStartedAt, outcome })
    }
    return outcome
  }

  return (cwd, stamp) => {
    if (stamp === undefined) {
      return parts.listIssues(cwd)
    }
    const known = remembered.get(stamp.workspace)
    if (known !== undefined && isFresh(known, stamp)) {
      return Promise.resolve(known.outcome)
    }
    const current = running.get(stamp.workspace)
    if (current?.commit === stamp.commit) {
      return current.outcome
    }
    const outcome = readAndRemember(cwd, stamp).finally(() => {
      if (running.get(stamp.workspace)?.outcome === outcome) {
        running.delete(stamp.workspace)
      }
    })
    running.set(stamp.workspace, { commit: stamp.commit, outcome })
    return outcome
  }
}

/** 時計が戻ったとき（負の経過）も間隔の外として読み直す。 */
function isWithinRereadInterval(elapsedMs: number): boolean {
  return elapsedMs >= 0 && elapsedMs < BEADS_REREAD_INTERVAL_MS
}
