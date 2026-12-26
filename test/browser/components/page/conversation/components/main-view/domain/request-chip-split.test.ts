import { describe, expect, it } from "vitest"

import {
  requestChips,
  type RequestChips,
} from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/request-chip-split.ts"
import type {
  TaskSummaryItem,
  TaskSummaryResult,
} from "../../../../../../../../src/shared/repository/task-summary.ts"

// 依頼とタスクはすべて手で書いた架空のもの（実物の会話は使わない）。

function item(id: string, summary: string): TaskSummaryItem {
  return {
    id,
    summary,
    status: { kind: "known", status: "todo" },
    dependencies: [],
    waitingFor: [],
    labels: [],
    difficulty: undefined,
    loopable: undefined,
    importance: "normal",
    urgency: "normal",
    body: "",
    location: { kind: "none" },
    createdAtEpochMilliseconds: 0,
  }
}

const KNOWN: TaskSummaryResult = {
  kind: "known",
  items: [item("TK-2100", "架空の題"), item("TK-7", "別の架空の題")],
  omittedClosedCount: 0,
}

function proseText(chips: RequestChips): string {
  if (chips.kind !== "prose") {
    throw new Error("prose ではない")
  }
  return chips.segments.map((segment) => segment.text).join("")
}

function taskIds(chips: RequestChips): string[] {
  if (chips.kind === "task-chips") {
    return chips.tasks.map((task) => task.id)
  }
  return chips.segments.flatMap((segment) => (segment.kind === "task" ? [segment.task.id] : []))
}

describe("requestChips", () => {
  it.each([
    ["/next-task TK-7", "task-chips", ["TK-7"]],
    ["TK-7 TK-2100", "task-chips", ["TK-7", "TK-2100"]],
    ["/clear", "task-chips", []],
    ["", "task-chips", []],
    ["TK-7、TK-2100", "prose", ["TK-7", "TK-2100"]],
    ["TK-7 と TK-2100", "prose", ["TK-7", "TK-2100"]],
    ["タスク TK-7 を進めて。", "prose", ["TK-7"]],
    ["/next-task TK-7 を急ぎで", "prose", ["TK-7"]],
    ["https://example.com/issues/TK-7 を見て", "prose", []],
  ] as const)("%j は %s で、ID は %j", (text, kind, ids) => {
    const chips = requestChips(text, KNOWN)
    expect(chips.kind).toBe(kind)
    expect(taskIds(chips)).toEqual(ids)
  })

  it("コマンドとタスクIDだけの依頼は、札の列だけ", () => {
    expect(requestChips("/demo-plugin:next-task TK-2100", KNOWN)).toEqual({
      kind: "task-chips",
      command: "/next-task",
      tasks: [{ id: "TK-2100", summary: "架空の題" }],
    })
  })

  it("同じ ID の重複は札の列で初出の順に1つにする", () => {
    const chips = requestChips("TK-7 TK-2100 tk-7", KNOWN)
    expect(taskIds(chips)).toEqual(["TK-7", "TK-2100"])
  })

  it("名前空間の無いコマンドはそのまま出す", () => {
    const chips = requestChips("/loop 5m 様子を見て", undefined)
    expect(chips.command).toBe("/loop")
    expect(chips.kind).toBe("prose")
    expect(proseText(chips)).toBe("5m 様子を見て")
  })

  it("文の途中の ID は地の文に残り、text を連ねると元の文に戻る", () => {
    const text = "逆に TK-7 とかぶるかもしれないけど"
    const chips = requestChips(text, KNOWN)
    expect(proseText(chips)).toBe(text)
    expect(chips).toMatchObject({
      kind: "prose",
      segments: [
        { kind: "text", text: "逆に " },
        { kind: "task", text: "TK-7", task: { id: "TK-7", summary: "別の架空の題" } },
        { kind: "text", text: " とかぶるかもしれないけど" },
      ],
    })
  })

  it.each([
    ["頭", "TK-7 を進めて"],
    ["複数", "TK-7 の次に TK-2100 を見て、tk-7 に戻る"],
    ["字下げつきの行", "    TK-7 の下\n        TK-2100 を見て"],
  ])("ID が%sにあっても text を連ねると元の地の文に戻る", (_name, text) => {
    expect(proseText(requestChips(text, KNOWN))).toBe(text)
  })

  it("コマンドの後ろでも、text を連ねるとコマンドを除いた元の地の文に戻る", () => {
    expect(proseText(requestChips("/next-task TK-7 を急ぎで", KNOWN))).toBe("TK-7 を急ぎで")
  })

  it("小文字の ID は書かれた字のまま text に残り、開く先は一覧の ID", () => {
    const chips = requestChips("tk-2100 を進めて", KNOWN)
    expect(chips).toMatchObject({
      kind: "prose",
      segments: [
        { kind: "task", text: "tk-2100", task: { id: "TK-2100" } },
        { kind: "text", text: " を進めて" },
      ],
    })
  })

  it("一覧に無い ID らしい語は札にせず、地の文に残す", () => {
    const chips = requestChips("TK-999 を見て", KNOWN)
    expect(chips).toEqual({
      kind: "prose",
      command: undefined,
      segments: [{ kind: "text", text: "TK-999 を見て" }],
    })
  })

  it.each([
    ["URL の末尾", "https://example.com/demo/issues/TK-7 を見て"],
    ["パスの途中・末尾", "docs/TK-7/readme と TK-7.md と src/TK-2100 を開いて"],
  ])("%sにある ID は text のまま残す", (_name, text) => {
    const chips = requestChips(text, KNOWN)
    expect(taskIds(chips)).toEqual([])
    expect(proseText(chips)).toBe(text)
  })

  it("独立した ID とパスの中の ID が並ぶときは、独立した方だけを task にする", () => {
    const chips = requestChips("TK-7 と docs/TK-2100/readme を見て", KNOWN)
    expect(taskIds(chips)).toEqual(["TK-7"])
    expect(proseText(chips)).toBe("TK-7 と docs/TK-2100/readme を見て")
  })

  it.each([
    ["コロンの次が空白", "TK-7: 直す"],
    ["コロンの次が行末", "直すのは TK-2100:"],
    ["行頭のコロンつき", "手順\nTK-7: 直す\nTK-2100: 見る"],
  ])("末尾のコロン（%s）の ID は task になり、text を連ねると元の文に戻る", (_name, text) => {
    const chips = requestChips(text, KNOWN)
    expect(taskIds(chips).length).toBeGreaterThan(0)
    expect(proseText(chips)).toBe(text)
  })

  it("末尾のコロンの ID は、コロンを text に残して task にする", () => {
    expect(requestChips("TK-7: 直す", KNOWN)).toMatchObject({
      kind: "prose",
      segments: [
        { kind: "task", text: "TK-7", task: { id: "TK-7" } },
        { kind: "text", text: ": 直す" },
      ],
    })
  })

  it.each([
    ["コロンの次が字", "TK-7:34 を見て"],
    ["前がコロン", "host:TK-7 を見て"],
    ["スラッシュに接する", "TK-7/TK-2100 を見て"],
    ["コロンとスラッシュ", "TK-7://example.com を見て"],
  ])("%sの ID は text のまま残す", (_name, text) => {
    const chips = requestChips(text, KNOWN)
    expect(taskIds(chips)).toEqual([])
    expect(proseText(chips)).toBe(text)
  })

  it.each([
    ["地の文の中", "`TK-7` を見て"],
    ["前だけ", "`TK-7 を見て"],
    ["後ろだけ", "TK-7` を見て"],
    ["コマンドの後ろ", "/next-task `TK-2100` を急ぎで"],
  ])(
    "バッククォートに接する ID（%s）は task にせず、text を連ねると元の文に戻る",
    (_name, text) => {
      const chips = requestChips(text, KNOWN)
      expect(taskIds(chips)).toEqual([])
      expect(proseText(chips)).toBe(text.replace(/^\/next-task /, ""))
    },
  )

  it("一覧が known でないときは ID がどれも text になる", () => {
    for (const tasks of [{ kind: "loading" }, { kind: "unknown" }, { kind: "no-beads" }] as const) {
      const chips = requestChips("TK-2100 を進めて", tasks)
      expect(taskIds(chips)).toEqual([])
      expect(proseText(chips)).toBe("TK-2100 を進めて")
    }
  })

  it("先頭が / でないときはコマンドの札にしない", () => {
    expect(requestChips("ここで /next-task を使う", KNOWN).command).toBeUndefined()
  })

  it.each([
    "/Users/example/projects/demo/a.tsx の 120 行目で落ちる",
    "/Users/example/a.tsxで落ちる",
    "/tmp/a.log を見て",
  ])("パスで始まる依頼（%s）はコマンドの札にせず、地の文を元の文のまま残す", (text) => {
    const chips = requestChips(text, KNOWN)
    expect(chips.command).toBeUndefined()
    expect(proseText(chips)).toBe(text)
  })

  it("頭の1行が指す箱を札にして地の文から抜く。slash コマンドつきはコマンドの次の行を読む", () => {
    const line = "{{map: 架空の箱}} 架空の表示名（大の箱）: 架空の役割"
    const box = { id: "架空の箱", title: "架空の表示名", level: 1, summary: "架空の役割" }

    const plain = requestChips(`${line}\n架空の依頼`, KNOWN)
    expect(plain).toMatchObject({ mapBox: box })
    expect(proseText(plain)).toBe("架空の依頼")
    const withCommand = requestChips(`/next-task 架空の依頼\n${line}`, KNOWN)
    expect(withCommand).toMatchObject({ command: "/next-task", mapBox: box })
    expect(proseText(withCommand)).toBe("架空の依頼")
    expect(requestChips("架空の依頼", KNOWN).mapBox).toBeUndefined()
  })

  it("1行目の字下げは地の文に残し、コマンドの後ろの空白は落とす", () => {
    expect(proseText(requestChips("\n    架空のコード\n        return 1", KNOWN))).toBe(
      "    架空のコード\n        return 1",
    )
    expect(proseText(requestChips("/loop    架空の依頼", KNOWN))).toBe("架空の依頼")
  })

  it("引用の記号は落とし、複数行の地の文は行を保つ", () => {
    expect(proseText(requestChips("> 1行目\n> 2行目", KNOWN))).toBe("1行目\n2行目")
  })
})
