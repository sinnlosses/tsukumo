// チェックアウトの根を、symlink を解いた実パスで読む。

import { realpathSync } from "node:fs"

import { bundledFilePath } from "../../adapter/bundled-path.ts"
import { worktreeRootsOf } from "../core/launch-kind.ts"

/** いま動いている tsukumo 自身のチェックアウトの根。 */
export function readOwnCheckoutRoot(): string {
  return realpathSync(bundledFilePath())
}

/** 本体のチェックアウトの根。`porcelain` は `git worktree list --porcelain -z` の出力。 */
export function readMainCheckoutRoot(porcelain: string): string | undefined {
  const [mainRoot] = worktreeRootsOf(porcelain)
  if (mainRoot === undefined) {
    return undefined
  }
  try {
    return realpathSync(mainRoot)
  } catch {
    // 登録だけが残って実体の無い根は、本体を読めないのと同じ
    return undefined
  }
}
