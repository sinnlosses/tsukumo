// `pnpm run test:e2e:update` の入口。E2E の期待値（`test/e2e/expected/`）を撮り直す。
// 既定は `pnpm run check` と同じ選び方（`selectE2eFiles`）で選んだ E2E のファイルだけを撮り直す。
// 撮り直しは検証の錠を占有してから打ち、自分の優先度を下げて子へ継承させる。

import process from "node:process"

import { REPOSITORY_ROOT as ROOT } from "../shared/repository-root.ts"
import { collectChangedPaths, PRIMARY_BRANCH } from "./lib/changed-path-repository.ts"
import { E2E_FULL_ENVIRONMENT } from "./lib/e2e-full-guard.ts"
import { readE2eSelection } from "./lib/e2e-selection-repository.ts"
import { describeE2eSelection } from "./lib/e2e-selection.ts"
import { type E2eUpdateArgument, readE2eUpdateArgument } from "./lib/e2e-update-argument.ts"
import { runCommandsInOrder, spawnPnpmRun } from "./lib/ordered-command.ts"
import { DEFAULT_EXCLUSION_OPTIONS, verificationLockDirectory } from "./lib/verification-lock.ts"
import { lowerVerificationPriority } from "./lib/verification-priority.ts"

/** 撮り直す E2E のファイル。`all` は全件、`none` は撮り直すものが無い。 */
type UpdateTarget =
  | { readonly kind: "all" }
  | { readonly kind: "none" }
  | { readonly kind: "files"; readonly files: readonly string[] }

const E2E_UPDATE_USAGE = `使い方:
  node scripts/dev/e2e-update.ts                              # 変えたファイルから選んだ E2E だけ
  node scripts/dev/e2e-update.ts --full                       # 全件
  node scripts/dev/e2e-update.ts test/e2e/<シナリオ>.test.ts  # 渡したファイルだけ
`

const argument = readE2eUpdateArgument(process.argv.slice(2))

if (argument.kind === "help") {
  process.stderr.write(E2E_UPDATE_USAGE)
  process.exitCode = 2
} else if (argument.kind === "unknown") {
  process.stderr.write(`未知の引数: ${argument.flags.join(" ")}\n${E2E_UPDATE_USAGE}`)
  process.exitCode = 2
} else {
  const target = await chooseTarget(argument)
  if (target.kind !== "none") {
    const files = target.kind === "files" ? target.files : []
    const env = {
      ...process.env,
      ...(namesTestFiles(argument) ? {} : E2E_FULL_ENVIRONMENT),
      E2E_UPDATE: "1",
    }
    lowerVerificationPriority()
    process.exitCode = await runCommandsInOrder(
      [{ args: ["test:e2e", ...files], exclusive: true }],
      (args) => spawnPnpmRun(ROOT, args, env),
      { directory: verificationLockDirectory(ROOT), options: DEFAULT_EXCLUSION_OPTIONS },
    )
  }
}

async function chooseTarget(
  chosen: Exclude<E2eUpdateArgument, { kind: "help" } | { kind: "unknown" }>,
): Promise<UpdateTarget> {
  if (chosen.kind === "full") {
    return { kind: "all" }
  }
  if (chosen.kind === "files") {
    return { kind: "files", files: chosen.files }
  }
  const changedPaths = collectChangedPaths(ROOT, PRIMARY_BRANCH)
  const { selection, total } = readE2eSelection(ROOT, changedPaths)
  process.stdout.write(`${describeE2eSelection(selection, total)}\n`)
  if (selection.kind === "all") {
    return { kind: "all" }
  }
  return selection.files.length === 0 ? { kind: "none" } : { kind: "files", files: selection.files }
}

/** 撮り直すテストのファイルを名指した呼び出しか。名指しは全件の門を通らず、E2E の回数にも数えない。 */
function namesTestFiles(read: E2eUpdateArgument): boolean {
  return read.kind === "files" && read.files.every((file) => file.endsWith(".test.ts"))
}
