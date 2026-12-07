// 登録簿の生成の文書を、並びの順に書き直す（`pnpm run format` が打つ）。

import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { REPOSITORY_ROOT } from "../shared/repository-root.ts"
import { GENERATED_DOCUMENTS, isFresh } from "./generated-document.ts"

for (const generated of GENERATED_DOCUMENTS) {
  for (const { path, rewrite } of generated.targets(REPOSITORY_ROOT)) {
    const fullPath = join(REPOSITORY_ROOT, path)
    const text = readFileSync(fullPath, "utf8")
    const rewritten = rewrite(text)
    if (!isFresh(text, rewritten)) {
      writeFileSync(fullPath, rewritten)
    }
  }
}
