// Beads 方式のタスクの読み元。`bd` の課題を一覧の要約に読み替える。
// 着手・完了は主ブランチを動かさず、課題は主ブランチの中身にも依らないので、主ブランチの先端は見ない。
// 読み直すかどうかは課題の読み（`readBeadsIssues`）が印と読み直しの間隔で決め、ここは返った結果が前回と同じ参照なら `unchanged` にする。
// `.beads` が無いとき（印の読み手が `missing` を返す）は `bd list` を打たずに「Beads なし」にする。
// `.beads` があって `bd` が読めないとき（`bd` が無い含む）は「不明」にする。
// タイムアウトしたときはその回を諦める。

import type { TaskSourceRead } from "../../core/task-summary-decision.ts"
import type { BeadsIssuesReader, BeadsOutcome } from "../beads/beads-port.ts"
import { knownTaskSummaryOfBeadsIssues } from "../beads/beads-task.ts"
import type { BeadsStamp } from "../beads/beads.ts"

/**
 * タスク一覧の読み元。見張り（`watchTaskSummary`）が見回りのたびに `read` を呼ぶ。
 * 読み元は前回読んだものを自分で覚え、変わっていなければ読み直さずに `unchanged` を返してよい。
 */
type TaskSource = {
  readonly read: () => Promise<TaskSourceRead>
}

export type TaskBeadsSourcePorts = {
  readonly readBeadsIssues: BeadsIssuesReader
  /** `.beads` の有無と課題の変化の印。 */
  readonly readBeadsStamp: () => Promise<BeadsStamp>
}

export function createTaskBeadsSource(cwd: string, ports: TaskBeadsSourcePorts): TaskSource {
  // 読めなかった回は捨てる（捨てないと、失敗のあと同じ参照で戻った回が `unchanged` になり、読めなかった回の数え直しが起きない）。
  let lastOutcome: BeadsOutcome | undefined = undefined

  return {
    read: async () => {
      // 印は `bd list` の前に読む（読んでいるあいだの更新を次の見回りで拾うため）。
      const beadsStamp = await ports.readBeadsStamp()
      if (beadsStamp.kind === "missing") {
        lastOutcome = undefined
        return { kind: "read", result: { kind: "no-beads" } }
      }
      const beads = await ports.readBeadsIssues(cwd, beadsStamp.stamp)
      if (beads.kind !== "issues") {
        lastOutcome = undefined
        return beads.kind === "timed-out"
          ? { kind: "unchanged" }
          : { kind: "read", result: { kind: "unknown" } }
      }
      if (beads === lastOutcome) {
        return { kind: "unchanged" }
      }
      lastOutcome = beads
      return {
        kind: "read",
        result: knownTaskSummaryOfBeadsIssues(beads.issues),
      }
    },
  }
}
