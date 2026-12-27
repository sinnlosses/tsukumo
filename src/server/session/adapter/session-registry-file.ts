// セッションレジストリの保存先（`$TSUKUMO_HOME/session-registry.json`）。読み書きするのは常駐のサーバだけ。
// 読むときは版の数を見ない。欄を足した版のファイルも、欄の欠けた古いファイルも、読める欄だけで読む。

import { uniqueBy } from "remeda"
import { z } from "zod"

import { characterPackNameSchema } from "../../../shared/character-pack/character.ts"
import { sessionIdSchema } from "../../../shared/session/session-id.ts"
import { sessionSlotSchema } from "../../../shared/session/session-slot.ts"
import { writeFileAtomic } from "../../adapter/lib/atomic-file.ts"
import { readJsonFile } from "../../adapter/lib/json-file.ts"
import { tsukumoHomePath } from "../../adapter/tsukumo-home.ts"
import type { SavedSession } from "../core/saved-session.ts"

const SESSION_REGISTRY_VERSION = 1

const SESSION_REGISTRY_FILE_MODE = 0o600

/** 行に必須なのは番号と cwd だけで、読めないほかの欄は無いものとして読む。 */
const savedSessionSchema = z.object({
  slot: sessionSlotSchema,
  cwd: z.string(),
  pack: characterPackNameSchema.optional().catch(undefined),
  chat: z.boolean().catch(false),
  sessionId: sessionIdSchema.optional().catch(undefined),
}) satisfies z.ZodType<SavedSession>

const sessionRegistrySchema = z.object({ sessions: z.array(z.unknown()) })

/** 保存した行。読めない行は飛ばし、同じ番号の行は先の1行だけを採る。ファイルが無い・壊れているときは空。 */
export function readSavedSessions(
  path: string = tsukumoHomePath("sessionRegistry"),
): readonly SavedSession[] {
  const file = sessionRegistrySchema.safeParse(readJsonFile(path))
  if (!file.success) {
    return []
  }
  const rows = file.data.sessions.flatMap((value) => {
    const row = savedSessionSchema.safeParse(value)
    return row.success ? [row.data] : []
  })
  return uniqueBy(rows, ({ slot }) => slot)
}

/** 行を丸ごと書く。書けなかった失敗は投げずに `reportFailure` へ渡す。 */
export function writeSavedSessions(
  rows: readonly SavedSession[],
  reportFailure: (error: unknown) => void,
  path: string = tsukumoHomePath("sessionRegistry"),
): void {
  try {
    writeFileAtomic(
      path,
      JSON.stringify({ version: SESSION_REGISTRY_VERSION, sessions: rows }),
      SESSION_REGISTRY_FILE_MODE,
    )
  } catch (error) {
    reportFailure(error)
  }
}
