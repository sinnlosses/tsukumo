// 狭い画面の答え待ちのカードが出す答え待ち。
// カードと、器に印を立てるページの container が同じ値を読むので、印とカードの有無は同じ描画で決まる。

import { usePhoneWidth } from "../../../../hooks/use-phone-width.ts"
import { useInquiryAnswer } from "../components/hooks/use-inquiry-answer.ts"
import type { InquiryModel } from "../domain/inquiry-answer.ts"

const NO_INQUIRY = { kind: "none" } satisfies InquiryModel

/** 狭い画面なら答え待ち、それ以外は `kind: "none"`。`kind` が `none` ならカードは何も描かない。 */
export function usePendingAskCardInquiry(): InquiryModel {
  const inquiry = useInquiryAnswer()
  const phone = usePhoneWidth()
  return phone ? inquiry : NO_INQUIRY
}
