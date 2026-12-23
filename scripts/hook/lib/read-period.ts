// 記録を読む開発用スクリプトの `--days N` を読む。正の整数でなければ stderr に出して終了コード 1 で止める。

import process from "node:process"

import { parseDaysOption } from "../../shared/days-option.ts"

export function readDays(args: readonly string[], defaultDays: number): number {
  const days = parseDaysOption(args, defaultDays)
  if (days === "invalid") {
    process.stderr.write("--days には正の整数を渡す\n")
    return process.exit(1)
  }
  return days
}
