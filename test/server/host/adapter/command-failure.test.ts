import { describe, expect, it } from "vitest"

import { describeCommandFailure } from "../../../../src/server/host/adapter/command-failure.ts"

const SECRET = "open http://127.0.0.1/?t=secret-token"

function failure(code?: string | number): Error {
  return Object.assign(new Error(SECRET), { cmd: SECRET }, code === undefined ? {} : { code })
}

describe("describeCommandFailure", () => {
  it.each([
    { code: "ENOENT", expected: "open コマンドが見つからない" },
    { code: 1, expected: "open が失敗した（終了コード 1）" },
    { code: "ETIMEDOUT", expected: "open が失敗した" },
    { code: undefined, expected: "open が失敗した" },
  ])("code=$code の理由は固定の語と終了コードだけになる", ({ code, expected }) => {
    expect(describeCommandFailure("open", failure(code))).toBe(expected)
  })
})
