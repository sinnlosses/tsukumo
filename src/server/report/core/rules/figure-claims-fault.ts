// 主役の欄（`Report.figure`）に置いた `Claims` の、形では言えない規約の検査。主役に置けるのは全部の項目が問いを持つときだけ。

import { REPORT_COMPONENT_SCHEMAS } from "../../../../shared/report/a2ui-report-catalog.ts"
import { hasClaimQuestion } from "../../../../shared/report/report-block-prose.ts"

export type FigureClaimsFaultKind = "figure-claims-without-question"

/** 主役の欄に置いた `Claims` の部品の違反。形の崩れは入力の検査が持つので、parse に落ちたら違反なし。 */
export function figureClaimsFault(part: unknown): FigureClaimsFaultKind | undefined {
  const claims = REPORT_COMPONENT_SCHEMAS.Claims.safeParse(part)
  return claims.success && !claims.data.items.every(hasClaimQuestion)
    ? "figure-claims-without-question"
    : undefined
}
