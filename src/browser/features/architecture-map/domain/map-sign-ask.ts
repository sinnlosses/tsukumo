// 「兆候について聞く」で入力欄へ足す下書き1行。モジュールの ID と表示名はバッジが運ぶので本文には書かない。
// 入れるのは兆候の種類・根拠の数・対処の類型だけ。

import type { MapViewBox } from "../../../../shared/architecture-map/map-view.ts"
import { remedyLabelOf, signKindLabelOf } from "./map-sign-label.ts"

export function signAskDraftOf(box: MapViewBox): string {
  const kinds = Object.entries(box.signCount?.byKind ?? {})
    .map(([kind, n]) => `${signKindLabelOf(kind)} ${String(n)}件`)
    .join("・")
  const remedies = [...new Set((box.signs ?? []).flatMap((sign) => sign.remedies))]
    .map(remedyLabelOf)
    .join("・")
  const remedyNote = remedies === "" ? "" : `（対処: ${remedies}）`
  return `${kinds}${remedyNote}について聞きたい`
}
