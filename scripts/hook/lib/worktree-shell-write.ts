// 作業ツリーの中のファイルへ Bash のコマンドで書き込むことを止める判定。何が書き込みに当たるかは `findDeniedBashRule`。

import { isAbsolute } from "node:path"
import process from "node:process"

import type { BashDenial } from "./bash-denial.ts"
import type { BashHookCall } from "./bash-hook-call.ts"
import { findDeniedBashRule } from "./shell-write-rule.ts"

const INSTEAD_OF_SCRIPT = `Python・node のコードで書き換える代わりに、1ファイルなら Edit ツール（複数箇所は replace_all）か Write ツール、複数ファイルの同じ置換・テンプレートからの生成なら \`node scripts/dev/rewrite-file.ts replace|expand\` を使う。`
const INSTEAD_OF_IN_PLACE = `\`sed -i\`・\`perl -i\` の代わりに、Edit ツール（複数箇所は replace_all）で書き換える。複数ファイルの同じ置換は \`node scripts/dev/rewrite-file.ts replace\`。`
const INSTEAD_OF_REDIRECT = `リダイレクト（\`>\`・\`>>\`）や \`tee\` の代わりに、Write ツールで書く（追記は Edit ツール）。テンプレートから複数ファイルを作るなら \`node scripts/dev/rewrite-file.ts expand\`。`
const INSTEAD_OF_COPY = `\`cp\` / \`mv\` で置く代わりに、Write ツールで作業ツリーのパスへ書く。複数ファイルを作るなら \`node scripts/dev/rewrite-file.ts expand\`。`

const FIRST_LINES: Readonly<Record<string, string>> = {
  "python-write": INSTEAD_OF_SCRIPT,
  "node-write": INSTEAD_OF_SCRIPT,
  "sed-in-place": INSTEAD_OF_IN_PLACE,
  "perl-in-place": INSTEAD_OF_IN_PLACE,
  "redirect-write": INSTEAD_OF_REDIRECT,
  "tee-write": INSTEAD_OF_REDIRECT,
  "copy-write": INSTEAD_OF_COPY,
}

const GENERIC_FIRST_LINE = `書き換えは Edit ツール（複数箇所は replace_all）か Write ツールで行う。複数ファイルなら \`node scripts/dev/rewrite-file.ts replace|expand\`。`

const REFUSAL = `作業ツリー（CLAUDE_PROJECT_DIR）の中のファイルを Bash のコマンドで書き換えない。
止める形: \`sed -i\`・\`perl -i\`、リダイレクト（\`>\`・\`>>\`）と \`tee\` での書き込み、作業ツリーの外からの \`cp\` / \`mv\`、Python・node のコードやスクリプトでの書き込み。
書き先が作業ツリーの外のパス（別のリポジトリ・\`/tmp\`）と決まるものは止めない。
書き先が変数やコマンド置換で決まるものは、展開しないと分からないので作業ツリーの中への書き込みとみなして止める。書き先を絶対パスで書けば通る。
作業ツリーの外から画像（\`.png\`・\`.jpg\`・\`.gif\`・\`.webp\`・\`.avif\`・\`.ico\`）を \`cp\` / \`mv\` で置くのは止めない。
ファイルの書き換えは Edit ツール（複数箇所なら replace_all）か Write ツールで行うこと。
作業ツリーの外で組み立てた内容も、Write ツールで作業ツリーのパスへ書く（Bash で書き戻さない）。
\`tw edit --body-file\` に渡す下書きは、作業ツリーの外のパス（\`/tmp/<名前>/plan.md\`）に Write ツールで書いて \`--body-file /tmp/<名前>/plan.md\` で渡すか、\`--body-file -\` へ heredoc を渡す。作業ツリーの中のパスには書かない。
複数ファイルへ同じ語の置換をかける・テンプレートから複数ファイルを作るときは \`node scripts/dev/rewrite-file.ts --help\`（\`replace\`・\`expand\`）を使う。
別の git 作業ツリーにある Python スクリプトは、その作業ツリーへ \`cd\` してから走らせる（\`cd <作業ツリー> && python3 x.py\`）。
読むだけなら \`sed -n '1,5p' <file>\` は使える。生成物は \`pnpm run format\`・\`pnpm run build\` などプロジェクトのコマンドで作り直す。`

/** 作業ツリーへのシェルでの書き込みなら拒否を返す。記録の hook 名は集計の継続のため `deny-sed-in-place` のまま。 */
export function findWorktreeShellWriteDenial(
  call: BashHookCall,
  workRoot?: string,
): BashDenial | undefined {
  const rule = findDeniedBashRule(call.command, call.cwd, workRoot)
  return rule === undefined
    ? undefined
    : { hook: "deny-sed-in-place", rule, refusal: `${firstLineFor(rule)}\n${REFUSAL}` }
}

/** 作業ツリーの根。`CLAUDE_PROJECT_DIR`、無ければ hook の入力の `cwd`。絶対パスでなければ `undefined`。 */
export function readWorkRoot(call: BashHookCall): string | undefined {
  const candidate = process.env["CLAUDE_PROJECT_DIR"] || call.cwd
  return candidate !== undefined && isAbsolute(candidate) ? candidate : undefined
}

function firstLineFor(rule: string): string {
  return FIRST_LINES[rule.replace(/-unresolved$/, "")] ?? GENERIC_FIRST_LINE
}
