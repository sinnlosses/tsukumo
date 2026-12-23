import { describe, expect, it } from "vitest"

import { describeCommandFailure } from "../../../../src/server/host/adapter/command-failure.ts"

const SECRET = "open http://127.0.0.1/?t=secret-token"

function failure(code?: string | number): Error {
  return Object.assign(new Error(SECRET), { cmd: SECRET }, code === undefined ? {} : { code })
}

describe("describeCommandFailure", () => {
  it.each([
    { label: undefined, code: "ENOENT", expected: "open コマンドが見つからない" },
    { label: "一覧", code: "ENOENT", expected: "open コマンドが見つからない" },
    { label: undefined, code: 1, expected: "open が失敗した（終了コード 1）" },
    { label: "一覧", code: 2, expected: "open 一覧 が失敗した（終了コード 2）" },
    { label: undefined, code: "ETIMEDOUT", expected: "open が失敗した" },
    { label: "一覧", code: "ETIMEDOUT", expected: "open 一覧 が失敗した" },
    { label: undefined, code: undefined, expected: "open が失敗した" },
    { label: "一覧", code: undefined, expected: "open 一覧 が失敗した" },
  ])(
    "label=$label code=$code の理由は固定の語と終了コードだけになる",
    ({ label, code, expected }) => {
      expect(describeCommandFailure("open", label, failure(code))).toBe(expected)
    },
  )
})
