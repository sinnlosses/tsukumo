// `src/` / `test/` / `scripts/` / `docs/`（`docs/history/` を除く）のファイルを読み、
// `findTaskMentions` に渡して迷子のタスク番号を集める、という概念1つを持つ。

import { readFileSync } from "node:fs"
import { join } from "node:path"

import {
  findStrayTaskMentions,
  findTaskMentions,
  maskAllowedRequirementsPendingTaskColumn,
  type TaskMention,
} from "../task-mention.ts"
import { listSourcePaths } from "./source-file-list.ts"

const SCANNED_PATH_PATTERN = /^(?:src|test|scripts|docs)\/.*\.(?:ts|tsx|css|md)$/u

const SKIPPED_DIRECTORY = "docs/history/"

/** `root` 以下の `src/` / `test/` / `scripts/` / `docs/` を読み、迷子のタスク番号をすべて返す。 */
export function collectStrayTaskMentions(root: string): TaskMention[] {
  const mentions = listSourcePaths(root)
    .filter((path) => SCANNED_PATH_PATTERN.test(path) && !path.startsWith(SKIPPED_DIRECTORY))
    .flatMap((path) =>
      findTaskMentions(
        path,
        maskAllowedRequirementsPendingTaskColumn(path, readFileSync(join(root, path), "utf8")),
      ),
    )
  return findStrayTaskMentions(mentions)
}
