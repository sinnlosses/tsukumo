// 日記（成果の日記書き）の配線。振り返りの書き手と、書き手が読む直近に起こした代のパック情報を持つ。

import type { CharacterPack } from "../server/character-pack/adapter/character-pack.ts"
import { appendDiaryParagraph } from "../server/diary/adapter/diary.ts"
import { queryDiary } from "../server/diary/adapter/sdk-diary.ts"
import {
  createDiaryWriter,
  type DiaryWriterContext,
  type DiaryWriterSource,
} from "../server/diary/core/diary-writer.ts"
import type { SessionCommandPorts } from "../server/session/core/session-command.ts"
import type { SessionLaunchSeed } from "../server/session/core/session-launch.ts"
import { expressionChoices } from "../shared/character-pack/expression-choice.ts"
import type { SessionWorkplace } from "./session-workplace.ts"
import type { WiringContext } from "./wiring-context.ts"

export function wireDiary(
  context: WiringContext,
  workplace: SessionWorkplace,
): {
  readonly sessionCommands: Pick<SessionCommandPorts, "diary">
  /**
   * 代を起こすたびに呼ぶ。
   * キャラクターを切り替えたあとの振り返りは、切り替えたあとのパックで書く。
   */
  readonly noteLaunched: (seed: SessionLaunchSeed<CharacterPack>) => void
} {
  let latest: DiaryWriterContext | undefined = undefined
  return {
    sessionCommands: {
      // 疑似セッションでは振り返りの書き手を起こさない。
      diary: diarySourceOf(context, workplace, () => latest),
    },
    noteLaunched: (seed) => {
      latest = {
        persona: seed.pack.persona ?? "",
        expressions: expressionChoices(seed.pack.definition),
        writer: { pack: seed.pack.name, name: seed.pack.definition?.name ?? seed.pack.name },
        cwd: workplace.cwd,
        env: workplace.inheritedEnv,
      }
    },
  }
}

function diarySourceOf(
  context: WiringContext,
  workplace: SessionWorkplace,
  readContext: () => DiaryWriterContext | undefined,
): DiaryWriterSource {
  const { driver } = context
  switch (driver.kind) {
    case "sdk":
      return diaryWriterSource(context, workplace, readContext)
    case "fake":
      return { kind: "dont-write" }
    default:
      return driver satisfies never
  }
}

/**
 * 振り返りの書き手の出どころ。
 * 書く時点のパックは `readContext` で毎回読み直す。
 * `cwd` はリポジトリの見分けに使う（{@link appendDiaryParagraph}）。
 */
function diaryWriterSource(
  context: WiringContext,
  workplace: SessionWorkplace,
  readContext: () => DiaryWriterContext | undefined,
): DiaryWriterSource {
  return {
    kind: "write",
    write: createDiaryWriter({
      now: context.now,
      save: (paragraph) => appendDiaryParagraph(workplace.cwd, paragraph),
      readContext,
      query: (request, intake, onEvent, signal) =>
        queryDiary(request, intake, onEvent, signal, {
          record: context.throwawayQuery,
          now: context.now,
        }),
    }),
  }
}
