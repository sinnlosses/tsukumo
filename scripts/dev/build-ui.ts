// ブラウザ側（`src/browser/`）を組み立てて、出し先に置く。
// 起動時ではなくここで作る（起動は `readUiBundle` が成果物を読むだけ）。
//
// 打つのは `pnpm install` のあとに1回と、`src/browser/` を直したあと。`pnpm run dev` の開発サーバは
// `dist/browser/` を書き換えないので、開発中に直したぶんを次の起動に乗せるにも打つ。成果物は
// `.gitignore` してあるので、リポジトリを取り直したときにも1回要る。
//
// 使い方: pnpm run build

import { join } from "node:path"
import process from "node:process"

import { buildUiBundle, builtUiDir } from "../../src/server/view-server/adapter/build/bundle.ts"
import { UI_TARGET } from "../../src/server/view-server/adapter/build/ui-target.ts"
import { REPOSITORY_ROOT } from "../shared/repository-root.ts"
import { isBuiltUiCurrent, recordBuildInputs } from "./lib/build-ui-skip.ts"
import { stripCssCommentInFile } from "./lib/strip-css-comment.ts"

await build()

async function build(): Promise<void> {
  const builtDir = builtUiDir()
  if (await isBuiltUiCurrent(builtDir, REPOSITORY_ROOT)) {
    process.stdout.write("UI は前回と同じ入力なので組み立てを飛ばした\n")
    return
  }

  process.stdout.write("Building UI... ")
  const started = performance.now()
  const result = await buildUiBundle(builtDir)
  if (result.kind === "failed") {
    process.stdout.write("failed\n")
    process.stderr.write(`ブラウザ側を組み立てられない\n${result.reason}\n`)
    process.exit(1)
  }

  await stripCssCommentInFile(join(builtDir, UI_TARGET.style))
  await recordBuildInputs(builtDir, REPOSITORY_ROOT)
  const seconds = ((performance.now() - started) / 1000).toFixed(1)
  process.stdout.write(`done (${seconds}s)\n`)
}
