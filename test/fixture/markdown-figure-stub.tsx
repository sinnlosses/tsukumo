// happy-dom に canvas が無く、本物の図は札の手続きを持たず評価後の設定も DOM に出さないので、FigureFence だけを差し替える。
// 差し替える対象のモジュールは型でだけ import する（実行時に読むと、差し替えの中で差し替え後のモジュールを読むことになる）。

import { useImperativeHandle, type ComponentProps, type ReactElement } from "react"
import { vi } from "vitest"

import type * as MarkdownModule from "../../src/browser/features/report/markdown.tsx"
import type { ChartTooltipControl } from "../../src/browser/features/report/renderer/chart-tooltip.ts"

/** 差し替えた図が controlRef に登録する札の手続き。 */
export const stubFigureControl = {
  show: vi.fn<(index: number) => void>(),
  hide: vi.fn<() => void>(),
} satisfies ChartTooltipControl

/** 本物の公開面のまま FigureFence だけを差し替えた、レポートの Markdown の口のモジュール。`vi.mock` の factory から呼ぶ。 */
export async function markdownWithStubFigure(
  importOriginal: () => Promise<typeof MarkdownModule>,
): Promise<typeof MarkdownModule> {
  return { ...(await importOriginal()), FigureFence: StubFigureFence }
}

/** 札の手続きを controlRef に登録し、評価後の図の設定を `pre[data-figure-spec]` に字のまま出す。 */
function StubFigureFence(props: ComponentProps<typeof MarkdownModule.FigureFence>): ReactElement {
  useImperativeHandle(props.controlRef, () => stubFigureControl)
  return <pre data-figure-spec="">{props.spec}</pre>
}
