// ブラウザ側（`src/browser/`）を対象（`UI_TARGETS` の部屋とハブ）ごとに組み立てて、それぞれの出し先に置く。
// 起動時ではなくここで作る（起動は `readUiBundle` が成果物を読むだけ）。
//
// 打つのは `pnpm install` のあとに1回と、`src/browser/` を直したあと。`pnpm run dev` の開発サーバは
// `dist/browser/` を書き換えないので、開発中に直したぶんを次の起動に乗せるにも打つ。成果物は
// `.gitignore` してあるので、リポジトリを取り直したときにも1回要る。
//
// 使い方: pnpm run build

import { join } from "node:path"
import process from "node:process"

import { keys } from "remeda"

import { buildUiBundle, builtUiDir } from "../../src/server/view-server/adapter/build/bundle.ts"
import { UI_TARGETS, type UiTarget } from "../../src/server/view-server/adapter/build/ui-target.ts"
import { REPOSITORY_ROOT } from "../shared/repository-root.ts"
import { isBuiltUiCurrent, recordBuildInputs } from "./lib/build-ui-skip.ts"
import { stripCssCommentInFile } from "./lib/strip-css-comment.ts"

for (const target of keys(UI_TARGETS)) {
  await buildTarget(target)
}

async function buildTarget(target: UiTarget): Promise<void> {
  const builtDir = builtUiDir(target)
  if (await isBuiltUiCurrent(target, builtDir, REPOSITORY_ROOT)) {
    process.stdout.write(`UI（${target}）は前回と同じ入力なので組み立てを飛ばした\n`)
    return
  }

  process.stdout.write(`Building UI (${target})... `)
  const started = performance.now()
  const result = await buildUiBundle(target, builtDir)
  if (result.kind === "failed") {
    process.stdout.write("failed\n")
    process.stderr.write(`ブラウザ側を組み立てられない\n${result.reason}\n`)
    process.exit(1)
  }

  await stripCssCommentInFile(join(builtDir, UI_TARGETS[target].style))
  await recordBuildInputs(builtDir, REPOSITORY_ROOT)
  const seconds = ((performance.now() - started) / 1000).toFixed(1)
  process.stdout.write(`done (${seconds}s)\n`)
}
