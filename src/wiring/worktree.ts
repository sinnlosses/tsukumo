// 作業ツリーの配線。サーバに1つの、開いたことのあるリポジトリの覚え・進行中の操作・一覧の読みを持つ。

import { userHomeDir } from "../server/adapter/tsukumo-home.ts"
import { isHeadAheadOf } from "../server/repository/adapter/change-count.ts"
import {
  removeAndClose,
  type WorkplaceOccupation,
} from "../server/session/core/session-registry-command.ts"
import type { SessionRegistry } from "../server/session/core/session-registry.ts"
import {
  createWorktree,
  readCreationChoices,
  readCreationFacts,
} from "../server/worktree/adapter/worktree-creation.ts"
import type { WorktreeProcedurePorts } from "../server/worktree/adapter/worktree-procedure.ts"
import {
  readRepositoryPath,
  readWorktreeList,
  realpathOrSelf,
  type WorktreeTools,
} from "../server/worktree/adapter/worktree-read.ts"
import {
  inspectWorktreeGit,
  removeWorktreeGit,
} from "../server/worktree/adapter/worktree-removal.ts"
import { readWorktreeStates } from "../server/worktree/adapter/worktree-state-read.ts"
import { createOpenedRepositories } from "../server/worktree/core/opened-repository.ts"
import { occupySessionPlace } from "../server/worktree/core/session-opening.ts"
import { shareRead } from "../server/worktree/core/shared-read.ts"
import { createWorktreeActivities } from "../server/worktree/core/worktree-activity.ts"
import { requestWorktreeCreation } from "../server/worktree/core/worktree-creation-run.ts"
import {
  inspectWorktree,
  removeWorktree,
  type WorktreeRemovalPorts,
} from "../server/worktree/core/worktree-removal-run.ts"
import { sessionStatusOf } from "../shared/session/conversation-moment.ts"
import type { WorktreeRepository } from "../shared/worktree/worktree-list.ts"
import type { StartedSession } from "./session-start.ts"
import type { SessionWorkplace } from "./session-workplace.ts"

type SessionAdder = (workplace: SessionWorkplace) => Promise<unknown>

export type WiredWorktree = {
  readonly rpc: WorktreeProcedurePorts
  readonly occupyWorkplace: (cwd: string) => Promise<WorkplaceOccupation<SessionWorkplace>>
  /** 一覧に無い場所も含めて、セッションを起こすあいだ `cwd` を占有する。返すのは解放の関数で、作っているか消している最中なら undefined。 */
  readonly occupyForOpening: (cwd: string) => Promise<(() => void) | undefined>
  /** 作った作業ツリーにセッションを加える関数を差し込む。ビューを配り始めるまで決まらないので、あとから渡す。 */
  readonly attachSessionAdder: (add: SessionAdder) => void
  /** 作業ツリーを作っているコマンドを止める。サーバの終了のときに呼ぶ。 */
  readonly stopCommands: () => void
}

/** 作業ツリーを消す前に、中のセッションが閉じ終わるのを待つ上限。 */
const SESSION_CLOSE_TIMEOUT_MS = 10_000

export function wireWorktree(options: {
  readonly sessions: SessionRegistry<StartedSession>
  readonly tools: WorktreeTools
  /** サーバ自身のチェックアウトの根。 */
  readonly ownCheckout: string
  /** 起動したときの `ownCheckout` のコミット。常駐のサーバだけが渡す。 */
  readonly startedCommit?: Promise<string | undefined>
  readonly reportAddFailure: (error: unknown) => void
}): WiredWorktree {
  const { sessions, tools, ownCheckout } = options
  const activities = createWorktreeActivities()
  const stopping = new AbortController()
  let addSession = rejectAddition

  const opened = createOpenedRepositories(readRepositoryPath)
  sessions.watch((change) => {
    if (change.kind === "added") {
      opened.note(change.added.entry.workplace.cwd)
    }
  })

  const readList = shareRead(async () =>
    readWorktreeList(
      await opened.paths(),
      sessions.entries().map(({ slot, entry }) => ({ slot, cwd: entry.workplace.cwd })),
      tools,
      { creationsOf: activities.creationsOf, ownCheckout, home: userHomeDir() },
    ),
  )
  const readRepositories = async (): Promise<readonly WorktreeRepository[]> =>
    (await readList()).repositories
  const workplaceAt = (cwd: string): SessionWorkplace => ({ cwd, inheritedEnv: tools.env })
  const removalPorts: WorktreeRemovalPorts = {
    activities,
    readRepositories,
    ownCheckout,
    inspectGit: (target) => inspectWorktreeGit(target, tools.env),
    readSessions: () =>
      Promise.all(
        sessions.entries().map(async ({ slot, entry }) => ({
          slot,
          status: sessionStatusOf(entry.manager.commandSession.state()),
          cwd: await realpathOrSelf(entry.workplace.cwd),
        })),
      ),
    closeSession: (slot) => removeAndClose(sessions, slot) ?? Promise.resolve(),
    closeTimeoutMs: SESSION_CLOSE_TIMEOUT_MS,
    // 途中で止めると作業ツリーが半端に残るので、サーバの終了でも止めない。
    remove: (removal) => removeWorktreeGit(removal, tools.env),
  }

  return {
    rpc: {
      readWorktreeList: readList,
      readWorktreeStates: shareRead(async () => {
        const paths = (await readRepositories()).flatMap(({ worktrees }) =>
          worktrees.filter(({ lane }) => lane === undefined).map(({ path }) => path),
        )
        return readWorktreeStates(paths, tools)
      }),
      hasNewVersion: shareRead(async () => {
        const started = await options.startedCommit
        return started !== undefined && (await isHeadAheadOf(ownCheckout, started))
      }),
      readCreationChoices: async () => readCreationChoices(await readRepositories()),
      createWorktree: (request) =>
        requestWorktreeCreation(request, {
          activities,
          readRepositories,
          readFacts: readCreationFacts,
          create: (plan, onStep) =>
            createWorktree(plan, { env: tools.env, signal: stopping.signal, onStep }),
          addSession: (cwd) => addSession(workplaceAt(cwd)),
          reportFailure: options.reportAddFailure,
        }),
      dismissWorktreeCreation: activities.dismissCreation,
      inspectWorktree: (path) => inspectWorktree(path, removalPorts),
      removeWorktree: (request) => removeWorktree(request, removalPorts),
    },
    occupyWorkplace: (cwd) =>
      occupySessionPlace(cwd, {
        activities,
        readRepositories,
        workplaceAt,
        isOpened: (openedCwd) =>
          sessions.entries().some(({ entry }) => entry.workplace.cwd === openedCwd),
        realPathOf: realpathOrSelf,
      }),
    occupyForOpening: async (cwd) => activities.occupyForOpening(await realpathOrSelf(cwd)),
    attachSessionAdder: (add) => {
      addSession = add
    },
    stopCommands: () => {
      stopping.abort()
    },
  }
}

function rejectAddition(_workplace: SessionWorkplace): Promise<unknown> {
  return Promise.reject(new Error("ビューをまだ配っていない"))
}
