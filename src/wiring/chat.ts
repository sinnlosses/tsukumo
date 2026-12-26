// 雑談の配線。ターンの終わりの定着と、「覚えていること」から1行消すコマンドの中身を選ぶ。

import { queryStructured } from "../server/adapter/sdk-structured-query.ts"
import { createChatSummary } from "../server/chat/adapter/chat-summary.ts"
import type { ChatCommandPorts } from "../server/chat/core/chat-command.ts"
import {
  type ChatConsolidationSource,
  createChatConsolidationWriter,
} from "../server/chat/core/consolidation/chat-consolidation-writer.ts"
import { createQueryLock } from "../server/core/query/throwaway-query.ts"
import { readRememberedBackgroundModels } from "../server/session/adapter/remembered-default.ts"
import type { SessionManagerOptions } from "../server/session/core/session-manager-port.ts"
import type { CharacterPackName } from "../shared/character-pack/character.ts"
import type { CurrentCharacter } from "./current-character.ts"
import type { SessionWorkplace } from "./session-workplace.ts"
import type { WiringContext } from "./wiring-context.ts"

/** パックごとの定着の錠。サーバの全セッションで1つを分けるので、同じパックの定着は1本だけ走る。 */
const lockConsolidation = createQueryLock<CharacterPackName>()

export function wireChat(
  context: WiringContext,
  workplace: SessionWorkplace,
  character: CurrentCharacter,
): {
  readonly manager: Pick<SessionManagerOptions, "chatConsolidation">
  readonly commands: ChatCommandPorts
} {
  return {
    manager: {
      // 疑似セッションでは claude を起こさないので、定着は走らせない。
      chatConsolidation: chatConsolidationOf(context, workplace),
    },
    commands: {
      forgetRememberedLine: (line) => Promise.resolve(character.forgetRememberedLine(line)),
    },
  }
}

function chatConsolidationOf(
  context: WiringContext,
  workplace: SessionWorkplace,
): ChatConsolidationSource {
  const { driver } = context
  switch (driver.kind) {
    case "sdk":
      return chatConsolidationSource(context, workplace)
    case "fake":
      return { kind: "dont-consolidate" }
    default:
      return driver satisfies never
  }
}

/**
 * 定着の出どころ。
 * 書く先は会話のアーカイブと同じ口と、パックごとのあらすじのファイル。
 * `query()` は雑談のセッションと同じ作業先・引き継いだ環境で起こす。
 */
function chatConsolidationSource(
  context: WiringContext,
  { cwd, inheritedEnv }: SessionWorkplace,
): ChatConsolidationSource {
  const { chatArchive, now, throwawayQuery } = context
  return {
    kind: "consolidate",
    consolidate: createChatConsolidationWriter({
      archive: chatArchive,
      lockConsolidation,
      chatSummary: (packName) => createChatSummary(packName),
      readModel: () => readRememberedBackgroundModels().chatConsolidation,
      query: (request, signal) =>
        queryStructured(request, { cwd, env: inheritedEnv, record: throwawayQuery, now }, signal),
    }),
  }
}
