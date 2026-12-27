// 疑似セッションの Beads の口。`bd` を起こさず、cwd の決まった名前のファイル（`bd list --json` の出力と同じ形の配列）を読む。
// ファイルは E2E の足場が部屋を開いたあとに置く。
// ファイルが無い・読めないときは `failed`（`.beads` があって `bd` が読めないときと同じ「不明」）。例外を投げない。

import { access, readFile } from "node:fs/promises"
import { join } from "node:path"

import { z } from "zod"

import type { BeadsIssuesByIdReader, BeadsOutcome } from "./beads-port.ts"
import { beadsOutcomeOf, type BeadsStamp } from "./beads.ts"

/** 課題を置くファイルの、cwd からの相対パス。 */
export const FAKE_BEADS_ISSUES_PATH = ".tsukumo/fake-beads-issues.json"

export async function readFakeBeadsIssues(cwd: string): Promise<BeadsOutcome> {
  try {
    return beadsOutcomeOf(await readFile(join(cwd, FAKE_BEADS_ISSUES_PATH), "utf8"))
  } catch {
    // 偽の記録ファイルが読めないことは failed の応答にする
    return { kind: "failed" }
  }
}

/** `readBeadsIssuesById` の疑似セッション版。ファイルの課題から ID の合うものだけを返す。 */
export const readFakeBeadsIssuesById: BeadsIssuesByIdReader = async (cwd, ids) => {
  const outcome = await readFakeBeadsIssues(cwd)
  return outcome.kind === "issues"
    ? { kind: "issues", issues: outcome.issues.filter((issue) => ids.includes(issue.id)) }
    : outcome
}

const fakeIntakeIssuesSchema = z.array(
  z.object({
    id: z.string(),
    metadata: z
      .object({ intake_request: z.string().min(1) })
      .optional()
      .catch(undefined),
  }),
)

/** `readBeadsIntakeRequest` の疑似セッション版。 */
export async function readFakeBeadsIntakeRequest(
  cwd: string,
  beadsId: string,
): Promise<string | undefined> {
  try {
    const issues = fakeIntakeIssuesSchema.parse(
      JSON.parse(await readFile(join(cwd, FAKE_BEADS_ISSUES_PATH), "utf8")),
    )
    return issues.find((issue) => issue.id === beadsId)?.metadata?.intake_request
  } catch {
    // 偽の記録ファイルが読めないことは依頼の文が無いことにする
    return undefined
  }
}

/** 課題のファイルがあれば `.beads` があるものとする。変化の印は持たない（読み元は見回りのたびにファイルを読み直す）。 */
export function createFakeBeadsStampReader(cwd: string): () => Promise<BeadsStamp> {
  return async () => {
    try {
      await access(join(cwd, FAKE_BEADS_ISSUES_PATH))
      return { kind: "present", stamp: undefined }
    } catch {
      // 記録ファイルが無いことは missing の応答にする
      return { kind: "missing" }
    }
  }
}
