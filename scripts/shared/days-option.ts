// 記録を集計するスクリプトの引数 `--days <n>`（直近何日を読むか）。
import { parseArgs } from "node:util"

import { positiveIntegerArgument } from "./positive-integer-argument.ts"

/** `--days` の値の欄。無ければ `defaultDays`、正の整数でなければ検証の失敗。ほかの引数と同じ `parseArgs` で受ける側が schema に並べる。 */
export function daysOptionField(defaultDays: number) {
  return positiveIntegerArgument.default(defaultDays)
}

/** 引数が `--days <n>` だけのコマンドラインを読む。無ければ `defaultDays`、崩れていれば `"invalid"`。 */
export function parseDaysOption(argv: readonly string[], defaultDays: number): number | "invalid" {
  try {
    const { values } = parseArgs({
      args: [...argv],
      strict: true,
      options: { days: { type: "string" } },
    })
    const parsed = daysOptionField(defaultDays).safeParse(values.days)
    return parsed.success ? parsed.data : "invalid"
  } catch {
    return "invalid"
  }
}
