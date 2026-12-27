// 作業ディレクトリのリポジトリの配線。タスク一覧の見張りと、一覧が届くたびに札を作り直す推薦役を選ぶ。

import { queryStructured } from "../server/adapter/sdk-structured-query.ts"
import { homeShortenedPath, tsukumoHomePath } from "../server/adapter/tsukumo-home.ts"
import type { DiagnosticLog } from "../server/diagnostic/core/diagnostic.ts"
import {
  readRecommendationCache,
  writeRecommendationCache,
} from "../server/recommendation/adapter/recommendation-cache.ts"
import { createRecommendationFlight } from "../server/recommendation/core/recommendation-flight.ts"
import { createRecommender, type Recommender } from "../server/recommendation/core/recommender.ts"
import { codeBlockStartLine } from "../server/report/core/rules/block/code-match.ts"
import { beadsIdOfTaskId } from "../server/repository/adapter/beads/beads-task.ts"
import {
  type BeadsStamp,
  readBeadsIntakeRequest,
} from "../server/repository/adapter/beads/beads.ts"
import {
  createFakeBeadsStampReader,
  readFakeBeadsIntakeRequest,
  readFakeBeadsIssues,
} from "../server/repository/adapter/beads/fake-beads.ts"
import { changeCountGitOf } from "../server/repository/adapter/change-count.ts"
import { checkRecordSourceOf } from "../server/repository/adapter/check-record.ts"
import { projectNameOf } from "../server/repository/adapter/project-name.ts"
import { readCodeBlockStart } from "../server/repository/adapter/repository-code-block-start.ts"
import { readFileExcerpt } from "../server/repository/adapter/repository-file-excerpt.ts"
import { listRepositoryFiles } from "../server/repository/adapter/repository-file.ts"
import type { RepositoryProcedurePorts } from "../server/repository/adapter/repository-procedure.ts"
import {
  REAL_TASK_SUMMARY_OPTIONS,
  watchTaskSummary,
  type TaskSummaryOptions,
} from "../server/repository/adapter/task/task-summary.ts"
import { IDLE_CHANGE_COUNT_GIT } from "../server/repository/core/change-count-git.ts"
import {
  type CheckRecordSource,
  IDLE_CHECK_RECORD_SOURCE,
} from "../server/repository/core/check-record-source.ts"
import {
  type DraftBacklogRead,
  draftBacklogOf,
  type NextTask,
  nextTaskOf,
} from "../server/session-driver/core/present-scene.ts"
import { readRememberedBackgroundModels } from "../server/session/adapter/remembered-default.ts"
import type { SessionManagerOptions } from "../server/session/core/session-manager-port.ts"
import {
  type CodeBlockStartRequest,
  UNKNOWN_CODE_BLOCK_START,
} from "../shared/repository/code-block-start.ts"
import {
  type FileExcerptRequest,
  UNREADABLE_FILE_EXCERPT,
} from "../shared/repository/file-excerpt.ts"
import type { IntakeRequest } from "../shared/repository/intake-request.ts"
import { EMPTY_REPOSITORY_FILE_LIST } from "../shared/repository/repository-file-list.ts"
import type { TaskSummaryResult } from "../shared/repository/task-summary.ts"
import type { SessionEvent } from "../shared/session/session-event.ts"
import { failureDiagnostic } from "./failure-diagnostic.ts"
import { foldPortFailure } from "./fold-port-failure.ts"
import type { SessionWorkplace } from "./session-workplace.ts"
import type { WiringContext } from "./wiring-context.ts"

const NO_INTAKE_REQUEST = { kind: "none" } satisfies IntakeRequest

/** 走っている推薦の問い合わせの束ね。サーバの全セッションで1つを分ける。 */
const joinRecommendationFlight = createRecommendationFlight()

/** 疑似セッションの推薦役。claude を起こさないので、何も配らない。 */
const IDLE_RECOMMENDER: Recommender = {
  observe: () => {},
  close: () => {},
}

export function wireRepository(
  context: WiringContext,
  workplace: SessionWorkplace,
  diagnosticLog: DiagnosticLog,
  readBeadsStamp: () => Promise<BeadsStamp>,
): {
  readonly rpc: Omit<RepositoryProcedurePorts, "refreshTasks">
  readonly manager: Pick<
    SessionManagerOptions,
    "watchTasks" | "changeCountGit" | "checkRecordSource"
  >
  /** 見張りが最後に届けた一覧の、次に着手できる先頭の札。 */
  readonly nextTask: () => NextTask
  /** 見張りが最後に届けた一覧の、仕分け待ちのドラフトの溜まり。 */
  readonly draftBacklog: (at: number) => DraftBacklogRead
} {
  const reportFailure = failureDiagnostic(diagnosticLog, context.now)
  let latestTasks: TaskSummaryResult = { kind: "loading" }
  return {
    nextTask: () => nextTaskOf(latestTasks),
    draftBacklog: (at) => draftBacklogOf(latestTasks, at),
    // 読みが投げた回は足跡を残して、読めなかったときの値に畳む（候補が出ない・抜き書きや行番号が出ないだけで画面は続く）。
    rpc: {
      listRepositoryFiles: foldPortFailure(
        reportFailure,
        { feature: "repository", place: "list-files" },
        EMPTY_REPOSITORY_FILE_LIST,
        () => listRepositoryFiles(workplace.cwd),
      ),
      readFileExcerpt: foldPortFailure(
        reportFailure,
        { feature: "repository", place: "read-file-excerpt" },
        UNREADABLE_FILE_EXCERPT,
        (request: FileExcerptRequest) =>
          readFileExcerpt(
            workplace.cwd,
            request,
            async () => (await listRepositoryFiles(workplace.cwd)).paths,
          ),
      ),
      readCodeBlockStart: foldPortFailure(
        reportFailure,
        { feature: "repository", place: "read-code-block-start" },
        UNKNOWN_CODE_BLOCK_START,
        (request: CodeBlockStartRequest) =>
          readCodeBlockStart(
            workplace.cwd,
            request,
            async () => (await listRepositoryFiles(workplace.cwd)).paths,
            codeBlockStartLine,
          ),
      ),
      readIntakeRequest: foldPortFailure(
        reportFailure,
        { feature: "repository", place: "read-intake-request" },
        NO_INTAKE_REQUEST,
        async ({ taskId }: { readonly taskId: string }): Promise<IntakeRequest> => {
          const read = intakeRequestReaderOfContext(context)
          const text = await read(workplace.cwd, beadsIdOfTaskId(taskId))
          return text === undefined ? NO_INTAKE_REQUEST : { kind: "known", text }
        },
      ),
      projectName: () => projectNameOf(workplace.cwd),
      stateFilePath: () => homeShortenedPath(tsukumoHomePath("rememberedDefault")),
    },
    manager: {
      changeCountGit: changeCountGitOfContext(context, workplace),
      checkRecordSource: checkRecordSourceOfContext(context, workplace),
      watchTasks: (onEvent) => {
        const recommender = startRecommender(context, workplace, diagnosticLog, onEvent)
        const watcher = watchTaskSummary(
          workplace.cwd,
          (result, change) => {
            latestTasks = result
            onEvent({ kind: "tasks-changed", tasks: change })
            recommender.observe(result)
          },
          taskSummaryOptionsOfContext(context, readBeadsStamp),
          (error) => {
            reportFailure({ feature: "repository", place: "task-summary-poll" }, error)
          },
        )
        return {
          setWatching: watcher.setWatching,
          refresh: foldPortFailure(
            reportFailure,
            { feature: "repository", place: "refresh-tasks" },
            undefined,
            watcher.refresh,
          ),
          close: () => {
            recommender.close()
            void watcher.close()
          },
        }
      },
    },
  }
}

/**
 * 疑似セッションの見回りの間隔。読むのはファイル1つだけなので、
 * E2E の足場が置いた一覧を待たせずに届ける。
 */
const FAKE_TASK_SUMMARY_POLL_INTERVAL_MS = 200

/** 疑似セッションは偽の読み元のまま。ふだんは成果のキャッシュと共有する印の読み手を使う。 */
function taskSummaryOptionsOfContext(
  context: WiringContext,
  readBeadsStamp: () => Promise<BeadsStamp>,
): TaskSummaryOptions {
  const { driver } = context
  switch (driver.kind) {
    case "fake":
      return {
        intervalMs: FAKE_TASK_SUMMARY_POLL_INTERVAL_MS,
        ports: {
          ...REAL_TASK_SUMMARY_OPTIONS.ports,
          readBeadsIssues: readFakeBeadsIssues,
          createBeadsStampReader: createFakeBeadsStampReader,
        },
      }
    case "sdk":
      return {
        ...REAL_TASK_SUMMARY_OPTIONS,
        ports: {
          ...REAL_TASK_SUMMARY_OPTIONS.ports,
          createBeadsStampReader: () => readBeadsStamp,
        },
      }
    default:
      return driver satisfies never
  }
}

function intakeRequestReaderOfContext(context: WiringContext): typeof readBeadsIntakeRequest {
  const { driver } = context
  switch (driver.kind) {
    case "sdk":
      return readBeadsIntakeRequest
    case "fake":
      return readFakeBeadsIntakeRequest
    default:
      return driver satisfies never
  }
}

function changeCountGitOfContext(
  context: WiringContext,
  workplace: SessionWorkplace,
): ReturnType<typeof changeCountGitOf> {
  const { driver } = context
  switch (driver.kind) {
    case "sdk":
      return changeCountGitOf(workplace.cwd)
    case "fake":
      return IDLE_CHANGE_COUNT_GIT
    default:
      return driver satisfies never
  }
}

function checkRecordSourceOfContext(
  context: WiringContext,
  workplace: SessionWorkplace,
): CheckRecordSource {
  const { driver } = context
  switch (driver.kind) {
    case "sdk":
      return checkRecordSourceOf(workplace.cwd, workplace.inheritedEnv)
    case "fake":
      return IDLE_CHECK_RECORD_SOURCE
    default:
      return driver satisfies never
  }
}

/** 問い合わせは会話のセッションと同じ作業先・引き継いだ環境で起こす。 */
function startRecommender(
  context: WiringContext,
  workplace: SessionWorkplace,
  diagnosticLog: DiagnosticLog,
  onEvent: (event: SessionEvent) => void,
): Recommender {
  const { driver } = context
  switch (driver.kind) {
    case "fake":
      return IDLE_RECOMMENDER
    case "sdk":
      return startRealRecommender(context, workplace, diagnosticLog, onEvent)
    default:
      return driver satisfies never
  }
}

function startRealRecommender(
  context: WiringContext,
  { cwd, inheritedEnv }: SessionWorkplace,
  diagnosticLog: DiagnosticLog,
  onEvent: (event: SessionEvent) => void,
): Recommender {
  const { now, throwawayQuery } = context
  const reportFailure = failureDiagnostic(diagnosticLog, now)
  return createRecommender({
    onFailure: (place, error) => {
      reportFailure({ feature: "recommendation", place }, error)
    },
    readModel: () => readRememberedBackgroundModels().recommendation,
    readCache: () => readRecommendationCache(),
    writeCache: (entries) => {
      writeRecommendationCache(entries)
    },
    joinFlight: joinRecommendationFlight,
    query: (request, signal) =>
      queryStructured(request, { cwd, env: inheritedEnv, record: throwawayQuery, now }, signal),
    emit: (cards) => {
      onEvent({ kind: "recommendation-changed", cards })
    },
  })
}
