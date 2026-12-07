// お伺いのカード（答え待ちの許可要求と質問、答え待ちが無いときは自動判定の拒否。メインビューの、いまのやり取りの本文の末尾）の入口。
// 許可要求の入力と質問の本文は会話の内容そのものなので、ここから外へ出す経路は作らない。

import type { ReactElement } from "react"

import { useInquiry, type InquiryProps } from "./hooks/use-inquiry.ts"
import {
  hasDetail,
  InquiryBrief,
  InquiryDetail,
  InquiryOptionList,
  type ShelvedSource,
} from "./inquiry-detail.tsx"
import { PresentationalInquiry } from "./presentational-inquiry.tsx"

export { hasDetail, InquiryBrief, InquiryDetail, InquiryOptionList, type ShelvedSource }

export function Inquiry(props: InquiryProps): ReactElement {
  return <PresentationalInquiry {...useInquiry(props)} />
}
