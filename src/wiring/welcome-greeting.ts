// 迎えの挨拶と反応の行の配線。代を起こすたびに、起こす代のパックで両方をバックグラウンドで書かせ
// （続きから起こした代は組み直した履歴から決めた迎え方で）、
// その代で受け取る関数に `/clear` が流れるたびに挨拶だけを書き直す。
// 同じ番号で前に書けたセッションへ続きから戻る代は、書かせずにサーバに1つの覚えから出し直す
// （続きから迎える代では、残りの差し込み口を持つ挨拶だけ）。

import { localCalendarAt } from "../server/adapter/local-time.ts"
import { queryStructured } from "../server/adapter/sdk-structured-query.ts"
import type { CharacterPack } from "../server/character-pack/adapter/character-pack.ts"
import type { DiagnosticLog } from "../server/diagnostic/core/diagnostic.ts"
import { readRememberedBackgroundModels } from "../server/session/adapter/remembered-default.ts"
import type { SessionLaunchSeed } from "../server/session/core/session-launch.ts"
import type { EventReception } from "../server/session/core/session-manager-port.ts"
import {
  readRecentWelcomeGreetings,
  writeRecentWelcomeGreetings,
} from "../server/welcome-greeting/adapter/welcome-greeting-memory.ts"
import type { SlotWelcomeKeeper } from "../server/welcome-greeting/core/kept-welcome.ts"
import { resumedWelcome } from "../server/welcome-greeting/core/resumed-welcome.ts"
import { createWelcomeGreeter } from "../server/welcome-greeting/core/welcome-greeter.ts"
import {
  START_VISIT,
  type WelcomeGreetingMaterial,
  type WelcomeVisit,
} from "../server/welcome-greeting/core/welcome-greeting.ts"
import { expressionChoices } from "../shared/character-pack/expression-choice.ts"
import type { RestoredEvent, SessionEvent } from "../shared/session/session-event.ts"
import { failureDiagnostic } from "./failure-diagnostic.ts"
import type { SessionWorkplace } from "./session-workplace.ts"
import type { WiringContext } from "./wiring-context.ts"

export function wireWelcomeGreeting(
  context: WiringContext,
  { cwd, inheritedEnv }: SessionWorkplace,
  diagnosticLog: DiagnosticLog,
  keeper: SlotWelcomeKeeper,
): {
  /**
   * 代を起こすたびに呼ぶ。`onEvent` はその代で受け取る関数、`restored` はその代で組み直した履歴。
   * 戻り値は、その代で受け取る関数に流れた出来事と、代が受けた結果を観る口
   * （`/clear` が来たら書き直す。会話の更新の `/clear` では、すぐに依頼が続いて読まれないので書き直さない）。
   * 疑似セッション・雑談では書かせない。レジストリから戻して休止で始める代は、始めの挨拶だけを書かせない。
   */
  readonly noteLaunched: (
    seed: SessionLaunchSeed<CharacterPack>,
    onEvent: (event: SessionEvent) => void,
    restored: Promise<readonly RestoredEvent[]>,
  ) => (event: SessionEvent, reception: Exclude<EventReception, "dropped">) => void
} {
  const { throwawayQuery } = context
  const reportFailure = failureDiagnostic(diagnosticLog, context.now)
  return {
    noteLaunched: (seed, onEvent, restored) => {
      if (context.driver.kind === "fake" || seed.chat) {
        return NO_OBSERVER
      }
      const kept = keeper.noteLaunched(seed.start, onEvent)
      const greeter = createWelcomeGreeter({
        readModel: () => readRememberedBackgroundModels().welcomeGreeting,
        readRecent: () => readRecentWelcomeGreetings(seed.pack.name),
        writeRecent: (recent) => {
          writeRecentWelcomeGreetings(seed.pack.name, recent)
        },
        query: (request, signal) =>
          queryStructured(
            request,
            { cwd, env: inheritedEnv, record: throwawayQuery, now: context.now },
            signal,
          ),
        now: context.now,
        emit: (state) => {
          kept.emit({ kind: "welcome-greeting-changed", state })
        },
        emitReactions: (reactions) => {
          kept.emit({ kind: "reactions-written", reactions })
        },
        onUnwritten: (place, error) => {
          reportFailure({ feature: "recommendation", place }, error)
        },
        report: (footprint) => {
          diagnosticLog.append([footprint])
        },
      })
      const material = (visit: WelcomeVisit): Omit<WelcomeGreetingMaterial, "recent"> => ({
        persona: seed.pack.persona ?? "",
        expressions: expressionChoices(seed.pack.definition),
        calendar: localCalendarAt(context.now()),
        visit,
      })
      const welcome = (): void => {
        switch (seed.start.kind) {
          case "new":
            greeter.start(material(START_VISIT))
            break
          case "resume":
            restored.then(
              (events) => {
                const visit = resumedWelcome(events, context.now())
                if (!kept.replay(visit)) {
                  greeter.start(material(visit))
                }
              },
              (error: unknown) => {
                reportFailure({ feature: "session", place: "restore-events" }, error)
              },
            )
            break
        }
      }
      if (seed.begins === "awake") {
        welcome()
      }
      return (event, reception) => {
        kept.observe(event)
        if (event.kind === "conversation-cleared" && reception !== "renewed") {
          greeter.rewriteGreeting(material(START_VISIT))
        }
      }
    },
  }
}

/** 何も観ない観る口（疑似セッション・雑談のとき）。 */
const NO_OBSERVER = (): void => {
  // 疑似セッション・雑談では書かせない。
}
