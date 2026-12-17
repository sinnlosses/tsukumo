// 数のカードの `target`（目標の値）の、形では言えない規約の検査。以上か以下かは `better` が言うので、値には語を混ぜない。

import { isPlainObject } from "remeda"

import { UNIT_NUMBER_PATTERN } from "../../../../shared/report/report-unit-number.ts"

export type KeyFigureTargetFaultKind = "key-figure-target-with-words"

export type KeyFigureTargetFault = {
  readonly kind: KeyFigureTargetFaultKind
  readonly pointer: string
}

const DIRECTION_WORDS = /以上|以下|未満|超|まで|より/u

/** 部品（`index` 番目）の `keyFigures`（`Report`）・`items`（`Stats`）の `target` の違反。 */
export function keyFigureTargetFaults(
  part: Readonly<Record<string, unknown>>,
  index: number,
): readonly KeyFigureTargetFault[] {
  const slots =
    part.component === "Report"
      ? ([["keyFigures", part.keyFigures]] as const)
      : part.component === "Stats"
        ? ([["items", part.items]] as const)
        : []
  return slots.flatMap(([slot, entries]) =>
    Array.isArray(entries)
      ? entries.flatMap((entry: unknown, j) =>
          isPlainObject(entry) &&
          typeof entry.target === "string" &&
          entry.target !== "" &&
          !isPlainTarget(entry.target)
            ? [
                {
                  kind: "key-figure-target-with-words" as const,
                  pointer: `/components/${String(index)}/${slot}/${String(j)}/target`,
                },
              ]
            : [],
        )
      : [],
  )
}

/** `target` が「数＋単位」の形で、単位に方向の語が混じらないか。 */
function isPlainTarget(target: string): boolean {
  const trimmed = target.trim()
  return UNIT_NUMBER_PATTERN.test(trimmed) && !DIRECTION_WORDS.test(trimmed)
}
