// 利用者が登録した「読みにくい語」の配線。保存先は駆動で分け、疑似セッションは実際の利用者の保存先に触れない。

import { tsukumoHomePath } from "../server/adapter/tsukumo-home.ts"
import {
  readUserPlainWords,
  registerUserPlainWord,
  unregisterUserPlainWord,
} from "../server/report/adapter/user-plain-word-file.ts"
import type { UserPlainWordCommandPorts } from "../server/report/adapter/user-plain-word-procedure.ts"
import type { UserPlainWordSpelling } from "../shared/report/user-plain-word-spelling.ts"
import type { WiringContext, WiringDriver } from "./wiring-context.ts"

/** 呼ぶたびに保存先を読み直す口。 */
export function userPlainWordReader(driver: WiringDriver): () => readonly UserPlainWordSpelling[] {
  const path = userPlainWordPath(driver)
  return () => readUserPlainWords(path)
}

export function wireUserPlainWord(
  context: Pick<WiringContext, "driver" | "now">,
): UserPlainWordCommandPorts {
  const path = userPlainWordPath(context.driver)
  return {
    now: context.now,
    register: (word, at) => registerUserPlainWord(path, word, at),
    unregister: (word) => unregisterUserPlainWord(path, word),
  }
}

function userPlainWordPath(driver: WiringDriver): string {
  switch (driver.kind) {
    case "sdk":
      return tsukumoHomePath("userPlainWords")
    case "fake":
      return tsukumoHomePath("fakeUserPlainWords")
    default:
      return driver satisfies never
  }
}
