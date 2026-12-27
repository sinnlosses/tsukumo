import { sumBy } from "remeda"

/** 表示の幅（半角を 1、全角を 2 と数える。ASCII の外は全角とみなす）。 */
export function displayWidth(text: string): number {
  return sumBy([...text], (char) => ((char.codePointAt(0) ?? 0) > 0x7f ? 2 : 1))
}
