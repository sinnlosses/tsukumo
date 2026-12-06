import { describe, expect, it } from "vitest"

import {
  registrationOf,
  userPlainWordsOf,
} from "../../../../../src/server/report/core/rules/user-plain-word.ts"
import { checkedUserPlainWord } from "../../../../fixture/user-plain-word.ts"

const AT = "2026-12-07T10:00:00+09:00"

/** 上限ちょうどの数の、互いに違う架空の語。 */
const FULL = Array.from({ length: 200 }, (_, index) =>
  checkedUserPlainWord(`架空語${String(index)}`),
)

describe("registrationOf", () => {
  const word = checkedUserPlainWord("架空語彙")

  it("まだ無い語は、上限の手前なら登録する", () => {
    expect(registrationOf(FULL.slice(1), word)).toBe("registered")
  })

  it("上限に達していれば、まだ無い語を断る", () => {
    expect(registrationOf(FULL, word)).toBe("limit")
  })

  it("登録済みの語は、上限に達していても重複と答える", () => {
    expect(registrationOf([...FULL, word], word)).toBe("duplicate")
  })
})

describe("userPlainWordsOf", () => {
  it("検査を通らない語は読み飛ばし、残りを保存の順に返す", () => {
    expect(
      userPlainWordsOf([
        { word: "架空語", at: AT },
        { word: "架空 の語", at: AT },
        { word: "", at: AT },
        { word: "架".repeat(21), at: AT },
        { word: "仮名語", at: AT },
      ]),
    ).toEqual(["架空語", "仮名語"])
  })

  it("同じ語は最初の1件だけ返す", () => {
    expect(
      userPlainWordsOf([
        { word: "架空語", at: AT },
        { word: "仮名語", at: AT },
        { word: "架空語", at: "2026-12-08T10:00:00+09:00" },
      ]),
    ).toEqual(["架空語", "仮名語"])
  })
})
