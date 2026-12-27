import { describe, expect, it } from "vitest"

import {
  createCurrentCharacterPack,
  type CurrentCharacterPackOptions,
} from "../../../../src/server/character-pack/core/current-character-pack.ts"
import type { CharacterPackName } from "../../../../src/shared/character-pack/character.ts"
import type {
  CharacterCreate,
  CharacterEdit,
} from "../../../../src/shared/contract/character-pack.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { characterPackName } from "../../../fixture/character.ts"

// パックは名前と保存先の札だけを持つ架空のもの。同じ名前の別の版を、保存先の札で見分ける。
type FakePack = { readonly name: CharacterPackName; readonly place: string }

const SPIRIT_BUNDLED = fakePack("fictional-spirit", "bundled")
const SPIRIT_HOME = fakePack("fictional-spirit", "home")
const KAGAMI = fakePack("kagami", "home")
const ELSEWHERE = fakePack("elsewhere", "specified")

// toEvent の返す形は持ち主が中を見ないので、決まった1つを返す。
const STAND_IN_EVENT: SessionEvent = { kind: "remembered-lines-changed", lines: [] }

const EDIT_KAGAMI: CharacterEdit = { kind: "clearBackground", pack: KAGAMI.name }
const EDIT_SPIRIT: CharacterEdit = { kind: "clearBackground", pack: SPIRIT_HOME.name }
const CREATE_NEW: CharacterCreate = {
  id: characterPackName("fresh"),
  name: "",
  tagline: "",
  portraits: { default: "data:image/png;base64,iVBORw0KGgo=" },
  accent: "#b8c7ff",
  chatAccent: "#eaa77a",
  persona: "",
}

type Ports = Partial<Omit<CurrentCharacterPackOptions<FakePack>, "toEvent" | "listPacks">> & {
  readonly listPacks?: () => readonly FakePack[]
}

/** 偽のポートで組み、外の世界へ出たもの（配った一覧・覚えた名前を読んだ回数・破棄）を記録する。 */
function startHolder(ports: Ports = {}) {
  const published: { readonly current: FakePack; readonly packs: readonly FakePack[] }[] = []
  const discarded: string[] = []
  const reads = { remembered: 0 }
  const readRemembered = ports.readRemembered ?? (() => undefined)
  const holder = createCurrentCharacterPack<FakePack>({
    source: { kind: "bundled" },
    startupPack: SPIRIT_BUNDLED,
    editPack: () => undefined,
    createPack: () => undefined,
    deletePack: () => undefined,
    discardChatSummary: (name) => discarded.push(`summary:${name}`),
    discardChatArchive: (name) => discarded.push(`archive:${name}`),
    ...ports,
    listPacks: ports.listPacks ?? (() => [SPIRIT_HOME, KAGAMI]),
    readRemembered: () => {
      reads.remembered += 1
      return readRemembered()
    },
    toEvent: (current, packs) => {
      published.push({ current, packs })
      return STAND_IN_EVENT
    },
  })
  return { holder, published, discarded, reads }
}

describe("起動時の初期パック", () => {
  it.each([
    { source: { kind: "bundled" } as const },
    { source: { kind: "directory", path: "fictional-spirit" } as const },
  ])(
    "一覧に同じ名前（ホームの写し）があれば、起動のパックより一覧の側を出す（$source.kind）",
    ({ source }) => {
      const { holder } = startHolder({ source })

      expect(holder.choose({ by: "initial" })).toBe(SPIRIT_HOME)
    },
  )

  it("一覧に無い起動のパックは、選択肢の末尾に足して出す", () => {
    const { holder } = startHolder({
      source: { kind: "directory", path: "elsewhere" },
      startupPack: ELSEWHERE,
    })

    expect(holder.choose({ by: "initial" })).toBe(ELSEWHERE)
    expect(holder.packs()).toEqual([SPIRIT_HOME, KAGAMI, ELSEWHERE])
  })

  it("同梱の既定で起こしたときは、覚えた名前を組み立てのときに1回だけ読んで初期パックにする", () => {
    const { holder, reads } = startHolder({ readRemembered: () => "kagami" })
    holder.event()

    expect(holder.choose({ by: "initial" })).toBe(KAGAMI)
    expect(reads.remembered).toBe(1)
  })

  it("ディレクトリを指して起こしたときは、覚えた名前を読まない", () => {
    const { holder, reads } = startHolder({
      source: { kind: "directory", path: "fictional-spirit" },
      readRemembered: () => "kagami",
    })

    expect(holder.choose({ by: "initial" })).toBe(SPIRIT_HOME)
    expect(reads.remembered).toBe(0)
  })
})

describe("choose", () => {
  it("名前で選ぶと最後に読んだ一覧から引き、一覧に無い名前は既定（一覧の側の起動のパック）へ落ちる", () => {
    const { holder } = startHolder()

    expect(holder.choose({ by: "name", name: KAGAMI.name })).toBe(KAGAMI)
    expect(holder.choose({ by: "name", name: characterPackName("unknown") })).toBe(SPIRIT_HOME)
  })

  it("保存の行から戻すと、覚えた既定ではなく行の名前のパックになり、行に名前が無ければ初期パックになる", () => {
    const { holder } = startHolder({ readRemembered: () => "kagami" })

    expect(holder.choose({ by: "restored", name: SPIRIT_HOME.name })).toBe(SPIRIT_HOME)
    expect(holder.choose({ by: "restored" })).toBe(KAGAMI)
  })

  it("いまのままを選ぶと持ち替えず、初期を選ぶと組み立てのときに決めたパックへ戻る", () => {
    const { holder } = startHolder()
    holder.choose({ by: "name", name: KAGAMI.name })

    expect(holder.choose({ by: "current" })).toBe(KAGAMI)
    expect(holder.choose({ by: "initial" })).toBe(SPIRIT_HOME)
    expect(holder.current()).toBe(SPIRIT_HOME)
  })
})

describe("event", () => {
  it("呼ぶたびに一覧を読み直し、いまのパックと読み直した一覧を配る", () => {
    const onDisk: FakePack[][] = [[SPIRIT_HOME], [SPIRIT_HOME, KAGAMI]]
    const { holder, published } = startHolder({ listPacks: () => onDisk.shift() ?? [] })

    expect(holder.event()).toBe(STAND_IN_EVENT)
    expect(published).toEqual([{ current: SPIRIT_HOME, packs: [SPIRIT_HOME, KAGAMI] }])
    expect(holder.packs()).toEqual([SPIRIT_HOME, KAGAMI])
  })
})

describe("applyEdit", () => {
  it("使用中のパックを編集したときだけ、書けたパックへ持ち替える", () => {
    const editedSpirit = fakePack("fictional-spirit", "home-edited")
    const editedKagami = fakePack("kagami", "home-edited")
    const { holder, published } = startHolder({
      editPack: (_current, _packs, edit) =>
        edit.pack === SPIRIT_HOME.name ? editedSpirit : editedKagami,
    })
    holder.choose({ by: "initial" })

    holder.applyEdit(EDIT_KAGAMI)
    expect(holder.current()).toBe(SPIRIT_HOME)

    holder.applyEdit(EDIT_SPIRIT)
    expect(holder.current()).toBe(editedSpirit)
    expect(published.map(({ current }) => current)).toEqual([SPIRIT_HOME, editedSpirit])
  })

  it("書く直前に一覧を読み直し、ディスクから消えたパックを含まない一覧を渡す", () => {
    const given: (readonly FakePack[])[] = []
    const { holder } = startHolder({
      listPacks: diskReads([SPIRIT_HOME, KAGAMI], [SPIRIT_HOME]),
      editPack: (_current, packs) => {
        given.push(packs)
        return undefined
      },
    })
    holder.choose({ by: "initial" })

    holder.applyEdit(EDIT_KAGAMI)
    expect(given).toEqual([[SPIRIT_HOME]])
  })
})

describe("applyCreate", () => {
  it("作っても持ち替えず、ぶつかりの判定に書く直前に読んだ一覧の名前を渡す", () => {
    const taken: (readonly string[])[] = []
    const { holder, published } = startHolder({
      listPacks: diskReads([SPIRIT_HOME], [SPIRIT_HOME, KAGAMI]),
      createPack: (_create, names) => {
        taken.push(names)
        return fakePack("fresh", "home")
      },
    })
    holder.choose({ by: "initial" })

    expect(holder.applyCreate(CREATE_NEW)).toBe(STAND_IN_EVENT)
    expect(taken).toEqual([["fictional-spirit", "kagami"]])
    expect(published).toEqual([{ current: SPIRIT_HOME, packs: [SPIRIT_HOME, KAGAMI] }])
  })
})

describe("applyDelete", () => {
  it.each([
    { removal: "delete", discarded: ["summary:kagami", "archive:kagami"] },
    { removal: "revert-to-bundled", discarded: [] },
  ] as const)("$removal のときの記録の破棄は $discarded", ({ removal, discarded: expected }) => {
    const { holder, discarded, published } = startHolder({ deletePack: () => removal })
    holder.choose({ by: "initial" })

    expect(holder.applyDelete({ pack: KAGAMI.name })).toBe(STAND_IN_EVENT)
    expect(discarded).toEqual(expected)
    expect(published).toHaveLength(1)
  })

  it("書く直前に一覧を読み直し、ディスクから消えたパックを含まない一覧を渡す", () => {
    const given: (readonly FakePack[])[] = []
    const { holder } = startHolder({
      listPacks: diskReads([SPIRIT_HOME, KAGAMI], [SPIRIT_HOME]),
      deletePack: (_current, packs) => {
        given.push(packs)
        return undefined
      },
    })
    holder.choose({ by: "initial" })

    holder.applyDelete({ pack: KAGAMI.name })
    expect(given).toEqual([[SPIRIT_HOME]])
  })
})

describe("受け付けなかった回", () => {
  it("編集・作成・削除のどれも undefined を返し、配らず、最後に配った一覧も変えず、記録も消さない", () => {
    const { holder, published, discarded } = startHolder({
      listPacks: diskReads([SPIRIT_HOME, KAGAMI], [SPIRIT_HOME]),
    })
    holder.choose({ by: "initial" })

    expect(holder.applyEdit(EDIT_SPIRIT)).toBeUndefined()
    expect(holder.applyCreate(CREATE_NEW)).toBeUndefined()
    expect(holder.applyDelete({ pack: KAGAMI.name })).toBeUndefined()
    expect(published).toEqual([])
    expect(holder.packs()).toEqual([SPIRIT_HOME, KAGAMI])
    expect(discarded).toEqual([])
    expect(holder.current()).toBe(SPIRIT_HOME)
  })
})

function fakePack(name: string, place: string): FakePack {
  return { name: characterPackName(name), place }
}

/** 読むたびに `lists` を順に返し、最後の1つのあとはそれを返し続けるディスク。 */
function diskReads(...lists: readonly (readonly FakePack[])[]): () => readonly FakePack[] {
  let reads = 0
  return () => {
    const list = lists[Math.min(reads, lists.length - 1)] ?? []
    reads += 1
    return list
  }
}
