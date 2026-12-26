// ターンごとのセリフ。確定した記録（`SessionRecord`）から、そのターンの吹き出しと表情を引き直す。
// 留めた行（ターンの番号と位置）を引く先はどのターンもこれ。
// 今のターンの吹き出しは `SessionState.speeches` / `speechExpression` が持つ（`request` で空に戻るなどの規則が乗っていて、記録から素直には導けない）。

import type { Expression } from "../character-pack/expression.ts"
import type { RecordTime, SessionRecord } from "./session-record.ts"
import { splitIntoTurns, turnIdOf } from "./turn.ts"

/** `speak` で来た1件のセリフと、そのときの表情。流れの行を押して遡る先の材料になる。 */
export type Speech = {
  readonly text: string
  readonly expression: Expression
  /** 言った時刻（記録の `time` と同じ値）。 */
  readonly time: RecordTime
}

/** ターンの吹き出しに出した1件。`source` は `speak` のセリフ（`speak`）か、出し始めた反応（`reaction`）か。 */
export type TurnLine = Speech & { readonly source: "speak" | "reaction" }

/** 1ターン分のセリフ。`id` は `mainViewTurns` が振る通し番号と同じ（タブの選択からそのまま引ける）。 */
export type TurnSpeech = {
  readonly id: number
  /** そのターンの依頼の文面。依頼より前に届いたセリフのまとまりは依頼を持たないので undefined。 */
  readonly request?: string
  /**
   * そのターンのセリフと、吹き出しに出し始めた反応（古い→新しいの順）。1件も無いターンは空配列。
   * 表情ごと持つのは、セリフを押して立ち絵を遡らせるため。
   */
  readonly speeches: readonly TurnLine[]
  /** `speeches` の最後の1件の表情（そのターンで最後に出していた顔）。1件も無ければ undefined。 */
  readonly expression?: Expression
}

/**
 * 記録をターンへ分け（{@link splitIntoTurns}）、ターンごとのセリフを返す。
 * 昇順（古い→新しい）で返し、セリフが1件も無いターンも空のまま並べる（タブの番号から引けるようにするため）。
 * 通し番号は記録が持っているものをそのまま使う（`request` の `turnId`。数え方を書き写さない）。
 *
 * 記録の配列ごとに1回だけ畳む。
 */
export function turnSpeeches(records: readonly SessionRecord[]): readonly TurnSpeech[] {
  const remembered = TURN_SPEECHES_BY_RECORDS.get(records)
  if (remembered !== undefined) {
    return remembered
  }
  const speeches = speechesOfTurns(records)
  TURN_SPEECHES_BY_RECORDS.set(records, speeches)
  return speeches
}

const TURN_SPEECHES_BY_RECORDS = new WeakMap<readonly SessionRecord[], readonly TurnSpeech[]>()

/** 最新のセリフ。今のターンの吹き出しの最後で、無ければ記録をさかのぼって最後に出した1件。1件も無ければ undefined。 */
export function latestSpeechOf({
  speeches,
  records,
}: {
  readonly speeches: readonly { readonly text: string }[]
  readonly records: readonly SessionRecord[]
}): string | undefined {
  return (
    speeches.at(-1)?.text ??
    turnSpeeches(records)
      .findLast((turn) => turn.speeches.length > 0)
      ?.speeches.at(-1)?.text
  )
}

function speechesOfTurns(records: readonly SessionRecord[]): readonly TurnSpeech[] {
  return (
    splitIntoTurns(records)
      // 依頼より前に届いた記録のまとまりは、セリフが1件も無ければ落とすので、引く先の無い空のまとまりは残らない。
      .filter((turn) => turn.kind !== "pre-request" || turn.records.some(isSpokenRecord))
      .map((turn): TurnSpeech => {
        const speeches = turn.records.filter(isSpokenRecord)
        return {
          id: turnIdOf(turn),
          request: turn.kind === "pre-request" ? undefined : turn.request.text,
          speeches: speeches.map((speech) => ({
            text: speech.text,
            expression: speech.expression,
            time: speech.time,
            source: speech.kind === "speech" ? "speak" : "reaction",
          })),
          expression: speeches.at(-1)?.expression,
        }
      })
  )
}

/** 吹き出しに出した記録（`speak` のセリフと、出し始めた反応）。 */
function isSpokenRecord(
  record: SessionRecord,
): record is Extract<SessionRecord, { readonly kind: "speech" | "reaction" }> {
  return record.kind === "speech" || record.kind === "reaction"
}
