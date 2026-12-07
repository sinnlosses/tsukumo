import { describe, expect, test } from "vitest"

import { auditMockupImageReferences } from "../../../../scripts/dev/lib/mockup-image-reference.ts"

const MOCKUP = "docs/history/mockup"

type AuditInput = Parameters<typeof auditMockupImageReferences>[0]

/** `files` はテキストでない追跡ファイルで、どれも 100 バイトとして渡す。 */
function audit(input: {
  readonly files?: readonly string[]
  readonly texts?: Readonly<Record<string, string>>
  readonly excludedEntries?: readonly string[]
}): ReturnType<typeof auditMockupImageReferences> {
  const texts = Object.entries(input.texts ?? {}).map(([path, content]) => ({ path, content }))
  const trackedFiles: AuditInput["trackedFiles"] = [
    ...(input.files ?? []).map((path) => ({ path, bytes: 100 })),
    ...texts.map(({ path, content }) => ({ path, bytes: content.length })),
  ]
  return auditMockupImageReferences({
    trackedFiles,
    texts,
    excludedEntries: input.excludedEntries ?? [],
  })
}

function unreferencedPaths(result: ReturnType<typeof auditMockupImageReferences>): string[] {
  return result.flatMap((entry) => entry.unreferencedImages.map((image) => image.path))
}

describe("参照の無い画像", () => {
  test("同じ項目のテキストが名前を出す画像は参照あり", () => {
    const result = audit({
      files: [`${MOCKUP}/alpha-card/before.png`],
      texts: { [`${MOCKUP}/alpha-card/index.html`]: '<img src="before.png">' },
    })

    expect(unreferencedPaths(result)).toEqual([])
  })

  test.each([
    ["見本の外", "notes/outside.html"],
    ["ほかの項目", `${MOCKUP}/beta-card/index.html`],
  ])("%sのテキストが項目の名前とともに名前を出す画像は参照あり", (_label, textPath) => {
    const result = audit({
      files: [`${MOCKUP}/alpha-card/before.png`],
      texts: { [textPath]: "alpha-card の before.png を見る" },
    })

    expect(unreferencedPaths(result)).toEqual([])
  })

  test("項目の名前を含まない外のテキストが名前を出すだけでは参照なし", () => {
    const result = audit({
      files: [`${MOCKUP}/alpha-card/before.png`],
      texts: { "notes/outside.html": "before.png を見る" },
    })

    expect(unreferencedPaths(result)).toEqual([`${MOCKUP}/alpha-card/before.png`])
  })

  test("どこからも名前が出ない画像は参照なしで、項目の名前の順に並ぶ", () => {
    const result = audit({
      files: [`${MOCKUP}/beta-card/after.png`, `${MOCKUP}/alpha-card/before.png`],
      texts: { [`${MOCKUP}/alpha-card/index.html`]: "<p>画像なし</p>" },
    })

    expect(result).toEqual([
      {
        entry: "alpha-card",
        unreferencedImages: [{ path: `${MOCKUP}/alpha-card/before.png`, bytes: 100 }],
        missingImageNames: [],
      },
      {
        entry: "beta-card",
        unreferencedImages: [{ path: `${MOCKUP}/beta-card/after.png`, bytes: 100 }],
        missingImageNames: [],
      },
    ])
  })

  test("見本の直下の画像ファイルはそれ自体が1項目で、外のテキストがファイル名を出せば参照あり", () => {
    const result = audit({
      files: [`${MOCKUP}/gamma-shot.png`, `${MOCKUP}/delta-shot.PNG`],
      texts: { "notes/outside.html": "gamma-shot.png を見る" },
    })

    expect(result.map((entry) => entry.entry)).toEqual(["delta-shot.PNG"])
  })

  test("除外した項目は出ない", () => {
    const result = audit({
      files: [`${MOCKUP}/alpha-card/before.png`, `${MOCKUP}/beta-card/after.png`],
      excludedEntries: ["alpha-card"],
    })

    expect(unreferencedPaths(result)).toEqual([`${MOCKUP}/beta-card/after.png`])
  })

  test("画像以外は対象にしない", () => {
    const result = audit({
      files: [`${MOCKUP}/alpha-card/notes.pdf`, `${MOCKUP}/alpha-card/clip.mov`],
      texts: { [`${MOCKUP}/alpha-card/index.html`]: "<p>画像なし</p>" },
    })

    expect(result).toEqual([])
  })
})

describe("存在しない画像の名前", () => {
  test("同じ項目のテキストが出す名前で、どの画像にも辿れないものは存在しない", () => {
    const result = audit({
      files: [`${MOCKUP}/alpha-card/before.png`],
      texts: { [`${MOCKUP}/alpha-card/index.html`]: "before.png と lost.jpg と lost.jpg" },
    })

    expect(result).toEqual([
      { entry: "alpha-card", unreferencedImages: [], missingImageNames: ["lost.jpg"] },
    ])
  })

  test("ほかの項目に同じ名前の画像があっても、テキストが項目の名前を含まなければ存在しない", () => {
    const result = audit({
      files: [`${MOCKUP}/beta-card/after.png`],
      texts: {
        [`${MOCKUP}/alpha-card/index.html`]: "after.png",
        [`${MOCKUP}/beta-card/index.html`]: "after.png",
      },
    })

    expect(result).toEqual([
      { entry: "alpha-card", unreferencedImages: [], missingImageNames: ["after.png"] },
    ])
  })

  test("ほかの項目の名前を含むテキストが出す、その項目の画像の名前は存在する", () => {
    const result = audit({
      files: [`${MOCKUP}/beta-card/after.png`],
      texts: { [`${MOCKUP}/alpha-card/index.html`]: "../beta-card/after.png" },
    })

    expect(result).toEqual([])
  })

  test("見本の外の追跡画像と同じ名前は存在する", () => {
    const result = audit({
      files: ["characters/sample/smile.webp"],
      texts: { [`${MOCKUP}/alpha-card/index.html`]: "smile.webp" },
    })

    expect(result).toEqual([])
  })
})
