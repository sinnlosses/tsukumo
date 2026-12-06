// `report` の検証結果の欄 `checks` の形。形の出どころはここだけ。

import { z } from "zod"

import { partCardNote } from "./part-card-note.ts"
import { REPORT_CHECK_STATUSES } from "./report-check-view.ts"

export const reportCheckSchema = z.object({
  status: z.enum(REPORT_CHECK_STATUSES),
  label: partCardNote(z.string(), "何で確かめたか（コマンド・テスト・手で見た場面）"),
  figure: partCardNote(
    z
      .string()
      .describe(
        "結果を単位つきの1つの数で（例: 2855 件）。label と並べて何の数か読めなければ空文字",
      ),
    "56 件中 1 件・ずれ 2px のように数だけを書き、「が通過」のような述語は付けない。" +
      "label の横に出るので、label と並べて何の数か読めるものだけ書く（「5体」「2コミット」のような数は空文字）。" +
      "「2849 / 56」のような割り算や分数に見える書き方はしない。行の右に描く",
  ),
  command: partCardNote(
    z.string(),
    "確かめるのに打った Bash のコマンドを、打った文字列のまま（tsukumo が同じターンの呼び出しと完全一致で突き合わせ、測った所要時間を添える）。コマンドでない確認は空文字",
  ),
  detail: partCardNote(
    z.string().describe("ng・unobserved は理由、blocked は前提を1文で。ok は空文字"),
    "ok の行には描かない。直した経緯や打ち直した回数は書かない",
  ),
  howToVerify: partCardNote(
    z.string(),
    "unobserved のとき必須。知らない人が繰り返せる確かめ方を1〜2文で（何を開いて・何をして・何が見えれば良いか）。ok・ng・blocked は空文字",
  ),
  supports: partCardNote(
    z.array(z.string()).optional(),
    "この行が裏づけるセクション（Section）の id の並び。裏づけるセクションが無ければ省く",
  ),
})

/** 検証の行。`supports` は書き手が省ける。記録から読み戻した行（`parseReportChecks`）は必ず並びで持つ。 */
export type ReportCheck = Omit<z.infer<typeof reportCheckSchema>, "supports"> & {
  readonly supports?: readonly string[]
}

/**
 * `figure`・`command`・`howToVerify`・`supports` を足す前の記録（transcript からの復元）も読めるように、欠けていたら空文字（`supports` は空の並び）に畳む。
 * 状態・ラベル・補足が崩れた呼び出しは handler に届く前に SDK が差し戻すので、ここで欠けるのは古い記録だけ。
 */
const storedReportCheckSchema = z.preprocess(
  readLegacyStatus,
  reportCheckSchema.extend({
    figure: z.string().catch(""),
    command: z.string().catch(""),
    howToVerify: z.string().catch(""),
    supports: z.array(z.string()).optional().catch(undefined),
  }),
)

/** `report` の引数の `checks` を取り出す。「無い」と形の崩れは空の配列に畳む。 */
export function parseReportChecks(value: unknown): readonly ReportCheck[] {
  const parsed = z.array(storedReportCheckSchema).safeParse(value)
  return parsed.success ? parsed.data : []
}

/** 状態が `unobserved` になる前の記録の `unverified` は、同じ意味の `unobserved` として読む。 */
function readLegacyStatus(value: unknown): unknown {
  return typeof value === "object" &&
    value !== null &&
    "status" in value &&
    value.status === "unverified"
    ? { ...value, status: "unobserved" }
    : value
}
