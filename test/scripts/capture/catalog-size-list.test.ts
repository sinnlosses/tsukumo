// 件ごとに撮るビューポートの大きさを選ぶ判断を検証する。

import { describe, expect, test } from "vitest"

import { CATALOG, sizesOf } from "../../../scripts/capture/lib/catalog-entry.ts"

function entryNamed(name: string) {
  const entry = CATALOG.find((candidate) => candidate.name === name)
  if (entry === undefined) {
    throw new Error(`カタログに無い件: ${name}`)
  }
  return entry
}

describe("sizesOf", () => {
  test("preview の画像の2件は広いビューポートだけで撮る", () => {
    for (const name of ["question-preview-image", "question-preview-image-missing"]) {
      expect(sizesOf(entryNamed(name)).map((size) => size.name)).toEqual(["wide"])
    }
  })

  test("日記帳の3件は phone の幅も撮る", () => {
    for (const name of ["diary-book", "diary-book-toc", "diary-book-replied"]) {
      expect(sizesOf(entryNamed(name)).map((size) => size.name)).toEqual([
        "wide",
        "narrow",
        "phone",
      ])
    }
  })

  test("ほかの件は広いビューポートと狭いビューポートの両方を撮る", () => {
    expect(sizesOf(entryNamed("question-preview")).map((size) => size.name)).toEqual([
      "wide",
      "narrow",
    ])
  })
})
