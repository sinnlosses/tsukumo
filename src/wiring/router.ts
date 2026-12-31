// 全機能の手続きを束ねる。
// 持つのは「どの手続きをどの機能が受けるか」の対応と、全部の前に掛けるミドルウェアだけ。
// 手続きの中身も、照合・断る条件の判定も書かない。
// 束は3つで、読み取りと作業ツリーの操作（HTTP の `/rpc`）、セッションごとのコマンド（`/ws`）、サーバに1つの手続き（`/ws`）。
// 形（名前と入出力と断る条件）は `rpcContract` / `commandContract` / `serverContract` が持ち、ここはそれに受け手を付ける。

import { implement } from "@orpc/server"

import {
  type AchievementProcedurePorts,
  achievementProcedure,
} from "../server/achievement/adapter/achievement-procedure.ts"
import {
  type ArchitectureMapProcedurePorts,
  architectureMapProcedure,
} from "../server/architecture-map/adapter/architecture-map-procedure.ts"
import {
  type AutoMemoryProcedurePorts,
  autoMemoryProcedure,
} from "../server/auto-memory/adapter/auto-memory-procedure.ts"
import { characterPackProcedure } from "../server/character-pack/adapter/character-pack-procedure.ts"
import type { CharacterPackCommandPorts } from "../server/character-pack/core/character-pack-command.ts"
import { chatProcedure } from "../server/chat/adapter/chat-procedure.ts"
import type { ChatCommandPorts } from "../server/chat/core/chat-command.ts"
import {
  type DiagnosticProcedurePorts,
  diagnosticProcedure,
} from "../server/diagnostic/adapter/diagnostic-procedure.ts"
import { hostProcedure } from "../server/host/adapter/host-procedure.ts"
import type { HostCommandPorts } from "../server/host/core/host-command.ts"
import { itemProcedure } from "../server/item/adapter/item-procedure.ts"
import type { ItemCommandPorts } from "../server/item/core/item-command.ts"
import {
  type ReportArchiveCommandPorts,
  reportArchiveCommandProcedure,
  type ReportArchiveProcedurePorts,
  reportArchiveProcedure,
} from "../server/report/adapter/report-archive-procedure.ts"
import { reportExportProcedure } from "../server/report/adapter/report-export-procedure.ts"
import {
  type UserPlainWordCommandPorts,
  userPlainWordCommandProcedure,
  type UserPlainWordProcedurePorts,
  userPlainWordProcedure,
} from "../server/report/adapter/user-plain-word-procedure.ts"
import type { ReportExportCommandPorts } from "../server/report/core/export/report-export-command.ts"
import {
  type RepositoryProcedurePorts,
  repositoryProcedure,
} from "../server/repository/adapter/repository-procedure.ts"
import {
  type SessionClaimProcedurePorts,
  sessionClaimProcedure,
} from "../server/session/adapter/session-claim-procedure.ts"
import {
  type SessionDigestProcedurePorts,
  sessionDigestProcedure,
} from "../server/session/adapter/session-digest-procedure.ts"
import { sessionProcedure } from "../server/session/adapter/session-procedure.ts"
import {
  type SessionRegistryProcedurePorts,
  sessionRegistryProcedure,
} from "../server/session/adapter/session-registry-procedure.ts"
import {
  type SessionReportProcedurePorts,
  sessionReportProcedure,
} from "../server/session/adapter/session-report-procedure.ts"
import type { SessionCommandPorts } from "../server/session/core/session-command.ts"
import {
  taskIntakeProcedure,
  type TaskIntakeProcedurePorts,
} from "../server/task-intake/adapter/task-intake-procedure.ts"
import {
  type ContextUsageProcedurePorts,
  contextUsageProcedure,
} from "../server/usage/adapter/context-usage-procedure.ts"
import {
  type ExperienceMetricProcedurePorts,
  experienceMetricProcedure,
} from "../server/usage/adapter/experience-metric-procedure.ts"
import {
  type PlanUsageProcedurePorts,
  planUsageProcedure,
} from "../server/usage/adapter/plan-usage-procedure.ts"
import { usageReviewProcedure } from "../server/usage/adapter/review/usage-review-procedure.ts"
import {
  type TokenUsageProcedurePorts,
  tokenUsageProcedure,
} from "../server/usage/adapter/token-usage-procedure.ts"
import type { UsageReviewCommandPorts } from "../server/usage/core/review/usage-review-command.ts"
import {
  frameProcedure,
  type FrameProcedurePorts,
} from "../server/view-server/adapter/rpc/frame-procedure.ts"
import {
  commandGuard,
  type CommandRpcContext,
  type RpcContext,
  rpcGuard,
} from "../server/view-server/adapter/rpc/rpc-guard.ts"
import {
  workflowSettingCommandProcedure,
  type WorkflowSettingProcedurePorts,
  workflowSettingProcedure,
} from "../server/workflow-setting/adapter/workflow-setting-procedure.ts"
import {
  type WorktreeProcedurePorts,
  worktreeProcedure,
} from "../server/worktree/adapter/worktree-procedure.ts"
import { commandContract, rpcContract, serverContract } from "../shared/rpc.ts"

export type RpcRouterPorts = RepositoryProcedurePorts &
  TokenUsageProcedurePorts &
  ContextUsageProcedurePorts &
  AutoMemoryProcedurePorts &
  PlanUsageProcedurePorts &
  AchievementProcedurePorts &
  ArchitectureMapProcedurePorts &
  ReportArchiveProcedurePorts &
  SessionDigestProcedurePorts &
  SessionClaimProcedurePorts &
  SessionReportProcedurePorts &
  WorktreeProcedurePorts &
  Pick<UserPlainWordProcedurePorts, "readUserPlainWords"> &
  Pick<WorkflowSettingProcedurePorts, "readWorkflowSetting" | "readWorkflowEntries">

/** 読み取りと作業ツリーの操作の手続きを束ね、照合のミドルウェアを全部の前に掛ける（`/rpc` に載る）。 */
export function createRpcRouter(ports: RpcRouterPorts) {
  return implement(rpcContract)
    .$context<RpcContext>()
    .use(rpcGuard)
    .router({
      repository: repositoryProcedure(ports),
      tokenUsage: tokenUsageProcedure(ports),
      contextUsage: contextUsageProcedure(ports),
      autoMemory: autoMemoryProcedure(ports),
      planUsage: planUsageProcedure(ports),
      achievement: achievementProcedure(ports),
      architectureMap: architectureMapProcedure(ports),
      sessionDigest: sessionDigestProcedure(ports),
      sessionClaim: sessionClaimProcedure(ports),
      sessionReport: sessionReportProcedure(ports),
      reportArchive: reportArchiveProcedure(ports),
      userPlainWord: userPlainWordProcedure(ports),
      workflowSetting: workflowSettingProcedure(ports),
      worktree: worktreeProcedure(ports),
    })
}

export type CommandRouterPorts = {
  readonly session: SessionCommandPorts
  readonly characterPack: CharacterPackCommandPorts
  readonly item: ItemCommandPorts
  readonly chat: ChatCommandPorts
  readonly usageReview: UsageReviewCommandPorts
  readonly host: HostCommandPorts
  readonly reportExport: ReportExportCommandPorts
  readonly reportArchive: ReportArchiveCommandPorts
  readonly userPlainWord: UserPlainWordCommandPorts
  readonly workflowSetting: Pick<WorkflowSettingProcedurePorts, "changeWorkflowSetting">
  readonly diagnostic: DiagnosticProcedurePorts
  readonly experienceMetric: ExperienceMetricProcedurePorts
}

export type ServerRouterPorts = FrameProcedurePorts &
  SessionRegistryProcedurePorts &
  TaskIntakeProcedurePorts

/** サーバに1つの手続きを束ね、照合のミドルウェアを全部の前に掛ける（`/ws` に載る）。どのセッションの姿も見ないので、断る条件（{@link commandGuard}）は無い。 */
export function createServerRouter(ports: ServerRouterPorts) {
  return implement(serverContract)
    .$context<RpcContext>()
    .use(rpcGuard)
    .router({
      frame: frameProcedure(ports),
      sessionRegistry: sessionRegistryProcedure(ports),
      taskIntake: taskIntakeProcedure(ports),
    })
}

/** セッション1件ぶんのコマンドの手続きを束ね、照合と断る条件のミドルウェアを全部の前に掛ける（`/ws` に載る）。 */
export function createCommandRouter(ports: CommandRouterPorts) {
  return implement(commandContract)
    .$context<CommandRpcContext>()
    .use(rpcGuard)
    .use(commandGuard)
    .router({
      session: sessionProcedure(ports.session),
      characterPack: characterPackProcedure(ports.characterPack),
      item: itemProcedure(ports.item),
      chat: chatProcedure(ports.chat),
      usageReview: usageReviewProcedure(ports.usageReview),
      host: hostProcedure(ports.host),
      reportExport: reportExportProcedure(ports.reportExport),
      reportArchive: reportArchiveCommandProcedure(ports.reportArchive),
      userPlainWord: userPlainWordCommandProcedure(ports.userPlainWord),
      workflowSetting: workflowSettingCommandProcedure(ports.workflowSetting),
      diagnostic: diagnosticProcedure(ports.diagnostic),
      experienceMetric: experienceMetricProcedure(ports.experienceMetric),
    })
}
