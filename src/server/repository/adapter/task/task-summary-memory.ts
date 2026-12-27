// タスク一覧の記憶。ファイルに触るのはここだけで、保存先は `~/.tsukumo/task-summary.json`。
// 入るのは作業ディレクトリごとに最後に読めたタスク一覧（進捗管理の要約と本文）だけで、会話は入らない。本文を含むのでログには出さない。

import { z } from "zod"

import {
  TASK_DIFFICULTIES,
  TASK_IMPORTANCES,
  TASK_LOOPABLES,
  TASK_URGENCIES,
  TASK_STATUSES,
  type TaskSummaryItem,
} from "../../../../shared/repository/task-summary.ts"
import { versionedJsonFile } from "../../../adapter/lib/json-file.ts"
import { tsukumoHomePath } from "../../../adapter/tsukumo-home.ts"

/** ファイルの形の版。形を変えたら上げ、古いファイルと見分ける。 */
const TASK_SUMMARY_MEMORY_FORMAT_VERSION = 9 satisfies number

/** 覚える作業ディレクトリの数。超えたら古いものから落とす。 */
const TASK_SUMMARY_MEMORY_LIMIT = 8

const taskLocationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("issue"), url: z.string() }),
  z.object({ kind: z.literal("none") }),
])

const taskStatusSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("known"), status: z.enum(TASK_STATUSES) }),
  z.object({ kind: z.literal("other"), raw: z.string() }),
  z.object({ kind: z.literal("none") }),
])

// JSON は `undefined` の欄を落とすので、`undefined` を持てる欄は欠けていてもよいものとして読む。
const taskSummaryItemSchema = z.object({
  id: z.string(),
  summary: z.string(),
  status: taskStatusSchema,
  dependencies: z.array(z.string()),
  waitingFor: z.array(z.string()),
  labels: z.array(z.string()),
  difficulty: z.enum(TASK_DIFFICULTIES).optional(),
  loopable: z.enum(TASK_LOOPABLES).optional(),
  workRepo: z.string().optional(),
  epic: z.object({ id: z.string(), title: z.string() }).optional(),
  importance: z.enum(TASK_IMPORTANCES).catch("normal"),
  urgency: z.enum(TASK_URGENCIES).catch("normal"),
  body: z.string(),
  location: taskLocationSchema,
  createdAtEpochMilliseconds: z.number(),
  fromIntake: z.boolean().optional(),
})

const taskSummaryMemorySchema = z.object({
  entries: z.array(z.object({ cwd: z.string(), items: z.array(taskSummaryItemSchema) })),
})

type MemoryEntry = { readonly cwd: string; readonly items: readonly TaskSummaryItem[] }

/** 作業ディレクトリで最後に読めた一覧。ファイルが無い・壊れている・版や形が違う・その作業ディレクトリの組が無いときは `undefined`。 */
export function readTaskSummaryMemory(
  cwd: string,
  path: string = taskSummaryMemoryPath(),
): readonly TaskSummaryItem[] | undefined {
  return readEntries(path).find((entry) => entry.cwd === cwd)?.items
}

/** 作業ディレクトリの一覧を先頭に置き、上限を超えた古い組を落として丸ごと書く。失敗しても例外を投げない。 */
export function writeTaskSummaryMemory(
  cwd: string,
  items: readonly TaskSummaryItem[],
  path: string = taskSummaryMemoryPath(),
): void {
  const others = readEntries(path).filter((entry) => entry.cwd !== cwd)
  const entries = [{ cwd, items }, ...others].slice(0, TASK_SUMMARY_MEMORY_LIMIT)
  taskSummaryMemoryFile(path).write({ entries })
}

function taskSummaryMemoryPath(): string {
  return tsukumoHomePath("taskSummary")
}

function taskSummaryMemoryFile(path: string) {
  return versionedJsonFile({
    version: TASK_SUMMARY_MEMORY_FORMAT_VERSION,
    schema: taskSummaryMemorySchema,
    path,
  })
}

function readEntries(path: string): readonly MemoryEntry[] {
  const stored = taskSummaryMemoryFile(path).read()
  if (stored === undefined) {
    return []
  }
  return stored.entries.map((entry) => ({
    cwd: entry.cwd,
    items: entry.items.map(
      (item) =>
        ({
          id: item.id,
          summary: item.summary,
          status: item.status,
          dependencies: item.dependencies,
          waitingFor: item.waitingFor,
          labels: item.labels,
          difficulty: item.difficulty,
          loopable: item.loopable,
          workRepo: item.workRepo,
          epic: item.epic,
          importance: item.importance,
          urgency: item.urgency,
          body: item.body,
          location: item.location,
          createdAtEpochMilliseconds: item.createdAtEpochMilliseconds,
          fromIntake: item.fromIntake,
        }) satisfies TaskSummaryItem,
    ),
  }))
}
