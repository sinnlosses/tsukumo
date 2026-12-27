// 渡すファイルだけを入れた、親の無いコミット1つのブランチを作る。
// git のオブジェクトと参照だけを書き、作業ツリーと index は変えない。`git` だけを呼ぶ。

import { execFileSync } from "node:child_process"

import { queryGit } from "../../shared/git-query.ts"

export type HandoffFile = { readonly name: string; readonly content: string }

/** `differs` は、同じ名前のブランチに違う中身があり、書かなかったとき。 */
type HandoffWriteResult = "written" | "unchanged" | "differs"

export function writeHandoffBranch(
  root: string,
  handoff: {
    readonly branch: string
    readonly files: readonly HandoffFile[]
    readonly message: string
    readonly overwrite: boolean
  },
): HandoffWriteResult {
  const entries = handoff.files.map(({ name, content }) => {
    const blob = writeGit(root, ["hash-object", "-w", "--stdin"], content)
    return `100644 blob ${blob}\t${name}\n`
  })
  const tree = writeGit(root, ["mktree"], entries.join(""))
  const reference = `refs/heads/${handoff.branch}`
  const existing = queryGit(root, ["rev-parse", "--verify", "--quiet", `${reference}^{tree}`])
  if (existing?.trim() === tree) return "unchanged"
  if (existing !== undefined && !handoff.overwrite) return "differs"

  const commit = writeGit(root, ["commit-tree", tree, "-m", handoff.message], "")
  writeGit(root, ["update-ref", reference, commit], "")
  return "written"
}

function writeGit(root: string, args: readonly string[], input: string): string {
  return execFileSync("git", [...args], { cwd: root, encoding: "utf8", input }).trim()
}
