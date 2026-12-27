// 走らせているフェーズを止める制御と、フェーズの結果の形。

import type { ChildProcess } from "node:child_process"

import type { FailedFiles, StageOutcome } from "./check-failure.ts"
import type { StageRunResult } from "./check-record.ts"
import type { Stage } from "./check-stage.ts"

export const NO_FAILED_FILES = { files: [], failedTestCount: 0 } as const satisfies FailedFiles

export type BufferedResult = StageOutcome &
  StageRunResult & {
    readonly output: string
    readonly lockTimedOut: boolean
    /** JSON レポートを読めたフェーズの、選ばれたテストの数。 */
    readonly selectedTestCount?: number
  }

export type StopControl = {
  readonly stop: () => void
  readonly isStopRequested: () => boolean
  /** 起こした子を渡す。止める依頼がすでにあれば、その場で止める。 */
  readonly attach: (child: Pick<ChildProcess, "exitCode" | "kill">) => void
}

export function createStopControl(): StopControl {
  let stopRequested = false
  let running: Pick<ChildProcess, "exitCode" | "kill"> | undefined
  return {
    stop: () => {
      stopRequested = true
      if (running !== undefined && running.exitCode === null) {
        running.kill("SIGTERM")
      }
    },
    isStopRequested: () => stopRequested,
    attach: (child) => {
      running = child
      if (stopRequested) {
        child.kill("SIGTERM")
      }
    },
  }
}

export function unrunResult(
  stage: Stage,
  cause: Pick<BufferedResult, "stopped" | "lockTimedOut" | "output">,
): BufferedResult {
  return {
    name: stage.name,
    status: 1,
    failedTests: [],
    passedTests: [],
    failed: NO_FAILED_FILES,
    selectedTestCount: undefined,
    ...cause,
  }
}

export function lockTimedOutResult(stage: Stage, message: string): BufferedResult {
  return unrunResult(stage, { stopped: false, lockTimedOut: true, output: `${message}\n` })
}
