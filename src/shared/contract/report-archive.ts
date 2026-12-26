// 保存した最終レポートの一覧・1件・削除の手続きの契約。読むのは `/rpc`、消すのは `/ws` のコマンド。
// 出力はサーバでは検証しない（`type` は型だけを運ぶ）。ファイルの形を確かめるのは保存先を読むところの1箇所。

import { oc, type } from "@orpc/contract"
import { z } from "zod"

import { commandBase } from "../command.ts"
import {
  type ArchivedReportListing,
  type ArchivedReportReading,
  reportArchiveIdSchema,
} from "../session/report-archive.ts"

const entryInputSchema = z.object({ id: reportArchiveIdSchema })

export const reportArchiveContract = {
  list: oc.output(type<ArchivedReportListing>()),
  read: oc.input(entryInputSchema).output(type<ArchivedReportReading>()),
}

export const reportArchiveCommandContract = {
  /** 1件を画像ごと消す。すでに無い1件は消せたと扱い、断るのは保存先から消せないときだけ。 */
  remove: commandBase.input(entryInputSchema),
}
