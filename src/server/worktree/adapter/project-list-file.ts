// プロジェクトの記録の保存先（`$TSUKUMO_HOME/project-list.json`）。
// 読むときは版の数を見ない。欄を足した版のファイルも、欄の欠けたファイルも、読める欄だけで読む。

import { mkdirSync } from "node:fs"
import { dirname, isAbsolute } from "node:path"

import { uniqueBy } from "remeda"
import { z } from "zod"

import { writeFileAtomic } from "../../adapter/lib/atomic-file.ts"
import { readJsonFile } from "../../adapter/lib/json-file.ts"
import { tsukumoHomePath } from "../../adapter/tsukumo-home.ts"
import type { SavedProject } from "../core/project-list.ts"

const PROJECT_LIST_VERSION = 1

const PROJECT_LIST_FILE_MODE = 0o600

/** 行に必須なのは絶対パスだけで、読めないほかの欄は無いものとして読む。 */
const savedProjectSchema = z.object({
  path: z.string().refine(isAbsolute),
  listed: z.boolean().catch(true),
  removedAt: z.number().optional().catch(undefined),
}) satisfies z.ZodType<SavedProject>

const projectListSchema = z.object({ projects: z.array(z.unknown()) })

/** 保存した行。読めない行は飛ばし、同じパスの行は先の1行だけを採る。ファイルが無い・壊れているときは空。 */
export function readSavedProjects(
  path: string = tsukumoHomePath("projectList"),
): readonly SavedProject[] {
  const file = projectListSchema.safeParse(readJsonFile(path))
  if (!file.success) {
    return []
  }
  const rows = file.data.projects.flatMap((value) => {
    const row = savedProjectSchema.safeParse(value)
    return row.success ? [row.data] : []
  })
  return uniqueBy(rows, (row) => row.path)
}

/** 行を丸ごと書き、書けたかを返す。書けなかった失敗は投げずに `reportFailure` へ渡す。 */
export function writeSavedProjects(
  rows: readonly SavedProject[],
  reportFailure: (error: unknown) => void,
  path: string = tsukumoHomePath("projectList"),
): boolean {
  try {
    mkdirSync(dirname(path), { recursive: true })
    writeFileAtomic(
      path,
      JSON.stringify({ version: PROJECT_LIST_VERSION, projects: rows }),
      PROJECT_LIST_FILE_MODE,
    )
    return true
  } catch (error) {
    reportFailure(error)
    return false
  }
}
