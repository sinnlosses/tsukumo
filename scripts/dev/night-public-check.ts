// 夜間のクラウドが push と PR の作成の前に、公開される文に環境変数の値とホームの絶対パスが無いかを照合する。
// 手順の正典は docs/workflow/night-cloud.md「公開する内容の検査」。出力には値も一致した行も含めない。

import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { basename } from "node:path"
import process from "node:process"
import { parseArgs } from "node:util"

import { userHomeDir } from "../../src/server/adapter/tsukumo-home.ts"
import { queryGit } from "../shared/git-query.ts"

const HELP = `公開する内容に、環境変数の値とホームの絶対パスが無いかを照合する。

  node scripts/dev/night-public-check.ts <基点> [--text-file <パス>]…

  <基点>       ここから HEAD までのコミットの追加した行と本文を読む
  --text-file  一緒に照合するファイル（PR の本文・停止の記録）

該当があれば「場所<タブ>種類」を1行ずつ出して、終了コード 1 で終わる。`

/** これより短い値は、ふつうの語と区別できないので照合しない。 */
const MINIMUM_VALUE_LENGTH = 16
const HOME_KIND = "ホームのパス"
const MAXIMUM_GIT_OUTPUT_BYTES = 512 * 1024 * 1024
const FIELD_SEPARATOR = "\u001F"

type PublishedText = { readonly place: string; readonly text: string }

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  strict: true,
  allowPositionals: true,
  options: {
    "text-file": { type: "string", multiple: true, default: [] },
    help: { type: "boolean", default: false },
  },
})

if (values.help) {
  process.stdout.write(`${HELP}\n`)
} else {
  check(positionals, values["text-file"])
}

function check([base, ...rest]: readonly string[], textFiles: readonly string[]): void {
  const root = process.cwd()
  if (
    base === undefined ||
    rest.length > 0 ||
    queryGit(root, ["rev-parse", "--verify", "--quiet", `${base}^{commit}`]) === undefined
  ) {
    process.stderr.write("基点を1つ、読めるコミットで指定する。\n")
    process.exitCode = 1
    return
  }

  const texts = [
    ...readCommits(root, base),
    // 置き場の絶対パスはホームを含みうるので、場所にはファイル名だけを出す。
    ...textFiles.map((path) => ({ place: basename(path), text: readFileSync(path, "utf8") })),
  ]
  const findings = new Set(
    texts.flatMap(({ place, text }) => findKinds(text).map((kind) => `${place}\t${kind}`)),
  )
  if (findings.size === 0) return
  process.stdout.write(`${[...findings].join("\n")}\n`)
  process.exitCode = 1
}

/** 後のコミットで消した行も公開されるので、両端の差分でなくコミットごとに読む。 */
function readCommits(root: string, base: string): PublishedText[] {
  return readGit(root, ["log", "--format=%H%x1F%h", `${base}..HEAD`])
    .split("\n")
    .filter((line) => line !== "")
    .flatMap((line) => {
      const [sha = "", shortSha = ""] = line.split(FIELD_SEPARATOR)
      return [
        { place: shortSha, text: readGit(root, ["show", "--no-patch", "--format=%B", sha]) },
        ...readAddedLines(root, sha),
      ]
    })
}

/** 複数行の値も見つかるように、ファイルごとの追加した行を改行でつなぐ。 */
function readAddedLines(root: string, sha: string): PublishedText[] {
  const patch = readGit(root, [
    "-c",
    "core.quotePath=false",
    "show",
    "--format=",
    "--patch",
    "--text",
    "--unified=0",
    "--no-color",
    "--no-ext-diff",
    "--no-textconv",
    "--diff-merges=first-parent",
    "--src-prefix=a/",
    "--dst-prefix=b/",
    sha,
  ])
  const added = new Map<string, string[]>()
  let file = ""
  let inHeader = true
  for (const line of patch.split("\n")) {
    if (line.startsWith("diff --git ")) {
      inHeader = true
    } else if (line.startsWith("@@")) {
      inHeader = false
    } else if (inHeader && line.startsWith("+++ ")) {
      file = line.slice("+++ ".length).replace(/^b\//, "").replace(/\t$/, "")
    } else if (!inHeader && line.startsWith("+")) {
      const lines = added.get(file) ?? []
      lines.push(line.slice(1))
      added.set(file, lines)
    }
  }
  return [...added].map(([place, lines]) => ({ place, text: lines.join("\n") }))
}

/** `text` に含まれるものの種類（環境変数の名前か「ホームのパス」）。 */
function findKinds(text: string): string[] {
  const variables = Object.entries(process.env).flatMap(([name, value]) =>
    value !== undefined && value.length >= MINIMUM_VALUE_LENGTH && text.includes(value)
      ? [name]
      : [],
  )
  // クラウドのホームは `/root` と短いので、前後に名前の続く別のパス（`src/root` のような並び）は数えない。
  const home = new RegExp(`(?<![\\w.-])${RegExp.escape(userHomeDir())}(?![\\w-])`)
  return home.test(text) ? [...variables, HOME_KIND] : variables
}

function readGit(root: string, args: readonly string[]): string {
  return execFileSync("git", [...args], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: MAXIMUM_GIT_OUTPUT_BYTES,
  })
}
