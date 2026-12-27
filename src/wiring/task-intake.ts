// 受付の配線。受付キューはサーバに1つで、全部のページが同じものを購読する。
// 作業先の候補は、セッションの追加と閉鎖のたびに引き直す。

import { existsSync } from "node:fs"
import { dirname, join } from "node:path"

import { queryStructured } from "../server/adapter/sdk-structured-query.ts"
import type { Config } from "../server/core/config.ts"
import type { ThrowawayQueryRecorder } from "../server/core/query/throwaway-query.ts"
import {
  findBeadsIntakeIssue,
  readBeadsWorkspace,
} from "../server/repository/adapter/beads/beads.ts"
import { FAKE_BEADS_ISSUES_PATH } from "../server/repository/adapter/beads/fake-beads.ts"
import type { SessionManager } from "../server/session/core/session-manager-port.ts"
import type { SessionRegistry } from "../server/session/core/session-registry.ts"
import { registerTaskDraft } from "../server/task-intake/adapter/tw-draft-registration.ts"
import {
  FAKE_INTAKE_DRAFT,
  type IntakeVoice,
  writeIntakeDraft,
} from "../server/task-intake/core/task-intake-draft.ts"
import {
  createTaskIntakeQueue,
  type TaskIntakeQueue,
} from "../server/task-intake/core/task-intake-queue.ts"
import { createIntakeReaction } from "../server/task-intake/core/task-intake-reaction.ts"
import { registrationTwOf } from "../server/task-intake/core/task-intake-registration.ts"
import { createWorkplaceRefresh } from "../server/task-intake/core/task-intake-workplace.ts"
import { twConfigPort } from "../server/workflow-setting/adapter/tw-config.ts"
import { expressionChoices } from "../shared/character-pack/expression-choice.ts"
import {
  isTaskIntakeRequestId,
  type TaskIntakeRequestId,
} from "../shared/task-intake/task-intake.ts"
import type { SessionWorkplace } from "./session-workplace.ts"

export function wireTaskIntake(options: {
  readonly config: Pick<Config, "driver" | "twCommand" | "inheritedEnv">
  readonly now: () => number
  readonly record: ThrowawayQueryRecorder
  readonly sessions: Pick<
    SessionRegistry<{
      readonly manager: Pick<SessionManager, "commandSession">
      readonly workplace: SessionWorkplace
      readonly readIntakeVoice: () => IntakeVoice
    }>,
    "entries" | "watch" | "find"
  >
  readonly workflowTw: string
}): TaskIntakeQueue {
  const { config, now, record, sessions, workflowTw } = options
  const fakeSession = config.driver.kind === "fake"
  const tw = registrationTwOf({
    fakeSession,
    workflowTw,
    ...(config.twCommand === undefined ? {} : { twCommand: config.twCommand }),
  })

  const queue = createTaskIntakeQueue({
    now,
    newId: newRequestId,
    writeDraft: (job) => {
      // 疑似セッションは `query()` を起こさない。
      if (fakeSession) {
        return Promise.resolve({ kind: "written", draft: FAKE_INTAKE_DRAFT })
      }
      const voice = sessions.find(job.voiceSlot)?.readIntakeVoice() ?? {
        persona: "",
        expressions: expressionChoices(),
      }
      const child = { cwd: job.workplace.home, env: config.inheritedEnv, record, now }
      return writeIntakeDraft(
        { now, query: (request, signal) => queryStructured(request, child, signal) },
        {
          ...voice,
          request: job.text,
          workplaceName: job.workplace.workRepo ?? job.workplace.homeName,
          sameWorkplace: job.sameWorkplace,
        },
      )
    },
    register: (job, draft) =>
      tw === undefined
        ? Promise.resolve({ kind: "failed", reason: "workflow-missing" })
        : registerTaskDraft(tw, job, draft),
    // 疑似セッションは `bd` を起こさない。
    findRegistered: (job) =>
      fakeSession
        ? Promise.resolve(false)
        : findBeadsIntakeIssue(job.workplace.home, {
            request: job.text,
            receivedAtEpochMilliseconds: job.receivedAt,
            ...(job.workplace.workRepo === undefined ? {} : { workRepo: job.workplace.workRepo }),
          }),
    prepareReaction: createIntakeReaction((slot) => sessions.find(slot)?.manager.commandSession),
  })

  const refresh = createWorkplaceRefresh({
    sessions: () =>
      sessions.entries().map(({ slot, entry }) => ({ slot, cwd: entry.workplace.cwd })),
    homeOf: async (cwd) => {
      if (fakeSession && existsSync(join(cwd, FAKE_BEADS_ISSUES_PATH))) {
        return cwd
      }
      const workspace = await readBeadsWorkspace(cwd)
      return workspace.kind === "found" ? dirname(workspace.dir) : undefined
    },
    readConfig: async (home) => {
      const outcome = await twConfigPort(workflowTw, home).config()
      return outcome.kind === "ran" && outcome.exitCode === 0 ? outcome.stdout : undefined
    },
    apply: queue.setWorkplaces,
  })
  sessions.watch((change) => {
    if (change.kind === "added" || change.kind === "removed") {
      void refresh()
    }
  })
  void refresh()

  return queue
}

function newRequestId(): TaskIntakeRequestId {
  const id = crypto.randomUUID()
  if (!isTaskIntakeRequestId(id)) {
    throw new Error("受付の依頼の番号を作れない")
  }
  return id
}
