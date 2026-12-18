// 部屋の間で分ける課題の読み（`createBeadsIssueShare`）を、テストごとのディレクトリと手で進める壁時計で作る。
// 部屋ごとに1つ作り、同じディレクトリを渡すと同じ記録と錠を見る。

import { mkdtempSync } from "node:fs"
import { join } from "node:path"

import { beforeEach } from "vitest"

import { createQueryLock } from "../../src/server/adapter/lib/query-lock.ts"
import { tsukumoHomeDir } from "../../src/server/adapter/tsukumo-home.ts"
import { createBeadsIssueShare } from "../../src/server/repository/adapter/beads/beads-issue-share.ts"
import type {
  BeadsIssuesReader,
  BeadsOutcome,
} from "../../src/server/repository/adapter/beads/beads-port.ts"

/**
 * 各テストの前に、記録と錠を置くディレクトリを単体テストの実行ごとのホーム（`tsukumoHomeDir`）の下に作る。
 * テストのあとも消さない。記録はテストが終わったあとに裏で書かれることがあり、消したディレクトリを作り直させないため（ホームごと実行の終わりに消える）。
 */
export function useShareDir(): () => string {
  let dir: string | undefined
  beforeEach(() => {
    dir = mkdtempSync(join(tsukumoHomeDir(), "beads-issue-share-"))
  })
  return () => {
    if (dir === undefined) {
      throw new Error("記録のディレクトリはテストの中でだけ使える")
    }
    return dir
  }
}

/** 手で進める壁時計。錠の古さはファイルの更新時刻と比べるので、いまの時刻から始める。 */
export type ShareClock = {
  readonly now: () => number
  readonly advance: (ms: number) => void
}

export function createShareClock(): ShareClock {
  let now = Temporal.Now.instant().epochMilliseconds
  return {
    now: () => now,
    advance: (ms) => {
      now += ms
    },
  }
}

/** 待つあいだは時計を進め、裏の記録の書き込み（`setImmediate`）が片付くまで待つ。 */
export function testBeadsIssueShare(options: {
  readonly dir: () => string
  readonly listIssues: (cwd: string) => Promise<BeadsOutcome>
  readonly clock: ShareClock
}): BeadsIssuesReader {
  return createBeadsIssueShare({
    listIssues: options.listIssues,
    dir: options.dir,
    lock: createQueryLock((path) => path),
    now: options.clock.now,
    pause: async (ms) => {
      options.clock.advance(ms)
      await settle()
    },
  })
}

/** 裏の記録の書き込み（`setImmediate`）が片付くまで待つ。 */
export function settle(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve))
}
