import { describe, expect, it } from "vitest"

import { commentLineIndexes } from "./comment-line.ts"
import { lintedFiles } from "./linted-file.ts"

// コメントに特定の日付を書かない（`docs/coding-standards.md`「コメント」の表。「いつ決まったか・
// 誰が言ったか（特定の日付・「〜の指摘」「ユーザーの決定」）」は禁止で、理由（Why / Why not）は
// 残す。日付つきの記録は `docs/architecture.md` と `docs/history/` が持つ）。`oxlint` と同じ
// `src` `test` `scripts` を見る（`package.json` の `lint`。`docs/` `.tw/` は対象外——
// ドキュメントは日付つきの記録を持つのが正しい）。
//
// コメント行は `commentLineIndexes` で拾う（`.css` の `/* */` も含む）。行の途中で開くブロック
// コメントと、行の途中にある `//` は拾わない。`test/` のフィクスチャに出てくる `date` フィールドの
// ようなテストデータの日付は、コメント行でないのでこれで自然に除外される。
// 見本のパス（`docs/history/mockup/…`）はディレクトリ名に日付を持つので、パスだけを除いて見る。
const COMMENTED_EXTENSIONS = [".ts", ".tsx", ".css"] as const satisfies readonly string[]
const MOCKUP_PATH = /docs\/history\/mockup\/[\w./-]*/g
const SPECIFIC_DATE = /\d{4}-\d{2}-\d{2}/

describe("コメント中の日付", () => {
  it("src / test / scripts の *.ts / *.tsx / *.css で、コメント行が見本のパスの外に特定の日付（YYYY-MM-DD）を含まない", () => {
    const offenders = offendingCommentLines(COMMENTED_EXTENSIONS, (line) =>
      SPECIFIC_DATE.test(line.replace(MOCKUP_PATH, "")),
    )

    expect(offenders.join("\n")).toBe("")
  })
})

function offendingCommentLines(
  extensions: readonly string[],
  isOffending: (line: string) => boolean,
): readonly string[] {
  return lintedFiles(extensions).flatMap(({ path, lines }) =>
    commentLineIndexes(lines)
      .filter((index) => isOffending(lines[index] ?? ""))
      .map((index) => `${path}:${index + 1}`),
  )
}
