// 塊の種類と `report` の欄をまたいで共有する欄の形と、読み取り専用の型。

import { z } from "zod"

export const inlineText = z.string()

/**
 * 省いてよい欄。省いたら `fallback` として読む。
 * `.default()` と違い、transform を挟むので入力側の JSON Schema（`tools/list`）に既定値を出さない。
 */
export function omittable<S extends z.ZodType>(schema: S, fallback: z.output<S>) {
  return schema.optional().transform((value) => value ?? fallback)
}

/** 空でない文字列。`.min(1)` と違い、JSON Schema に `minLength` を出さない。 */
export function nonEmpty(schema: z.ZodString) {
  return schema.refine((text) => text.length > 0, {
    message: "Too small: expected string to have >=1 characters",
  })
}

/** 表の状態のセル・選択肢の比較の値・確認済みの場面の結果が共有する、状態の 3 値。 */
export const REPORT_CELL_STATUSES = ["ok", "warn", "ng"] as const

/** 区別の色の字。系列色の 1〜5 に当たり、状態は言わない。 */
export const REPORT_TONES = ["a", "b", "c", "d", "e"] as const

export type ReportTone = (typeof REPORT_TONES)[number]

/**
 * 色の字と、その意味の語の凡例。同じ id の別の object を作らず、この object を共有する。
 * 別の object に同じ id を付けると `z.toJSONSchema` が `Duplicate schema id` で例外を投げる。
 */
export const toneLegendSchema = z
  .array(z.object({ tone: z.enum(REPORT_TONES), label: inlineText }))
  .meta({ id: "ToneLegend" })

/** 0 より大きい数。`.positive()` と違い、JSON Schema に `exclusiveMinimum` を出さない。 */
export const positiveNumber = z
  .number()
  .refine((value) => value > 0, { message: "Too small: expected number to be >0" })

// 畳むときの見出し。説明は `REPORT_SECTIONS_DESCRIPTION` に1回だけ書く
// （ここに `.describe` を足すと塊の数だけ繰り返されて JSON Schema が膨らむ）。
export const fold = omittable(z.string(), "")

// 塊の欄外注（欄外注の列に置く1行）。説明は `fold` と同じく `REPORT_SECTIONS_DESCRIPTION` に1回だけ書く。
export const aside = omittable(z.string(), "")

/**
 * 配列を読み取り専用の型に畳む。`z.array(...).readonly()` は JSON Schema に `readOnly: true` を
 * 出す（`tool` に渡す `report` の引数がこれで膨らむ）ので、型だけをここで付け直す。
 * 型引数に写す形なので、配列は読み取り専用の配列に、`z.tuple` の組は読み取り専用の組になる。
 */
export type DeepReadonly<T> = T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T
