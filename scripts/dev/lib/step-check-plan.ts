// `tw step` のフェーズの検査が打つコマンドの並びを、変えたファイルから決める、という概念1つを持つ。

import { isCodePath, RELATED_FLAG, WITHOUT_UNUSED_EXPORT_FLAG } from "./check-stage.ts"
import type { OrderedCommand } from "./ordered-command.ts"

/**
 * 変えたコードのファイルが無ければ、単体のフェーズは打たない。
 * `tw step` は最後でないフェーズにだけ打たれ、使い手が後のフェーズにある export を unused-export で落とさないよう外す。
 * 単体の実行には React Compiler が掛からないので、組み立ての失敗は `build` で確かめる。
 */
export function planStepCheck(changedPaths: readonly string[]): readonly OrderedCommand[] {
  const codePaths = changedPaths.filter(isCodePath)
  return [
    { args: ["token-limit"], exclusive: false },
    { args: ["typecheck"], exclusive: true },
    { args: ["lint"], exclusive: true },
    { args: ["build"], exclusive: true },
    ...(codePaths.length > 0
      ? [
          {
            args: ["test", RELATED_FLAG, WITHOUT_UNUSED_EXPORT_FLAG, ...codePaths],
            exclusive: true,
          },
        ]
      : []),
  ]
}
