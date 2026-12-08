// 自動の記憶の手続きの契約。
// 入力を持たないので、ブラウザからパスも名前も受け取らない。配る本文は会話の内容と同じに扱う。

import { oc } from "@orpc/contract"

import { autoMemoryReportSchema } from "../auto-memory/auto-memory.ts"

export const autoMemoryContract = {
  read: oc.output(autoMemoryReportSchema),
}
