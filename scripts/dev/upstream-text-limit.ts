// tsukumo が上流の文面に課す語彙と字数の上限を、上流の根の版で測る。
// 使い方: node scripts/dev/upstream-text-limit.ts [<上流の根>]（既定は vendor/tsukumo-plugins）
// 語彙が上限を超えたら文面を出して終了コード 1。字数の超過は OVER の行を出すだけで終了コード 0。
// ファイルを書かず、tw も起こさない。

import { join, resolve } from "node:path"
import process from "node:process"

import { SUBMODULE_PREFIX } from "../../test/document/vocabulary-count.ts"
import { REPOSITORY_ROOT } from "../shared/repository-root.ts"
import { formatMeasurement } from "./lib/budget-review.ts"
import {
  upstreamBudgetMeasurements,
  upstreamVocabularyOverLimits,
} from "./lib/upstream-text-limit.ts"

const [upstreamArgument] = process.argv.slice(2)
const upstreamRoot =
  upstreamArgument === undefined
    ? join(REPOSITORY_ROOT, SUBMODULE_PREFIX)
    : resolve(upstreamArgument)

for (const measurement of upstreamBudgetMeasurements(upstreamRoot)) {
  if (measurement.current > measurement.limit) {
    process.stdout.write(`OVER\t${formatMeasurement(measurement)}\n`)
  }
}

const overLimits = upstreamVocabularyOverLimits(upstreamRoot)
if (overLimits.length > 0) {
  process.stderr.write(`${overLimits.join("\n")}\n`)
  process.exitCode = 1
}
