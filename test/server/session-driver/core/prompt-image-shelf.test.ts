import { describe, expect, it } from "vitest"

import {
  createPromptImageShelf,
  releasedPromptImageIds,
} from "../../../../src/server/session-driver/core/prompt-image-shelf.ts"
import type { PromptImage } from "../../../../src/shared/session-driver/prompt-image.ts"
import type { SessionRecord } from "../../../../src/shared/session/session-record.ts"

function idOf(order: number): string {
  return `00000000-0000-4000-8000-${String(order).padStart(12, "0")}`
}

function sequentialIds(): () => string {
  let order = 0
  return () => {
    order += 1
    return idOf(order)
  }
}

function image(label: string): PromptImage {
  return {
    full: `data:image/png;base64,full${label}`,
    thumbnail: `data:image/png;base64,thumb${label}`,
  }
}

// 合計の大きさを確かめるテスト用に、同じ文字を並べて `full` の文字数を指定の大きさに
// そろえた架空の data URL（実物の画像は使わない）。
function sizedImage(label: string, size: number): PromptImage {
  return {
    full: `data:image/png;base64,${label}`.padEnd(size, "A"),
    thumbnail: `data:image/png;base64,thumb${label}`,
  }
}

function requestRecord(turnId: number, ids: readonly string[]): SessionRecord {
  return {
    kind: "request",
    turnId,
    text: "架空の依頼",
    images: ids.map((id) => ({ kind: "sent", id, thumbnail: `data:image/png;base64,thumb${id}` })),
    documents: [],
    time: { kind: "stamped", at: 1_000 },
  }
}

describe("createPromptImageShelf", () => {
  it("置いた原寸を、返した id で引ける", () => {
    const shelf = createPromptImageShelf(sequentialIds())

    const [shelved] = shelf.shelve([image("A")])

    expect(shelved?.full).toBe(image("A").full)
    expect(shelved?.thumbnail).toBe(image("A").thumbnail)
    expect(shelf.find(shelved?.id ?? "")).toBe(image("A").full)
  })

  it("id は渡された振り方で、1枚ごとに振られる", () => {
    const shelf = createPromptImageShelf(sequentialIds())

    const shelved = shelf.shelve([image("A"), image("B")])
    const restored = shelf.shelveRestored([image("C").full])

    expect(shelved.map((entry) => entry.id)).toEqual([idOf(1), idOf(2)])
    expect(restored.map((entry) => entry.id)).toEqual([idOf(3)])
  })

  it("置いていない id では何も引けない", () => {
    const shelf = createPromptImageShelf(sequentialIds())
    shelf.shelve([image("A")])

    expect(shelf.find("00000000-0000-4000-8000-000000000000")).toBeUndefined()
  })

  it("0.5 MiB の画像なら20枚置いても全部残る", () => {
    const shelf = createPromptImageShelf(sequentialIds())
    const halfMebibyte = 512 * 1024

    const entries = Array.from({ length: 20 }, (_, index) =>
      shelf.shelve([sizedImage(String(index), halfMebibyte)]),
    ).flat()

    expect(entries).toHaveLength(20)
    expect(entries.every((entry) => shelf.find(entry.id) === entry.full)).toBe(true)
  })

  it("合計の大きさが上限（128 MiB）を超えるあいだ、古いほうから捨てる", () => {
    const shelf = createPromptImageShelf(sequentialIds())
    const quarter = (128 * 1024 * 1024) / 4

    // 4枚ぶん（ちょうど上限）まではどれも残る。
    const first = shelf.shelve([sizedImage("a", quarter)])[0]
    const second = shelf.shelve([sizedImage("b", quarter)])[0]
    const third = shelf.shelve([sizedImage("c", quarter)])[0]
    const fourth = shelf.shelve([sizedImage("d", quarter)])[0]
    expect(
      [first, second, third, fourth].every((entry) => shelf.find(entry?.id ?? "") !== undefined),
    ).toBe(true)

    // 5枚目で合計が上限を超え、いちばん古い1枚目だけが落ちる。
    const fifth = shelf.shelve([sizedImage("e", quarter)])[0]

    expect(shelf.find(first?.id ?? "")).toBeUndefined()
    expect(
      [second, third, fourth, fifth].every((entry) => shelf.find(entry?.id ?? "") !== undefined),
    ).toBe(true)
  })

  it("release した id は引けなくなり、他は残る", () => {
    const shelf = createPromptImageShelf(sequentialIds())
    const [a, b] = shelf.shelve([image("A"), image("B")])

    shelf.release([a?.id ?? ""])

    expect(shelf.find(a?.id ?? "")).toBeUndefined()
    expect(shelf.find(b?.id ?? "")).toBe(image("B").full)
  })

  it("復元で置き直した原寸は、コピーを持たない id として返り、その id で引ける", () => {
    const shelf = createPromptImageShelf(sequentialIds())

    const restored = shelf.shelveRestored([image("A").full, image("B").full])

    expect(restored.map((entry) => entry.kind)).toEqual(["restored", "restored"])
    expect(restored.map((entry) => shelf.find(entry.id))).toEqual([
      image("A").full,
      image("B").full,
    ])
  })
})

describe("releasedPromptImageIds", () => {
  it("前の記録にあって後の記録から消えた id だけを返す（集計期間から落ちた依頼の原寸）", () => {
    const before = [requestRecord(0, ["old-1", "old-2"]), requestRecord(1, ["kept"])]
    const after = [requestRecord(1, ["kept"]), requestRecord(2, ["new"])]

    expect(releasedPromptImageIds(before, after)).toEqual(["old-1", "old-2"])
  })

  it("記録が空に戻った（起こし直した）ときは、前の記録の id をすべて返す", () => {
    const before = [requestRecord(0, ["a"]), requestRecord(1, ["b"])]

    expect(releasedPromptImageIds(before, [])).toEqual(["a", "b"])
  })

  it("まだ記録に載っていない id（依頼のイベントが届く前）は返さない", () => {
    // 格納先に置いてから `request` が畳まれるまでの間に別のイベントが来ても、その id は
    // 前の記録にも後の記録にも無いので捨てられない。
    const records = [requestRecord(0, ["a"])]

    expect(releasedPromptImageIds(records, records)).toEqual([])
  })
})
