// キャラクターパックの配線。画面からパックを作る・直す・消す・一覧を読み直すコマンドと、作る前に欄を埋める生成の中身を選ぶ。

import { queryStructured } from "../server/adapter/sdk-structured-query.ts"
import { generateCharacter } from "../server/character-pack/core/character-generation.ts"
import type {
  CharacterPackCommandPorts,
  PortraitGeneration,
} from "../server/character-pack/core/character-pack-command.ts"
import type { DiagnosticLog } from "../server/diagnostic/core/diagnostic.ts"
import { readRememberedBackgroundModels } from "../server/session/adapter/remembered-default.ts"
import type { CurrentCharacter } from "./current-character.ts"
import { failureDiagnostic } from "./failure-diagnostic.ts"
import { foldPortFailure } from "./fold-port-failure.ts"
import type { SessionWorkplace } from "./session-workplace.ts"
import type { WiringContext } from "./wiring-context.ts"

export function wireCharacterPack(
  context: WiringContext,
  { cwd, inheritedEnv }: SessionWorkplace,
  character: CurrentCharacter,
  diagnosticLog: DiagnosticLog,
): {
  readonly commands: CharacterPackCommandPorts
} {
  const { throwawayQuery } = context
  const reportFailure = failureDiagnostic(diagnosticLog, context.now)
  return {
    commands: {
      editCharacter: (edit) => Promise.resolve(character.applyEdit(edit)),
      createCharacter: (create) => Promise.resolve(character.applyCreate(create)),
      deleteCharacter: (remove) => Promise.resolve(character.applyDelete(remove)),
      refreshCharacters: () => Promise.resolve(character.event()),
      generateFromPortrait: foldPortFailure<[string], PortraitGeneration>(
        reportFailure,
        { feature: "character-pack", place: "generation-failed" },
        { kind: "failed" },
        async (portrait) => {
          if (context.driver.kind === "fake") {
            return { kind: "failed" }
          }
          const generated = await generateCharacter(
            (request, signal) =>
              queryStructured(
                request,
                { cwd, env: inheritedEnv, record: throwawayQuery, now: context.now },
                signal,
              ),
            portrait,
            readRememberedBackgroundModels().characterGeneration,
            new AbortController().signal,
          )
          if (generated === undefined) {
            reportFailure(
              { feature: "character-pack", place: "generation-failed" },
              new Error("立ち絵から生成できなかった"),
            )
            return { kind: "failed" }
          }
          return { kind: "generated", character: generated }
        },
      ),
    },
  }
}
