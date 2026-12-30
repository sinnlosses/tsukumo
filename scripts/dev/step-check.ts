// `tw step` のフェーズの検査（`.tw/config.toml` の `step_check`）。
// token-limit・typecheck・lint・build と、変えたコードのファイルに関連する単体を順に打ち、落ちたフェーズで止まる。
// typecheck 以降は検証の錠を占有してから打ち、自分の優先度を下げて子へ継承させる。

import process from "node:process"

import { REPOSITORY_ROOT as ROOT } from "../shared/repository-root.ts"
import { collectChangedPaths, PRIMARY_BRANCH } from "./lib/changed-path-repository.ts"
import { runCommandsInOrder, spawnPnpmRun } from "./lib/ordered-command.ts"
import { planStepCheck } from "./lib/step-check-plan.ts"
import { DEFAULT_EXCLUSION_OPTIONS, verificationLockDirectory } from "./lib/verification-lock.ts"
import { lowerVerificationPriority } from "./lib/verification-priority.ts"

lowerVerificationPriority()
process.exitCode = await runCommandsInOrder(
  planStepCheck(collectChangedPaths(ROOT, PRIMARY_BRANCH)),
  (args) => spawnPnpmRun(ROOT, args),
  { directory: verificationLockDirectory(ROOT), options: DEFAULT_EXCLUSION_OPTIONS },
)
