// 受付から来た課題の依頼の文を、表示するときに課題1件ぶん読む。

import { useQuery } from "@tanstack/react-query"

import type { IntakeRequest } from "../../../../shared/repository/intake-request.ts"
import { rpc } from "../../../stores/rpc.ts"

/** 読み終わるまでと読めないときは `none`。依頼の文は会話内容なので、表示を閉じたらキャッシュに残さない。 */
export function useIntakeRequest(taskId: string): IntakeRequest {
  const { data } = useQuery(
    rpc.repository.intakeRequest.queryOptions({ input: { taskId }, retry: false, gcTime: 0 }),
  )
  return data ?? { kind: "none" }
}
