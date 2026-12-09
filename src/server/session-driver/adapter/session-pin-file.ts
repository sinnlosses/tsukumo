// ピン留め（`SessionPin`）を `$TSUKUMO_HOME/session-pin/<sessionId>.json` に1件1ファイルで置き、読み、消す。
// 中身は挿した時刻だけで、IDはファイル名。会話の中身は書かない。
// 複数の tsukumo が同時に挿しても、読んで書き戻す競合が起きないよう1件1ファイルにしてある。

import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs"
import { join } from "node:path"

import { z } from "zod"

import { parseSessionId, type SessionId } from "../../../shared/session/session-id.ts"
import { writeFileAtomic } from "../../adapter/lib/atomic-file.ts"
import { readJsonFile } from "../../adapter/lib/json-file.ts"
import { tsukumoHomePath } from "../../adapter/tsukumo-home.ts"
import type { SessionPinStore } from "../core/session/session-catalog.ts"

/** ピンのファイルの名前（`<sessionId>.json`）。 */
const PIN_FILE_NAME = /^(.+)\.json$/u

const pinRecordSchema = z.object({ pinnedAt: z.number() })

/** ピンの保存先。書けなかった・消せなかった失敗は投げずに `reportFailure` へ渡す。 */
export function createSessionPinFile(
  reportFailure: (error: unknown) => void,
  dir: string = tsukumoHomePath("sessionPin"),
): SessionPinStore {
  return {
    readAll: () => new Map(pinnedSessionIds(dir).flatMap((sessionId) => pinEntry(dir, sessionId))),
    add: (sessionId, pinnedAt) => {
      const path = pinPath(dir, sessionId)
      try {
        if (existsSync(path)) {
          return
        }
        mkdirSync(dir, { recursive: true })
        writeFileAtomic(
          path,
          JSON.stringify({ pinnedAt } satisfies z.infer<typeof pinRecordSchema>),
        )
      } catch (error) {
        reportFailure(error)
      }
    },
    remove: (sessionId) => {
      try {
        rmSync(pinPath(dir, sessionId), { force: true })
      } catch (error) {
        reportFailure(error)
      }
    },
  }
}

function pinPath(dir: string, sessionId: SessionId): string {
  return join(dir, `${sessionId}.json`)
}

/** 保存先のファイルのうち、名前がセッションのIDのもの。 */
function pinnedSessionIds(dir: string): readonly SessionId[] {
  try {
    return readdirSync(dir).flatMap((name) => {
      const id = PIN_FILE_NAME.exec(name)?.[1]
      const sessionId = id === undefined ? undefined : parseSessionId(id)
      return sessionId === undefined ? [] : [sessionId]
    })
  } catch {
    // 保存先がまだ無い・読めないのは、ピンが無いのと同じ
    return []
  }
}

/** ピン1件。読めない・壊れたファイルは空の並びにして読み飛ばす。 */
function pinEntry(dir: string, sessionId: SessionId): readonly (readonly [SessionId, number])[] {
  const parsed = pinRecordSchema.safeParse(readJsonFile(pinPath(dir, sessionId)))
  return parsed.success ? [[sessionId, parsed.data.pinnedAt]] : []
}
