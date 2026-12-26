// 指されたタスクの ID を見出しに含むスライドを引く。

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"

/** 根の子の並びのうち、見出しが `taskId` を含む最初の `Slide` の ID。ID は前後を区切って当て、番号の前方だけが同じ別の ID は拾わない。 */
export function openedSlideId(
  parts: ReadonlyMap<string, A2uiReportComponent>,
  componentIds: readonly string[],
  taskId: string,
): string | undefined {
  const escaped = taskId.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
  const word = new RegExp(`(?<![A-Za-z0-9-])${escaped}(?![A-Za-z0-9-])`, "u")
  return componentIds.find((id) => {
    const part = parts.get(id)
    return part?.component === "Slide" && word.test(part.heading)
  })
}
