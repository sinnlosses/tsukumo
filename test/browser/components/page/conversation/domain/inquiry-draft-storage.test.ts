import { afterEach, describe, expect, it } from "vitest"

import {
  clearInquiryDraft,
  loadInquiryDraft,
  saveInquiryDraft,
} from "../../../../../../src/browser/components/page/conversation/domain/inquiry-draft-storage.ts"
import type { DraftAnswer } from "../../../../../../src/browser/components/page/conversation/stores/inquiry-draft.ts"

const STORAGE_KEY = "tsukumo-inquiry-draft:v1"
const LABELS = ["A案", "B案", "C案"]
const labelsOf = (): readonly string[] => LABELS

function answer(overrides: Partial<DraftAnswer> = {}): DraftAnswer {
  return { index: 0, selections: [["B案", "C案"]], writtenAnswers: [], entrusted: [], ...overrides }
}

function loaded(id: string, labels = labelsOf): DraftAnswer | undefined {
  const result = loadInquiryDraft(id, labels)
  return result.kind === "found" ? result.answer : undefined
}

afterEach(() => {
  localStorage.clear()
})

describe("お伺いの組み立て中の答えの保存", () => {
  it("同じ答え待ちの ID で、選んだ印と何問目かが戻る", () => {
    saveInquiryDraft("ask-1", answer({ index: 1, selections: [["A案"], ["B案", "C案"]] }), labelsOf)

    expect(loaded("ask-1")).toEqual({
      index: 1,
      selections: [["A案"], ["B案", "C案"]],
      writtenAnswers: [],
      entrusted: [],
    })
  })

  it("別の答え待ちの ID には戻らない", () => {
    saveInquiryDraft("ask-1", answer(), labelsOf)

    expect(loaded("ask-2")).toBeUndefined()
  })

  it("選択肢の字と入力欄に書いた答えは保存しない", () => {
    saveInquiryDraft("ask-1", answer({ writtenAnswers: ["架空の書いた答え"] }), labelsOf)

    const raw = localStorage.getItem(STORAGE_KEY) ?? ""
    expect(raw).not.toContain("B案")
    expect(raw).not.toContain("架空の書いた答え")
  })

  it("並びの外の位置は捨てる", () => {
    saveInquiryDraft("ask-1", answer({ selections: [["B案", "C案"]] }), labelsOf)

    expect(loaded("ask-1", () => ["A案", "B案"])?.selections).toEqual([["B案"]])
  })

  it("壊れた値は空として扱う", () => {
    localStorage.setItem(STORAGE_KEY, "{壊れた")
    expect(loaded("ask-1")).toBeUndefined()

    localStorage.setItem(STORAGE_KEY, JSON.stringify([{ pendingId: 1 }, "x"]))
    expect(loaded("ask-1")).toBeUndefined()
  })

  it("何も選んでおらず先頭の問のままの答えは残らない", () => {
    saveInquiryDraft("ask-1", answer(), labelsOf)
    saveInquiryDraft("ask-1", answer({ selections: [[]] }), labelsOf)

    expect(loaded("ask-1")).toBeUndefined()
  })

  it("任せた印は残り、クリアで消える", () => {
    saveInquiryDraft("ask-1", answer({ index: 1, selections: [], entrusted: [true] }), labelsOf)
    expect(loaded("ask-1")?.entrusted).toEqual([true])

    clearInquiryDraft("ask-1")

    expect(loaded("ask-1")).toBeUndefined()
  })
})
