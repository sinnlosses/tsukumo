// 仕事か雑談かで変わる、駆動へ渡す口の配線。

import type { CharacterPack } from "../server/character-pack/adapter/character-pack.ts"
import { createChatSummary } from "../server/chat/adapter/chat-summary.ts"
import { createPersonaMemory } from "../server/chat/adapter/persona-memory.ts"
import type { ReadRecent } from "../server/chat/core/archive/chat-memory-prompt.ts"
import type { ChatSummary } from "../server/core/chat-memory.ts"
import type { PresentSceneSource } from "../server/session-driver/core/present-scene-keeper.ts"
import type { SessionMode } from "../server/session-driver/core/session-driver.ts"
import type { SessionLaunchSeed } from "../server/session/core/session-launch.ts"
import type { SwallowedFailurePlace } from "../shared/diagnostic/swallowed-failure.ts"
import type { SessionEvent } from "../shared/session/session-event.ts"
import type { SessionWorkplace } from "./session-workplace.ts"
import type { WiringContext } from "./wiring-context.ts"

/**
 * そのモードのときだけ渡る口を1回の分岐でまとめる。
 * 覚えたことを書き換える口とあらすじの印の口は雑談だけで、仕事では `remember` / `forget` のツールが載らず、作業の文脈が人格に入らない。
 */
export function sessionMode(
  seed: SessionLaunchSeed<CharacterPack>,
  workplace: SessionWorkplace,
  memory: ChatMemoryPorts,
  onEvent: (event: SessionEvent) => void,
  reportFailure: (place: SwallowedFailurePlace, error: unknown) => void,
  presentSceneSource: () => PresentSceneSource,
): SessionMode {
  if (!seed.chat) {
    return {
      kind: "work",
      figurePreference: seed.sessionDefault.figurePreference,
      reportBodyForm: seed.sessionDefault.reportBodyForm,
      presentSceneSource: presentSceneSource(),
    }
  }

  return {
    kind: "chat",
    // 書けた・消せたときだけ、更新後の一覧を画面へ流し直す。
    personaMemory: createPersonaMemory(
      seed.pack,
      workplace.cwd,
      undefined,
      (lines) => onEvent({ kind: "remembered-lines-changed", lines }),
      (place, error) => reportFailure({ feature: "chat", place }, error),
    ),
    chatSummary: memory.chatSummary,
  }
}

type ChatMemoryPorts = {
  readonly chatSummary: ChatSummary
  readonly readRecent: ReadRecent
}

/** パックの記憶（あらすじ・直近の逐語）の口を、パックの名前で決める。 */
export function chatMemoryOf(pack: CharacterPack, context: WiringContext): ChatMemoryPorts {
  return {
    chatSummary: createChatSummary(pack.name),
    readRecent: (limits) => context.chatArchive.readRecent(pack.name, limits),
  }
}
