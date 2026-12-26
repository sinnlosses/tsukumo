import { describe, expect, it } from "vitest"

import type { ReportArchiveWriter } from "../../../../../src/server/report/core/archive/report-archive-port.ts"
import { createReportArchiver } from "../../../../../src/server/report/core/archive/report-archiver.ts"
import { createReportImageShelf } from "../../../../../src/server/report/core/image/report-image-shelf.ts"
import type { ReportMap } from "../../../../../src/shared/report/report-map.ts"
import type { Lane } from "../../../../../src/shared/session/lane.ts"
import {
  parseReportArchiveId,
  type ReportArchiveEntry,
  type ReportArchiveId,
} from "../../../../../src/shared/session/report-archive.ts"
import type { SessionEvent } from "../../../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../../../src/shared/session/session-fold.ts"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import {
  laneOf,
  laneReturnedEvent,
  laneStartedEvent,
  MAIN_PARALLEL_PLAN_EVENT,
} from "../../../../fixture/lane.ts"
import { reportEvent, type ReportEventInput } from "../../../../fixture/report-event.ts"
import {
  CHARACTER_EVENT,
  requestEvent,
  sessionInfoEvent,
} from "../../../../fixture/session-event.ts"
import { FICTIONAL_PROJECT } from "../../../../fixture/session-manager.ts"
import { fakeTaskItem } from "../../../../fixture/session-state.ts"
import { checkedTaskId } from "../../../../fixture/task-id.ts"
import { checkedToolUseId } from "../../../../fixture/tool-use-id.ts"

const TURN_FINISHED: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }
const OPENING = [CHARACTER_EVENT, sessionInfoEvent()] as const
const IMAGE_PATH = "/架空/after.png"
const RELEASED_PATH = "/架空/released.png"

/** 置き換えと書き直しまで本物と同じ結果になる、メモリの保存先。 */
function createMemoryArchive() {
  const entries = new Map<ReportArchiveId, ReportArchiveEntry>()
  const files = new Map<ReportArchiveId, readonly string[]>()
  const writer: ReportArchiveWriter = {
    issueId: (at, toolUseId) =>
      parseReportArchiveId(`2026-01-02-${String(at).padStart(6, "0")}-${toolUseId}`),
    put: (entry, images, replaced) => {
      if (replaced !== undefined) {
        entries.delete(replaced)
      }
      entries.set(entry.id, entry)
      files.set(
        entry.id,
        images.map(({ file }) => file),
      )
      return Promise.resolve()
    },
    rewrite: (entry) => {
      entries.set(entry.id, entry)
      return Promise.resolve()
    },
  }
  return { writer, entries, files }
}

function startArchiver() {
  const memory = createMemoryArchive()
  const shelf = createReportImageShelf()
  const archiver = createReportArchiver({
    archive: memory.writer,
    findImage: shelf.find,
    project: FICTIONAL_PROJECT,
  })
  let state = INITIAL_SESSION_STATE
  let at = 0
  return {
    shelf,
    entries: () => [...memory.entries.values()],
    files: () => [...memory.files.values()],
    /** イベントを1秒おきに畳んで係へ渡す。 */
    emit: (...events: readonly SessionEvent[]) => {
      for (const event of events) {
        at += 1_000
        state = applySessionEvent(state, event, at)
        archiver.observe(state, event, at)
      }
    },
  }
}

const taskReport = (taskId: string, input: ReportEventInput = {}): SessionEvent =>
  reportEvent({
    toolUseId: `report-${taskId}`,
    task: { kind: "task", id: taskId, name: "架空の作業", outcome: "finished", genre: "work" },
    ...input,
  })

const runningRuns = (...runs: readonly string[]): SessionEvent => ({
  kind: "background-tasks-changed",
  tasks: runs.map((run) => ({
    taskId: checkedTaskId(run),
    kind: "workflow",
    description: "架空のワークフロー",
  })),
})

const taskIdsOf = (entries: readonly ReportArchiveEntry[]) =>
  Object.fromEntries(entries.map((entry) => [entry.task.id, entry.taskIds]))

const laneAtShip = (lane: Lane): readonly SessionEvent[] =>
  ["plan", "impl-1", "accept"].map((step) => laneReturnedEvent(lane, step, "架空のまとめ。"))

describe("createReportArchiver（いつ書くか）", () => {
  it("タスクの作業のターンが終わると、描画に使う値と締めのセリフを1件書く", () => {
    const { emit, entries } = startArchiver()

    emit(
      ...OPENING,
      requestEvent(),
      {
        kind: "tool-started",
        toolUseId: checkedToolUseId("bash-1"),
        name: "Bash",
        input: { command: "架空の検査" },
        parentToolUseId: undefined,
      },
      {
        kind: "tool-finished",
        toolUseId: checkedToolUseId("bash-1"),
        content: "架空の結果",
        isError: false,
      },
      taskReport("T-1", {
        conclusion: "架空の結論",
        favor: "架空のお願い",
        checks: [
          {
            status: "ok",
            label: "架空の検査",
            figure: "",
            command: "架空の検査",
            detail: "",
            howToVerify: "",
          },
        ],
        closing: { kind: "speech", text: "架空の締めのセリフ", expression: "proud" },
      }),
      TURN_FINISHED,
    )

    expect(entries()).toMatchObject([
      {
        at: 7_000,
        sessionId: "s-1",
        project: FICTIONAL_PROJECT,
        task: { id: "T-1", outcome: "finished" },
        taskIds: ["T-1"],
        conclusion: "架空の結論",
        content: { favor: "架空のお願い", checks: [{ command: "架空の検査" }] },
        timing: { checkRuns: [{ runs: 1, duration: { kind: "known", milliseconds: 1_000 } }] },
        closing: {
          kind: "speech",
          pack: "fictional",
          text: "架空の締めのセリフ",
          expression: "proud",
        },
      },
    ])
  })

  it("ターンの最後の report に task が無ければ、途中の task のある report も書かない", () => {
    const { emit, entries } = startArchiver()

    emit(...OPENING, requestEvent(), taskReport("T-1"), reportEvent(), TURN_FINISHED)

    expect(entries()).toEqual([])
  })

  it("雑談のターンと、セッションの ID がまだ無いターンは書かない", () => {
    const chatting = startArchiver()
    chatting.emit(
      ...OPENING,
      { kind: "chat-mode-changed", chat: true },
      requestEvent(),
      taskReport("T-1"),
      TURN_FINISHED,
    )
    const starting = startArchiver()
    starting.emit(CHARACTER_EVENT, requestEvent(), taskReport("T-1"), TURN_FINISHED)

    expect(chatting.entries()).toEqual([])
    expect(starting.entries()).toEqual([])
  })

  it("report の無い続きのターンが終わっても、同じ1件をもう一度書かない", () => {
    const { emit, entries } = startArchiver()

    emit(...OPENING, requestEvent(), taskReport("T-1"), TURN_FINISHED)
    const [first] = entries()
    emit({ kind: "turn-started" }, TURN_FINISHED)

    expect(entries()).toEqual([first])
  })

  it("パックが決まっていなければ、締めのセリフを持たずに書く", () => {
    const { emit, entries } = startArchiver()

    emit(
      sessionInfoEvent(),
      requestEvent(),
      taskReport("T-1", {
        closing: { kind: "speech", text: "架空の締めのセリフ", expression: "default" },
      }),
      TURN_FINISHED,
    )

    expect(entries()).toMatchObject([{ closing: { kind: "none" } }])
  })
})

describe("createReportArchiver（置き換え）", () => {
  it("同じやり取りの同じタスクの続きの報告は、前の1件を置き換える", () => {
    const { emit, entries } = startArchiver()

    emit(...OPENING, requestEvent(), taskReport("T-1", { conclusion: "途中" }), TURN_FINISHED)
    emit(
      { kind: "turn-started" },
      taskReport("T-1", { toolUseId: "report-again", conclusion: "続き" }),
      TURN_FINISHED,
    )

    expect(entries().map((entry) => entry.conclusion)).toEqual(["続き"])
  })

  it("違うタスクの報告と、次の依頼の同じタスクの報告は、どちらも残る", () => {
    const { emit, entries } = startArchiver()

    emit(...OPENING, requestEvent(), taskReport("T-1"), TURN_FINISHED)
    emit({ kind: "turn-started" }, taskReport("T-2"), TURN_FINISHED)
    emit(requestEvent(), taskReport("T-1", { toolUseId: "report-next" }), TURN_FINISHED)

    expect(entries().map((entry) => entry.task.id)).toEqual(["T-1", "T-2", "T-1"])
  })
})

describe("createReportArchiver（画像）", () => {
  it("格納先に残っている画像を番号の名前で写し、押し出された画像は出せない画像に回す", () => {
    const { emit, entries, files, shelf } = startArchiver()
    shelf.shelve("report-T-1", [IMAGE_PATH], () => ({
      kind: "read",
      image: { mediaType: "image/png", content: new Uint8Array([1, 2, 3]) },
    }))

    emit(
      ...OPENING,
      requestEvent(),
      taskReport("T-1", {
        imageSizes: [
          { path: RELEASED_PATH, width: 10, height: 20 },
          { path: IMAGE_PATH, width: 30, height: 40 },
        ],
        unshelvedImages: [{ path: "/架空/missing.png", cause: "missing" }],
      }),
      TURN_FINISHED,
    )

    expect(entries()).toMatchObject([
      {
        images: [{ path: IMAGE_PATH, file: "1.png", width: 30, height: 40 }],
        content: {
          unshelvedImages: [
            { path: "/架空/missing.png", cause: "missing" },
            { path: RELEASED_PATH, cause: "released" },
          ],
        },
      },
    ])
    expect(files()).toEqual([["1.png"]])
  })
})

describe("createReportArchiver（ターンの終わりより後に届く値）", () => {
  const CHANGE_SUMMARY = {
    kind: "report-change-summary",
    toolUseId: "report-T-1",
    changed: [{ path: "src/架空.ts", change: "added" }],
    files: 1,
    added: 2,
    removed: 0,
    mixed: false,
  } as const satisfies SessionEvent

  it("変更の量・検証・地図だけを差し替え、締めのセリフ・画像・時刻は残す", () => {
    const { emit, entries, shelf } = startArchiver()
    shelf.shelve("report-T-1", [IMAGE_PATH], () => ({
      kind: "read",
      image: { mediaType: "image/webp", content: new Uint8Array([1]) },
    }))
    emit(
      ...OPENING,
      requestEvent(),
      taskReport("T-1", {
        imageSizes: [{ path: IMAGE_PATH, width: 30, height: 40 }],
        closing: { kind: "speech", text: "架空の締めのセリフ", expression: "default" },
      }),
      TURN_FINISHED,
    )
    const [before] = entries()
    shelf.release(["report-T-1"])

    const map: ReportMap = {
      view: {
        level: 1,
        boxes: [],
        edges: [],
        intendedEdges: [],
        closedCount: 0,
        findings: [],
      },
      files: [],
      middles: [],
      drift: [],
    }
    emit(
      CHANGE_SUMMARY,
      {
        kind: "report-verification",
        toolUseId: "report-T-1",
        stages: [{ name: "test", result: "passed", count: { kind: "counted", tests: 3 } }],
      },
      { kind: "report-map", toolUseId: "report-T-1", map },
    )

    expect(entries()).toEqual([
      {
        ...before,
        content: {
          ...before?.content,
          changeSummary: expect.objectContaining({ kind: "counted", files: 1 }),
          verification: expect.objectContaining({ kind: "checked" }),
          map,
        },
      },
    ])
  })

  it("置き換えられた前の1件に届いた値と、/clear のあとに届いた値では書き直さない", () => {
    const { emit, entries } = startArchiver()
    emit(...OPENING, requestEvent(), taskReport("T-1"), TURN_FINISHED)
    emit({ kind: "turn-started" }, taskReport("T-1", { toolUseId: "report-again" }), TURN_FINISHED)
    const replaced = entries()

    emit(CHANGE_SUMMARY)
    emit({ kind: "conversation-cleared" }, { ...CHANGE_SUMMARY, toolUseId: "report-again" })

    expect(entries()).toEqual(replaced)
  })
})

describe("createReportArchiver（覆うタスク）", () => {
  const LANE_A = laneOf("T-a", "wf-a")
  const LANE_B = laneOf("T-b", "wf-b")

  it("決着したレーンのタスクだけを載せ、動いているレーンとマージ待ちのレーンは載せない", () => {
    const LANE_C = laneOf("T-c", "wf-c")
    const { emit, entries } = startArchiver()

    emit(
      ...OPENING,
      requestEvent(),
      MAIN_PARALLEL_PLAN_EVENT,
      runningRuns("wf-c"),
      laneStartedEvent(LANE_A),
      laneStartedEvent(LANE_B),
      laneStartedEvent(LANE_C),
      ...laneAtShip(LANE_A),
      ...laneAtShip(LANE_B),
      { ...MAIN_PARALLEL_PLAN_EVENT, finishedInGroup: ["架空の実装A"] },
      taskReport("T-1"),
      TURN_FINISHED,
    )

    expect(taskIdsOf(entries())).toEqual({ "T-1": ["T-1", "T-a"] })
  })

  it("止めたレーンは最初に覆った報告にだけ載り、再開した実行は再開したほうの報告にも載る", () => {
    const { emit, entries } = startArchiver()

    emit(
      ...OPENING,
      requestEvent(),
      laneStartedEvent(LANE_A),
      laneStartedEvent(LANE_B),
      taskReport("T-1"),
      TURN_FINISHED,
    )
    emit(
      { kind: "turn-started" },
      laneStartedEvent(laneOf("T-a", "wf-a2")),
      taskReport("T-2"),
      TURN_FINISHED,
    )

    expect(taskIdsOf(entries())).toEqual({ "T-1": ["T-1", "T-a", "T-b"], "T-2": ["T-2", "T-a"] })
  })

  it("置き換えた1件は、前の1件が載せたレーンを引き継ぐ", () => {
    const { emit, entries } = startArchiver()

    emit(...OPENING, requestEvent(), laneStartedEvent(LANE_A), taskReport("T-1"), TURN_FINISHED)
    emit(
      { kind: "turn-started" },
      runningRuns("wf-a2"),
      laneStartedEvent(laneOf("T-a", "wf-a2")),
      taskReport("T-1", { toolUseId: "report-again" }),
      TURN_FINISHED,
    )

    expect(taskIdsOf(entries())).toEqual({ "T-1": ["T-1", "T-a"] })
  })

  it("報告のタスク自身のレーンは二重に載せない", () => {
    const { emit, entries } = startArchiver()

    emit(...OPENING, requestEvent(), laneStartedEvent(LANE_A), taskReport("T-a"), TURN_FINISHED)

    expect(taskIdsOf(entries())).toEqual({ "T-a": ["T-a"] })
  })

  it("前の依頼から持ち越したレーンは、タスク一覧でタスクが済んだときに載る", () => {
    const { emit, entries } = startArchiver()

    emit(
      ...OPENING,
      requestEvent(),
      laneStartedEvent(LANE_A),
      ...laneAtShip(LANE_A),
      requestEvent("次の架空の依頼"),
      taskReport("T-1"),
      TURN_FINISHED,
    )
    expect(taskIdsOf(entries())).toEqual({ "T-1": ["T-1"] })

    emit(
      {
        kind: "tasks-changed",
        tasks: {
          kind: "known",
          upserted: [fakeTaskItem("T-a", { status: "done" })],
          removed: [],
          order: ["T-a"],
          omittedClosedCount: 0,
        },
      },
      { kind: "turn-started" },
      taskReport("T-1", { toolUseId: "report-again" }),
      TURN_FINISHED,
    )
    expect(taskIdsOf(entries())).toEqual({ "T-1": ["T-1", "T-a"] })
  })
})
