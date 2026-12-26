// ターンの失敗の理由を、画面に出す日本語にする。
//
// 語は「何が起きたか」を言い、直し方までは言わない（直し方は種類ごとに違い、tsukumo からは確かめられない）。

import type { ApiErrorKind } from "../../shared/session-driver/api-trouble.ts"
import type { TurnFailure } from "../../shared/session-driver/turn-failure.ts"

/** 失敗で終わったターンの、API のエラーの種類ごとの「何が起きたか」の文。 */
const TURN_FAILURE_REASON = {
  authentication_failed: "認証が切れていて API を呼べなかった",
  oauth_org_not_allowed: "この組織では API を呼べなかった",
  account_on_hold: "アカウントが保留されていて API を呼べなかった",
  verification_required: "本人確認が要るので API を呼べなかった",
  billing_error: "支払いの問題で API を呼べなかった",
  rate_limit: "利用上限に達した",
  overloaded: "API が混んでいて受け付けなかった",
  invalid_request: "API が依頼を受け付けなかった",
  model_not_found: "モデルが見つからなかった",
  server_error: "API のサーバが応えなかった",
  unknown: "API がエラーを返した",
  max_output_tokens: "出力の上限に当たった",
  cloud_credential_error: "クラウドの認証情報の問題で API を呼べなかった",
} satisfies Record<ApiErrorKind, string>

/** ターンの失敗の理由の語。内部の綴りは含めない（綴りは `turnFailureDetail`）。 */
export function turnFailureLabel(failure: TurnFailure): string {
  switch (failure.kind) {
    case "api-error":
      return TURN_FAILURE_REASON[failure.error]
    case "max-turns":
      return "往復の上限に当たった"
    case "max-budget":
      return "予算の上限に当たった"
    case "execution-error":
      return "実行中のエラーで止まった"
  }
}
