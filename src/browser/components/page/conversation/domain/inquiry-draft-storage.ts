// お伺いに対して組み立て中の答えを、答え待ちの ID ごとに `localStorage` に持つ（再読み込みのあとも選んだ印と何問目かを戻すため）。
// 端末ごとの保存で、サーバの状態には置かない。会話内容を含むので、この端末の外へは出さない。
// 保つのは何問目か・問ごとに選んだ選択肢の並びの位置・任せた印だけで、選択肢の字と入力欄に書いて記録した答えは保たない。
// 直近 `MAX_DRAFT_ASKS` 件を超えた古いほうを捨てる。読めない・壊れた値は空として扱う。

import { z } from "zod"

import { localPreference } from "../../../../utils/local-preference.ts"
import type { DraftAnswer } from "../stores/inquiry-draft.ts"

const MAX_DRAFT_ASKS = 5

/** 問の番号から、その問の選択肢のラベルの並び（保存した位置を字へ引き直す表）。 */
export type OptionLabelsOf = (questionIndex: number) => readonly string[]

type StoredInquiryDraft = {
  readonly pendingId: string
  readonly index: number
  readonly selections: readonly (readonly number[])[]
  readonly entrusted: readonly boolean[]
}

const storedSchema = z.object({
  pendingId: z.string(),
  index: z.number().int().nonnegative(),
  selections: z.array(z.array(z.number().int().nonnegative())),
  entrusted: z.array(z.boolean()),
})

// 壊れた要素だけを落とし、残りは読む。配列でない・JSON として壊れているときは空。
const preference = localPreference(
  "tsukumo-inquiry-draft:v1",
  z.array(z.unknown()).transform((items) =>
    items.flatMap((item): StoredInquiryDraft[] => {
      const parsed = storedSchema.safeParse(item)
      return parsed.success ? [parsed.data] : []
    }),
  ),
  [],
)

/** 何も選んでおらず先頭の問のままで任せてもいない答えは保存せず、あれば消す。 */
export function saveInquiryDraft(
  pendingId: string,
  answer: DraftAnswer,
  labelsOf: OptionLabelsOf,
): void {
  const selections = answer.selections.map((labels, questionIndex) => {
    const options = labelsOf(questionIndex)
    return labels.flatMap((label) => {
      const position = options.indexOf(label)
      return position < 0 ? [] : [position]
    })
  })
  const { entrusted } = answer
  if (
    answer.index === 0 &&
    selections.every((positions) => positions.length === 0) &&
    !entrusted.includes(true)
  ) {
    clearInquiryDraft(pendingId)
    return
  }
  const others = preference.load().filter((stored) => stored.pendingId !== pendingId)
  preference.save(
    [...others, { pendingId, index: answer.index, selections, entrusted }].slice(-MAX_DRAFT_ASKS),
  )
}

export function clearInquiryDraft(pendingId: string): void {
  const all = preference.load()
  const rest = all.filter((stored) => stored.pendingId !== pendingId)
  if (rest.length !== all.length) {
    preference.save(rest)
  }
}

/** 保存した答えを、選択肢の並びの位置から字へ引き直して返す。無ければ・並びの外の位置は捨てる。 */
export function loadInquiryDraft(pendingId: string, labelsOf: OptionLabelsOf): LoadedInquiryDraft {
  const found = preference.load().find((stored) => stored.pendingId === pendingId)
  if (found === undefined) {
    return { kind: "none" }
  }
  return {
    kind: "found",
    answer: {
      index: found.index,
      selections: found.selections.map((positions, questionIndex) => {
        const options = labelsOf(questionIndex)
        return positions.flatMap((position) => {
          const label = options[position]
          return label === undefined ? [] : [label]
        })
      }),
      writtenAnswers: [],
      entrusted: found.entrusted,
    },
  }
}

export type LoadedInquiryDraft =
  | { readonly kind: "none" }
  | { readonly kind: "found"; readonly answer: DraftAnswer }
