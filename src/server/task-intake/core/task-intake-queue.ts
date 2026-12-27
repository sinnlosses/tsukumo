// 受付キュー。登録が完了していない依頼を持ち、1件ずつ原稿の作成と登録へ進める。
//
// 依頼の文はここのメモリにだけ持つ。
// 外の呼び出しの失敗は理由の語に畳み、例外は読まない（依頼の文を含みうる）。

import { FRAME_ERROR_REASON } from "../../../shared/frame-error-reason.ts"
import type { ReactionLine } from "../../../shared/recommendation/reaction.ts"
import type { TaskDifficulty, TaskLoopable } from "../../../shared/repository/task-summary.ts"
import type { SessionSlot } from "../../../shared/session/session-slot.ts"
import {
  type TaskIntakeFailure,
  type TaskIntakeProgress,
  type TaskIntakeRequest,
  type TaskIntakeRequestId,
  type TaskIntakeRequestWorkplace,
  type TaskIntakeState,
  type TaskIntakeWorkplace,
  workingTaskIntakeCountOf,
} from "../../../shared/task-intake/task-intake.ts"
import type { DispatchResult } from "../../core/command-receiver.ts"

/** 受理した依頼1件のうち、原稿・登録・照合が読むもの。 */
export type IntakeJob = {
  readonly id: TaskIntakeRequestId
  readonly text: string
  readonly workplace: TaskIntakeRequestWorkplace
  /** 送信のときに選択していたセッション。 */
  readonly voiceSlot: SessionSlot
  /** 作業先が、選択していたセッションの作業先と同じか。 */
  readonly sameWorkplace: boolean
  readonly receivedAt: number
}

/** ドラフトの原稿。 */
export type IntakeDraft = {
  readonly title: string
  /** `## 目的・背景` の中身。 */
  readonly purpose: string
  readonly difficulty: TaskDifficulty
  readonly loopable: TaskLoopable
  /** 登録が完了したときの一言。 */
  readonly reaction: ReactionLine
}

export type IntakeDraftResult =
  | { readonly kind: "written"; readonly draft: IntakeDraft }
  | { readonly kind: "failed"; readonly reason: TaskIntakeFailure }

export type IntakeRegistrationResult =
  | { readonly kind: "registered" }
  | { readonly kind: "failed"; readonly reason: TaskIntakeFailure }

export type TaskIntakeQueuePorts = {
  readonly now: () => number
  readonly newId: () => TaskIntakeRequestId
  readonly writeDraft: (job: IntakeJob) => Promise<IntakeDraftResult>
  readonly register: (job: IntakeJob, draft: IntakeDraft) => Promise<IntakeRegistrationResult>
  /** この依頼の課題が登録済みか（照合）。 */
  readonly findRegistered: (job: IntakeJob) => Promise<boolean>
  /** 受理のときに呼び、返る関数を登録の完了で1回呼ぶ。 */
  readonly prepareReaction: (voiceSlot: SessionSlot) => (line: ReactionLine) => void
}

export type TaskIntakeSubmission = {
  readonly text: string
  readonly workplace: { readonly home: string; readonly workRepo?: string }
  readonly voiceSlot: SessionSlot
}

export type TaskIntakeQueue = {
  /** いまの全体を同期で1回渡し、以後は変化のたびに渡す。外すための関数を返す。 */
  readonly subscribe: (send: (state: TaskIntakeState) => void) => () => void
  readonly setWorkplaces: (workplaces: readonly TaskIntakeWorkplace[]) => void
  readonly submit: (submission: TaskIntakeSubmission) => DispatchResult
  readonly retry: (id: TaskIntakeRequestId) => DispatchResult
  readonly discard: (id: TaskIntakeRequestId) => DispatchResult
  /** 処理中の依頼の件数。 */
  readonly workingCount: () => number
}

type Entry = {
  readonly job: IntakeJob
  readonly react: (line: ReactionLine) => void
  readonly progress: TaskIntakeProgress
  readonly retrying: boolean
  readonly draft?: IntakeDraft
}

const WORKING = { kind: "working" } as const satisfies TaskIntakeProgress

export function createTaskIntakeQueue(ports: TaskIntakeQueuePorts): TaskIntakeQueue {
  const startedAt = ports.now()
  const entries = new Map<TaskIntakeRequestId, Entry>()
  const listeners = new Set<(state: TaskIntakeState) => void>()
  let workplaces: readonly TaskIntakeWorkplace[] = []
  let running = false

  const state = (): TaskIntakeState => ({
    startedAt,
    workplaces,
    requests: [...entries.values()].map(({ job, progress }): TaskIntakeRequest => ({
      id: job.id,
      text: job.text,
      workplace: job.workplace,
      progress,
    })),
  })
  const publish = (): void => {
    const current = state()
    for (const send of listeners) {
      send(current)
    }
  }

  const complete = (entry: Entry, draft?: IntakeDraft): void => {
    entries.delete(entry.job.id)
    if (draft !== undefined) {
      entry.react(draft.reaction)
    }
    publish()
  }
  const fail = (entry: Entry, reason: TaskIntakeFailure): void => {
    entries.set(entry.job.id, { ...entry, progress: { kind: "failed", reason }, retrying: false })
    publish()
  }

  const process = async (entry: Entry): Promise<void> => {
    const { job } = entry
    if (entry.retrying && (await ports.findRegistered(job).catch(() => false))) {
      complete(entry, entry.draft)
      return
    }
    const written = await ports
      .writeDraft(job)
      .catch((): IntakeDraftResult => ({ kind: "failed", reason: "not-written" }))
    if (written.kind === "failed") {
      fail(entry, written.reason)
      return
    }
    const { draft } = written
    const registration = await ports
      .register(job, draft)
      .catch((): IntakeRegistrationResult => ({ kind: "failed", reason: "refused" }))
    const registered =
      registration.kind === "registered" ||
      (registration.reason === "timed-out" && (await ports.findRegistered(job).catch(() => false)))
    if (registered) {
      complete(entry, draft)
      return
    }
    fail({ ...entry, draft }, registration.reason)
  }

  const nextWorking = (): Entry | undefined =>
    [...entries.values()].find((entry) => entry.progress.kind === "working")

  const drain = async (): Promise<void> => {
    if (running) {
      return
    }
    running = true
    for (let entry = nextWorking(); entry !== undefined; entry = nextWorking()) {
      await process(entry)
    }
    running = false
  }

  const failedEntry = (id: TaskIntakeRequestId): Entry | undefined => {
    const entry = entries.get(id)
    return entry?.progress.kind === "failed" ? entry : undefined
  }
  const notFailed = {
    kind: "invalid",
    reason: FRAME_ERROR_REASON.taskIntakeNotFailed,
  } as const satisfies DispatchResult

  return {
    subscribe: (send) => {
      listeners.add(send)
      send(state())
      return () => {
        listeners.delete(send)
      }
    },
    setWorkplaces: (next) => {
      workplaces = next
      publish()
    },
    submit: ({ text, workplace, voiceSlot }) => {
      const listed = workplaces.find(
        (candidate) =>
          candidate.home === workplace.home && candidate.workRepo === workplace.workRepo,
      )
      if (listed === undefined) {
        return { kind: "invalid", reason: FRAME_ERROR_REASON.taskIntakeWorkplaceUnlisted }
      }
      const job: IntakeJob = {
        id: ports.newId(),
        text,
        workplace: {
          home: listed.home,
          homeName: listed.homeName,
          ...(listed.workRepo === undefined ? {} : { workRepo: listed.workRepo }),
        },
        voiceSlot,
        sameWorkplace: listed.slots.includes(voiceSlot),
        receivedAt: ports.now(),
      }
      entries.set(job.id, {
        job,
        react: ports.prepareReaction(voiceSlot),
        progress: WORKING,
        retrying: false,
      })
      publish()
      void drain()
      return { kind: "ok" }
    },
    retry: (id) => {
      const entry = failedEntry(id)
      if (entry === undefined) {
        return notFailed
      }
      entries.set(id, { ...entry, progress: WORKING, retrying: true })
      publish()
      void drain()
      return { kind: "ok" }
    },
    discard: (id) => {
      if (failedEntry(id) === undefined) {
        return notFailed
      }
      entries.delete(id)
      publish()
      return { kind: "ok" }
    },
    workingCount: () => workingTaskIntakeCountOf(state().requests),
  }
}
