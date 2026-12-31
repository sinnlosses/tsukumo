// 手続きの口の経路名と、全機能の契約を束ねたもの。
// 束は3つで、読み取りと作業ツリーの操作（`rpcContract`。HTTP の `/rpc`）と、WebSocket の `/ws` に載るコマンド（`commandContract`）とサーバに1つの手続き（`serverContract`）。
// `rpcContract` と `commandContract` は、ヘッダ（`SESSION_SLOT_HEADER_NAME`）の番号が指すセッション1件が受ける。`rpcContract` はセッションが1件も無いあいだも答える。
// ここは名前と契約の対応だけを持ち、形は書かない。
// 束ねた名前がそのまま手続きの経路になる（`/rpc/<機能>/<手続き>`。コマンドは `/ws` の上の同じ名前）。
//
// コマンドを `/rpc` に載せないのは、依頼に添えた画像を運べるのが `/ws` の上限（`SOCKET_MESSAGE_LIMIT`）だけだから（`/rpc` の本文は 64 KiB で断る）。
//
// 起動トークンが要る（`/ws` と同じく `?t=<起動トークン>` を付ける）。
// 配るのは利用者の作業ディレクトリの中身・使った量・セッションの内訳や要約・保存した最終レポートで、受けるのは作業ツリーの操作。誰にでも開いてよい口ではない。

import type { ContractRouterClient } from "@orpc/contract"

import { achievementContract } from "./contract/achievement.ts"
import { architectureMapContract } from "./contract/architecture-map.ts"
import { autoMemoryContract } from "./contract/auto-memory.ts"
import { characterPackContract } from "./contract/character-pack.ts"
import { chatContract } from "./contract/chat.ts"
import { contextUsageContract } from "./contract/context-usage.ts"
import { diagnosticContract } from "./contract/diagnostic.ts"
import { experienceMetricContract } from "./contract/experience-metric.ts"
import { frameContract } from "./contract/frame.ts"
import { hostContract } from "./contract/host.ts"
import { itemContract } from "./contract/item.ts"
import { planUsageContract } from "./contract/plan-usage.ts"
import { reportArchiveCommandContract, reportArchiveContract } from "./contract/report-archive.ts"
import { reportExportContract } from "./contract/report-export.ts"
import { repositoryContract } from "./contract/repository.ts"
import { sessionClaimContract } from "./contract/session-claim.ts"
import { sessionDigestContract } from "./contract/session-digest.ts"
import { sessionRegistryContract } from "./contract/session-registry.ts"
import { sessionReportContract } from "./contract/session-report.ts"
import { sessionContract } from "./contract/session.ts"
import { taskIntakeContract } from "./contract/task-intake.ts"
import { tokenUsageContract } from "./contract/token-usage.ts"
import { usageReviewContract } from "./contract/usage-review.ts"
import { userPlainWordCommandContract, userPlainWordContract } from "./contract/user-plain-word.ts"
import {
  workflowSettingCommandContract,
  workflowSettingContract,
} from "./contract/workflow-setting.ts"
import { worktreeContract } from "./contract/worktree.ts"
import type { SessionSlot } from "./session/session-slot.ts"

/** 手続きの口の経路（`POST /rpc/<機能>/<手続き>?t=<起動トークン>`）。 */
export const RPC_PATH = "/rpc"

export const rpcContract = {
  repository: repositoryContract,
  tokenUsage: tokenUsageContract,
  contextUsage: contextUsageContract,
  autoMemory: autoMemoryContract,
  planUsage: planUsageContract,
  achievement: achievementContract,
  architectureMap: architectureMapContract,
  sessionDigest: sessionDigestContract,
  sessionClaim: sessionClaimContract,
  sessionReport: sessionReportContract,
  reportArchive: reportArchiveContract,
  userPlainWord: userPlainWordContract,
  workflowSetting: workflowSettingContract,
  worktree: worktreeContract,
}

/** ブラウザが手続きを呼ぶ client の型（契約から導く）。 */
export type RpcClient = ContractRouterClient<typeof rpcContract>

/** コマンド（画面からの書き込み）の契約。`/ws` の上で呼ぶ。断る条件は各契約の `meta`（`CommandMeta`）。 */
export const commandContract = {
  session: sessionContract,
  characterPack: characterPackContract,
  item: itemContract,
  chat: chatContract,
  usageReview: usageReviewContract,
  host: hostContract,
  reportExport: reportExportContract,
  reportArchive: reportArchiveCommandContract,
  userPlainWord: userPlainWordCommandContract,
  workflowSetting: workflowSettingCommandContract,
  diagnostic: diagnosticContract,
  experienceMetric: experienceMetricContract,
}

/** コマンド1回ぶんの宛先（client の context）。番号を省けば、画面に描いているセッションへ送る。 */
export type CommandDestination = { readonly slot?: SessionSlot }

/** ブラウザがコマンドを送る client の型（契約から導く）。 */
export type CommandClient = ContractRouterClient<typeof commandContract, CommandDestination>

/** `/ws` の手続きのうち、番号の指す1件へ渡さずサーバそのものが受けるもの。{@link commandContract} と名前を重ねない（こちらが先に当たる）。 */
export const serverContract = {
  frame: frameContract,
  sessionRegistry: sessionRegistryContract,
  taskIntake: taskIntakeContract,
}

/** サーバに1つの手続きを呼ぶ client の型（契約から導く）。 */
export type ServerClient = ContractRouterClient<typeof serverContract, CommandDestination>
