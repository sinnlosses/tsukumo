// 検証の入口が自分の nice 値を上げ、起こす子プロセスへ継承させる。
// CPU の取り合いでは、前面のアプリ（ターミナル・ブラウザ）を検証より先に走らせる。

import os from "node:os"

const VERIFICATION_PRIORITY = os.constants.priority.PRIORITY_BELOW_NORMAL

/** すでに同じかそれより低い優先度なら変えない（上げ直しは権限が要るため）。 */
export function lowerVerificationPriority(): void {
  if (os.getPriority() < VERIFICATION_PRIORITY) {
    os.setPriority(VERIFICATION_PRIORITY)
  }
}
