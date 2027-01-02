// 作業ツリーの配線。サーバに1つの、プロジェクトの記録・進行中の操作・一覧の読みを持つ。

import { userHomeDir } from "../server/adapter/tsukumo-home.ts"
import {
  createBeadsStampReader,
  createSharedBeadsStampReaders,
} from "../server/repository/adapter/beads/beads.ts"
import { isHeadAheadOf } from "../server/repository/adapter/change-count.ts"
import { isExistingDirectory } from "../server/resident/adapter/existing-directory.ts"
import {
  removeAndClose,
  type WorkplaceOccupation,
} from "../server/session/core/session-registry-command.ts"
import type { SessionRegistry } from "../server/session/core/session-registry.ts"
import { createFolderDialog } from "../server/worktree/adapter/folder-dialog.ts"
import {
  readSavedProjects,
  writeSavedProjects,
} from "../server/worktree/adapter/project-list-file.ts"
import {
  createWorktree,
  readCreationChoices,
  readCreationFacts,
} from "../server/worktree/adapter/worktree-creation.ts"
import type { WorktreeProcedurePorts } from "../server/worktree/adapter/worktree-procedure.ts"
import {
  readProjectPath,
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
import { createClaimedTaskMemory } from "../server/worktree/core/claimed-task-memory.ts"
import {
  addProject,
  readRecentProjects,
  removeProject,
} from "../server/worktree/core/project-command.ts"
import { createProjectList } from "../server/worktree/core/project-list.ts"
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
  /**
   * `cwd` のプロジェクトを、記録に無ければ一覧に加え、プロジェクトを引けたかを返す。
   * 作業ツリーの外・bare の本体・サブモジュールの中では false。保存できなくても true。
   */
  readonly enlistProject: (cwd: string) => Promise<boolean>
  /** 作った作業ツリーにセッションを加える関数を差し込む。ビューを配り始めるまで決まらないので、あとから渡す。 */
  readonly attachSessionAdder: (add: SessionAdder) => void
  /** 保存したレジストリの cwd のリポジトリを、記録に無ければ加える。戻せなかった件の分も拾うために起動時に呼ぶ。 */
  readonly noteSavedSessions: (cwds: readonly string[]) => void
  /** 作業ツリーを作っているコマンドと、開いているフォルダ選択のダイアログを止める。サーバの終了のときに呼ぶ。 */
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
  readonly now: () => number
  readonly reportAddFailure: (error: unknown) => void
  readonly reportProjectWriteFailure: (error: unknown) => void
}): WiredWorktree {
  const { sessions, tools, ownCheckout } = options
  const activities = createWorktreeActivities()
  const stopping = new AbortController()
  let addSession = rejectAddition
  const stampReaders = createSharedBeadsStampReaders()
  const claimedTasks = createClaimedTaskMemory({
    createStampReader: (path) => createBeadsStampReader(path, stampReaders),
    now: options.now,
  })

  const projects = createProjectList({
    read: () => readSavedProjects(),
    write: (rows) => writeSavedProjects(rows, options.reportProjectWriteFailure),
    resolve: readRepositoryPath,
    isExistingDirectory,
    now: options.now,
  })
  sessions.watch((change) => {
    if (change.kind === "added") {
      projects.note(change.added.entry.workplace.cwd)
    }
  })

  const readList = shareRead(async () =>
    readWorktreeList(
      await projects.listedPaths(),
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
      addProject: (path) =>
        addProject(path, {
          projects,
          home: userHomeDir(),
          isExistingDirectory,
          readProjectPath,
        }),
      removeProject: (path) =>
        removeProject(path, {
          projects,
          activities,
          sessionCwds: () =>
            sessions
              .holdings()
              .map((holding) =>
                holding.kind === "added" ? holding.entry.workplace.cwd : holding.saved.cwd,
              ),
          resolve: readRepositoryPath,
        }),
      chooseProjectFolder: createFolderDialog({ env: tools.env, signal: stopping.signal }),
      readRecentProjects: () => readRecentProjects(projects),
      readWorktreeStates: shareRead(async () => {
        const paths = (await readRepositories()).flatMap(({ worktrees }) =>
          worktrees.filter(({ lane }) => lane === undefined).map(({ path }) => path),
        )
        return readWorktreeStates(paths, tools, claimedTasks)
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
    enlistProject: async (cwd) => {
      const path = await readProjectPath(cwd)
      if (path === undefined) {
        return false
      }
      await projects.add(path)
      return true
    },
    attachSessionAdder: (add) => {
      addSession = add
    },
    noteSavedSessions: (cwds) => {
      for (const cwd of cwds) {
        projects.note(cwd)
      }
    },
    stopCommands: () => {
      stopping.abort()
    },
  }
}

function rejectAddition(_workplace: SessionWorkplace): Promise<unknown> {
  return Promise.reject(new Error("ビューをまだ配っていない"))
}
