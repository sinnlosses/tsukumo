import { renderHook } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { useCurrentWork } from "../../../../src/browser/features/current-work/use-current-work.ts"
import type { BackgroundTask } from "../../../../src/shared/session-driver/background-task.ts"
import type { StampedPendingAsk } from "../../../../src/shared/session-driver/pending-ask.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../src/shared/session/session-state.ts"
import { characterInfo } from "../../../fixture/character.ts"
import { dateKey } from "../../../fixture/date-key.ts"
import { requestRecord } from "../../../fixture/session-record.ts"
import { checkedTaskId } from "../../../fixture/task-id.ts"
import { putSession } from "../../session-store.ts"

const RUNNING = { kind: "running", startedAt: 0 } satisfies SessionState["turn"]
const FINISHED = {
  kind: "finished",
  startedAt: 0,
  finishedAt: 1,
  ending: { kind: "ended" },
} satisfies SessionState["turn"]

const PERMISSION: StampedPendingAsk = {
  kind: "permission",
  id: "ask-1",
  toolName: "Read",
  input: {},
  askedAt: 0,
}

const SHELL_TASK = {
  taskId: checkedTaskId("bash-1"),
  kind: "shell",
  description: "架空の待ち",
} satisfies BackgroundTask

const WRITING_DIARY = {
  kind: "writing",
  date: dateKey("2026-09-23"),
  startedAt: 0,
  stage: "read",
} satisfies SessionState["diaryWriting"]

function renderCurrentWork(state: Partial<SessionState>): ReturnType<typeof useCurrentWork> {
  putSession({ ...INITIAL_SESSION_STATE, ...state })
  return renderHook(() => useCurrentWork()).result.current
}

describe("useCurrentWork の語と印（状態の強さの順）", () => {
  type Expected = {
    readonly word: string
    readonly mark?: "○" | "●"
  }
  const cases: readonly (readonly [string, Partial<SessionState>, Expected])[] = [
    ["依頼が一度も無い", {}, { word: "依頼待ち", mark: "○" }],
    [
      "雑談中の依頼待ちは名前入りで印が埋まる",
      { chatMode: true, character: characterInfo({ name: "架空の精霊" }) },
      { word: "架空の精霊とおしゃべり中", mark: "●" },
    ],
    [
      "雑談中でも作業中は語を変えない",
      { chatMode: true, turn: RUNNING, records: [requestRecord()] },
      { word: "作業中" },
    ],
    [
      "ターンが終わってもバックグラウンドタスクが動いていればバックグラウンドで作業中",
      { turn: FINISHED, records: [requestRecord()], backgroundTasks: [SHELL_TASK] },
      { word: "バックグラウンドで作業中", mark: "●" },
    ],
    [
      "ターンが走っている間はバックグラウンドタスクがあっても作業中",
      { turn: RUNNING, records: [requestRecord()], backgroundTasks: [SHELL_TASK] },
      { word: "作業中" },
    ],
    ["日記書き中は振り返り中", { diaryWriting: WRITING_DIARY }, { word: "振り返り中", mark: "●" }],
    [
      "答え待ちは振り返り中より強い",
      { turn: RUNNING, pending: [PERMISSION], diaryWriting: WRITING_DIARY },
      { word: "答え待ち" },
    ],
    [
      "会話のターンが動いていれば作業中が振り返り中に勝つ",
      { turn: RUNNING, diaryWriting: WRITING_DIARY },
      { word: "作業中" },
    ],
    [
      "日記が written は振り返り中にならない",
      { diaryWriting: { kind: "written", date: dateKey("2026-09-23"), writtenAt: 0 } },
      { word: "依頼待ち" },
    ],
    [
      "セッションが終わると止まっている",
      { endedReason: "セッションが終了した" },
      { word: "止まっている" },
    ],
  ]

  it.each(cases)("%s", (_name, state, expected) => {
    const work = renderCurrentWork(state)

    expect(work.wordLabel).toBe(expected.word)
    if (expected.mark !== undefined) {
      expect(work.mark).toBe(expected.mark)
    }
  })
})

describe("useCurrentWork の chatIdle", () => {
  it("雑談中の依頼待ちだけが真になる", () => {
    expect(renderCurrentWork({ chatMode: true }).chatIdle).toBe(true)
    expect(renderCurrentWork({ chatMode: false }).chatIdle).toBe(false)
    expect(
      renderCurrentWork({ chatMode: true, turn: RUNNING, records: [requestRecord()] }).chatIdle,
    ).toBe(false)
  })
})
