import { describe, expect, it } from "vitest"

import {
  type DefinitionFields,
  definitionJson,
  definitionWithAccent,
  definitionWithBackground,
  definitionWithFace,
  definitionWithMini,
  definitionWithoutBackground,
  definitionWithoutChatAccent,
  definitionWithoutFace,
  definitionWithoutMini,
  definitionWithoutPortrait,
  definitionWithPortrait,
  parseCharacterDefinition,
} from "../../../src/shared/character-pack/character-definition.ts"
import { toCharacterInfo } from "../../../src/shared/character-pack/character.ts"
import {
  characterPackName,
  definitionOf,
  fieldsOf,
  FULL_DEFINITION_JSON,
} from "../../fixture/character.ts"

/** 生の JSON に書き換えを1回重ね、書き出す文字列にする（画面から1欄を変えたときにファイルへ書く中身）。 */
function edited(json: string, edit: (fields: DefinitionFields) => DefinitionFields): string {
  return definitionJson(edit(fieldsOf(json)))
}

describe("parseCharacterDefinition", () => {
  it("あるものだけの portraits をそのまま持つ", () => {
    const definition = definitionOf(FULL_DEFINITION_JSON)

    expect(definition.name).toBe("架空の精霊")
    expect(definition.portraits.thinking).toBe("thinking.svg")
  })

  it("見つからない表情は undefined になる（キー自体は消えない）", () => {
    const definition = definitionOf(JSON.stringify({ portraits: { default: "default.svg" } }))

    expect(definition.portraits.default).toBe("default.svg")
    expect(definition.portraits.thinking).toBeUndefined()
  })

  it("古い版の outfitAccents が残っていても読めて、結果には現れない", () => {
    const json = JSON.stringify({
      name: "架空の精霊",
      portraits: { default: "default.svg" },
      outfitAccents: { default: "#b8c7ff", heavy: "#ffb3a7" },
    })

    const definition = definitionOf(json)
    expect(definition.name).toBe("架空の精霊")
    expect(definition).not.toHaveProperty("outfitAccents")
    const info = toCharacterInfo({
      definition,
      pack: characterPackName("fictional"),
      revision: undefined,
      editable: true,
    })
    expect(info).not.toHaveProperty("outfitAccents")
  })

  it.each([
    ["mini", "mini.png"],
    ["face", "face.png"],
    ["tagline", "窓辺に棲む架空の精霊"],
    ["userCall", "あるじ"],
    ["miniCall", "架空の使い魔"],
    ["chatAccent", "#f2984a"],
  ] as const)("任意の %s を読む。無い・数など壊れた値は undefined", (key, value) => {
    const parse = (raw: unknown) => definitionOf(JSON.stringify({ [key]: raw }))[key]

    expect(parse(value)).toBe(value)
    expect(definitionOf(FULL_DEFINITION_JSON)[key]).toBeUndefined()
    expect(parse(3)).toBeUndefined()
  })

  it.each(["tagline", "userCall", "miniCall"] as const)("%s は空白だけなら undefined", (key) => {
    expect(definitionOf(JSON.stringify({ [key]: "  " }))[key]).toBeUndefined()
  })

  it("任意の faceAt（立ち絵の中の顔の位置）を読む。無い・範囲外・数でない値は undefined", () => {
    const parse = (faceAt: unknown) => definitionOf(JSON.stringify({ faceAt })).faceAt
    expect(parse({ x: 0.5, y: 0.36 })).toEqual({ x: 0.5, y: 0.36 })
    expect(parse({ x: 1.2, y: 0.3 })).toBeUndefined()
    expect(parse({ x: "0.5", y: 0.3 })).toBeUndefined()
    expect(parse({ x: 0.5 })).toBeUndefined()
    expect(definitionOf(FULL_DEFINITION_JSON).faceAt).toBeUndefined()
  })

  it("任意の faceAtByExpression を読む。表情名でないキー・範囲外・数でない値は捨て、残らなければ空の表", () => {
    const parse = (value: unknown) =>
      definitionOf(JSON.stringify({ faceAtByExpression: value })).faceAtByExpression
    expect(
      parse({
        thinking: { x: 0.52, y: 0.5 },
        bored: { x: 1.5, y: 0.7 },
        proud: { x: "0.4", y: 0.2 },
        unknown: { x: 0.5, y: 0.5 },
      }),
    ).toEqual({ thinking: { x: 0.52, y: 0.5 } })
    expect(parse({ unknown: { x: 0.5, y: 0.5 } })).toEqual({})
    expect(parse("thinking")).toEqual({})
    expect(definitionOf(FULL_DEFINITION_JSON).faceAtByExpression).toEqual({})
  })

  it("expressions の型が違うときも undefined に落ちる", () => {
    const definition = definitionOf(JSON.stringify({ expressions: "not an object" }))

    expect(definition.expressions.default).toBeUndefined()
  })

  it("name が無くても壊れない", () => {
    const definition = definitionOf(JSON.stringify({ portraits: {} }))

    expect(definition.name).toBeUndefined()
  })

  it.each([
    ["BOM 付き", `${String.fromCodePoint(0xfeff)}${FULL_DEFINITION_JSON}`],
    ["末尾カンマ", `${FULL_DEFINITION_JSON.slice(0, -1)},}`],
    ["0バイト", ""],
    ["閉じていない", "{this is not valid json"],
  ])("JSON として読めない（%s）ときは unreadable", (_, content) => {
    expect(parseCharacterDefinition(content)).toEqual({ kind: "problem", problem: "unreadable" })
  })

  it.each([
    ["配列", "[1, 2, 3]"],
    ["数", "3"],
    ["null", "null"],
  ])("トップレベルが%sなど、オブジェクトでないときは not-object", (_, content) => {
    expect(parseCharacterDefinition(content)).toEqual({ kind: "problem", problem: "not-object" })
  })

  it("background（素材のファイル名と覆いの濃さ）を読む。壊れた値は背景なしに落ちる", () => {
    const withBackground = definitionOf(
      JSON.stringify({ background: { image: "background.png", veil: 0.8 } }),
    )
    expect(withBackground.background).toEqual({ image: "background.png", veil: 0.8 })

    expect(definitionOf(FULL_DEFINITION_JSON).background).toBeUndefined()
    expect(
      definitionOf(JSON.stringify({ background: { image: "../evil.png" } })).background,
    ).toBeUndefined()
  })

  it("diaryFont（日記の書体のファイル名）を読む。無い・壊れた値・パックの外を指す値は undefined", () => {
    expect(definitionOf(JSON.stringify({ diaryFont: "shodo.woff2" })).diaryFont).toBe("shodo.woff2")
    expect(definitionOf(FULL_DEFINITION_JSON).diaryFont).toBeUndefined()
    expect(definitionOf(JSON.stringify({ diaryFont: 3 })).diaryFont).toBeUndefined()
    expect(definitionOf(JSON.stringify({ diaryFont: "../evil.woff2" })).diaryFont).toBeUndefined()
    expect(definitionOf(JSON.stringify({ diaryFont: "shodo.png" })).diaryFont).toBeUndefined()
  })

  describe.each([
    [
      "portraits.default",
      (name: string) =>
        definitionOf(JSON.stringify({ portraits: { default: name } })).portraits.default,
    ],
    ["mini", (name: string) => definitionOf(JSON.stringify({ mini: name })).mini],
    ["face", (name: string) => definitionOf(JSON.stringify({ face: name })).face],
  ] as const)("%s（素材のファイル名）", (_, read) => {
    it.each(["../evil.png", "a/b.png", "a\\b.png", "..", ".", ""])(
      "パックの直下の1件を指さない「%s」は undefined",
      (name) => {
        expect(read(name)).toBeUndefined()
      },
    )

    it("日本語のファイル名は通す", () => {
      expect(read("日本語.png")).toBe("日本語.png")
    })
  })

  it("portraits が無い・型が違っても、キーはすべて undefined として持つ", () => {
    const definition = definitionOf(JSON.stringify({ portraits: "not an object" }))

    expect(definition.portraits.default).toBeUndefined()
  })
})

describe("definitionWithPortrait / definitionWithoutPortrait", () => {
  it("立ち絵1件を差し替え、ほかのキーは残す", () => {
    const json = edited(FULL_DEFINITION_JSON, (fields) =>
      definitionWithPortrait(fields, "proud", "proud.png"),
    )
    const definition = definitionOf(json)

    expect(definition.portraits.proud).toBe("proud.png")
    // 手で書いた値（name / license / accent / ほかの表情）はそのまま。
    expect(definition.name).toBe("架空の精霊")
    expect(definition.accent).toBe("#f2b0a0")
    expect(definition.portraits.default).toBe("default.svg")
    expect(JSON.parse(json)["license"]).toBe("テスト用に手で書いたもの")
  })

  it("立ち絵1件を消すと、その表情のキーが消える（ほかは残る）", () => {
    const definition = definitionOf(
      edited(FULL_DEFINITION_JSON, (fields) => definitionWithoutPortrait(fields, "flustered")),
    )

    expect(definition.portraits.flustered).toBeUndefined()
    expect(definition.portraits.proud).toBe("proud.svg")
    // ラベル（`expressions`）は消さない（立ち絵が無くても `speak` で選べる。4.4）。
    expect(definition.expressions.flustered).toBe("あわあわ")
  })

  it("書き出す JSON は2スペース整形で、末尾に改行を付ける（手で編集できる形）", () => {
    const json = edited(FULL_DEFINITION_JSON, (fields) =>
      definitionWithPortrait(fields, "proud", "proud.png"),
    )

    expect(json.endsWith("\n")).toBe(true)
    expect(json).toContain('\n  "portraits": {')
  })
})

describe("definitionWithAccent / definitionWithoutChatAccent", () => {
  it("仕事の差し色（accent）を差し替え、ほかのキーは残す", () => {
    const definition = definitionOf(
      edited(FULL_DEFINITION_JSON, (fields) => definitionWithAccent(fields, "work", "#123456")),
    )

    expect(definition.accent).toBe("#123456")
    expect(definition.name).toBe("架空の精霊")
    expect(definition.portraits.default).toBe("default.svg")
  })

  it("雑談の差し色（chatAccent）を差し替え、仕事の差し色（accent）はそのまま", () => {
    const definition = definitionOf(
      edited(FULL_DEFINITION_JSON, (fields) => definitionWithAccent(fields, "chat", "#f2984a")),
    )

    expect(definition.chatAccent).toBe("#f2984a")
    expect(definition.accent).toBe("#f2b0a0")
  })

  it("chatAccent を消すと欄が無くなり、ほかのキーは残る（仕事と同じにする）", () => {
    const withChatAccent = edited(FULL_DEFINITION_JSON, (fields) =>
      definitionWithAccent(fields, "chat", "#f2984a"),
    )

    const cleared = edited(withChatAccent, definitionWithoutChatAccent)

    expect(definitionOf(cleared).chatAccent).toBeUndefined()
    expect(JSON.parse(cleared)).not.toHaveProperty("chatAccent")
    expect(definitionOf(cleared).accent).toBe("#f2b0a0")
    expect(definitionOf(cleared).name).toBe("架空の精霊")
  })
})

describe("definitionWithBackground / definitionWithoutBackground", () => {
  it("背景の素材を差し替え、ほかのキーは残す", () => {
    const definition = definitionOf(
      edited(FULL_DEFINITION_JSON, (fields) => definitionWithBackground(fields, "background.png")),
    )

    expect(definition.background?.image).toBe("background.png")
    expect(definition.name).toBe("架空の精霊")
    expect(definition.portraits.default).toBe("default.svg")
  })

  it("差し替えても覆いの濃さ（veil）はそのまま残る", () => {
    const withVeil = JSON.stringify({ background: { image: "old.jpg", veil: 0.9 } })
    const definition = definitionOf(
      edited(withVeil, (fields) => definitionWithBackground(fields, "new.png")),
    )

    expect(definition.background).toEqual({ image: "new.png", veil: 0.9 })
  })

  it("消すと背景なしになる（濃さは残るが、素材が無いので出ない）", () => {
    const withVeil = JSON.stringify({ background: { image: "old.jpg", veil: 0.9 } })
    const json = edited(withVeil, definitionWithoutBackground)

    expect(definitionOf(json).background).toBeUndefined()
    expect(JSON.parse(json)["background"]).toEqual({ veil: 0.9 })
  })
})

describe("definitionWithMini / definitionWithoutMini / definitionWithFace / definitionWithoutFace", () => {
  it.each([
    ["mini", definitionWithMini],
    ["face", definitionWithFace],
  ] as const)("%s の素材を差し替え、ほかのキーは残す", (key, replace) => {
    const definition = definitionOf(
      edited(FULL_DEFINITION_JSON, (fields) => replace(fields, `${key}.png`)),
    )

    expect(definition[key]).toBe(`${key}.png`)
    expect(definition.name).toBe("架空の精霊")
    expect(definition.portraits.default).toBe("default.svg")
  })

  it("mini を外すとミニ立ち絵なしになり、ほかのキーは残す", () => {
    const withMini = JSON.stringify({ mini: "old.png", miniCall: "使い魔", face: "face.png" })
    const definition = definitionOf(edited(withMini, definitionWithoutMini))

    expect(definition.mini).toBeUndefined()
    expect(definition.miniCall).toBe("使い魔")
    expect(definition.face).toBe("face.png")
  })

  it("face を消すと顔なしになる", () => {
    const withFace = JSON.stringify({ face: "old.png" })

    expect(definitionOf(edited(withFace, definitionWithoutFace)).face).toBeUndefined()
  })
})
