import { describe, expect, it } from "vitest"

import {
  changeWorkflowSetting,
  readWorkflowEntries,
  readWorkflowSetting,
  type TwConfigPort,
  type TwOutcome,
  type WorkflowSettingPlace,
} from "../../../../src/server/workflow-setting/core/workflow-setting-reading.ts"
import type {
  WorkflowSettingField,
  WorkflowSettingView,
} from "../../../../src/shared/workflow-setting/workflow-setting.ts"

const PLACE: WorkflowSettingPlace = {
  worktreeName: "架空の作業ツリー",
  configPathOf: (relativePath) => `/架空/根/${relativePath}`,
  twLocation: "/架空/取り込み/bin/tw",
}

const REPOSITORY = {
  worktreeName: "架空の作業ツリー",
  configPath: "/架空/根/.tw/config.toml",
}

const SCHEMA = {
  schema: 2,
  keys: [
    {
      key: "steps",
      label: "並び",
      description: "並びの説明",
      kind: "steps",
      default: ["架空:一つ目"],
      values: [
        { value: "架空:一つ目", label: "一つ目", title: "架空の一つ目", description: "" },
        // 日本語の名前を返さない古い `tw` の候補。
        { value: "架空:二つ目", label: "二つ目", description: "" },
      ],
    },
  ],
}

const SCHEMA_1 = {
  schema: 1,
  default_word: "既定の語",
  none_word: "なしの語",
  keys: [
    {
      key: "flow",
      label: "流れの名",
      description: "流れの説明",
      kind: "choice",
      default: "first",
      values: [{ value: "first", label: "一つ目", description: "一つ目の説明" }],
    },
  ],
}

function configJson(keys: readonly { key: string; value: unknown }[]): string {
  return JSON.stringify({
    config: ".tw/config.toml",
    keys: keys.map((entry) => ({ ...entry, source: "config" })),
  })
}

const CONFIG_JSON = configJson([
  { key: "verify", value: "架空の検証" },
  { key: "steps", value: ["架空:二つ目"] },
])

const ENTRIES_JSON = JSON.stringify({
  entries: [
    { value: "架空の入口", label: "入口", title: "架空の入口の題", description: "説明" },
    { value: "架空の別口", label: "別口", title: "架空の別口の題", description: "" },
  ],
})

function ran(exitCode: number, stdout: string, stderr = ""): TwOutcome {
  return { kind: "ran", exitCode, stdout, stderr }
}

function fieldsOf(view: WorkflowSettingView): readonly WorkflowSettingField[] {
  return view.kind === "available" ? view.sections.flatMap((section) => section.fields) : []
}

/** セクションごとの見出しの名前（見出しが無ければ空）と、欄の key の並び。 */
function outlineOf(view: WorkflowSettingView): readonly (readonly [string, readonly string[]])[] {
  return view.kind === "available"
    ? view.sections.map((section) => [
        section.heading.kind === "shown" ? section.heading.label : "",
        section.fields.map((field) => field.key),
      ])
    : []
}

function readonlyEntry(key: string, presentation: object = {}): object {
  return { key, label: `${key}の名`, description: "", kind: "readonly", ...presentation }
}

function choiceEntry(key: string, presentation: object = {}): object {
  return {
    key,
    label: `${key}の名`,
    description: "",
    kind: "choice",
    default: "甲",
    values: [
      { value: "甲", label: "甲の名", description: "" },
      { value: "乙", label: "乙の名", description: "" },
    ],
    ...presentation,
  }
}

function commandEntry(key: string, presentation: object = {}): object {
  return {
    key,
    label: `${key}の名`,
    description: "",
    kind: "command",
    default: "なし",
    ...presentation,
  }
}

async function readSchema(schema: object): Promise<WorkflowSettingView> {
  return readWorkflowSetting(
    portOf({ schema: ran(0, JSON.stringify(schema)), config: ran(0, configJson([])) }),
    PLACE,
  )
}

function portOf(
  outcomes: Partial<Record<"schema" | "config" | "set" | "entries", TwOutcome>>,
): TwConfigPort & { readonly sets: (readonly [string, string])[] } {
  const sets: (readonly [string, string])[] = []
  return {
    sets,
    schema: () => Promise.resolve(outcomes.schema ?? ran(0, JSON.stringify(SCHEMA))),
    config: () => Promise.resolve(outcomes.config ?? ran(0, CONFIG_JSON)),
    entries: () => Promise.resolve(outcomes.entries ?? ran(0, ENTRIES_JSON)),
    set: (key, value) => {
      sets.push([key, value])
      return Promise.resolve(outcomes.set ?? ran(0, `SET\t${key}\t${value}`))
    },
  }
}

describe("readWorkflowEntries", () => {
  it("entries を value と title に畳む", async () => {
    expect(await readWorkflowEntries(portOf({}))).toEqual([
      { value: "架空の入口", title: "架空の入口の題" },
      { value: "架空の別口", title: "架空の別口の題" },
    ])
  })

  it("空の一覧は空", async () => {
    const port = portOf({ entries: ran(0, JSON.stringify({ entries: [] })) })

    expect(await readWorkflowEntries(port)).toEqual([])
  })

  it("tw が無い・古い（終了コード2）・壊れた JSON・形違いは空", async () => {
    const outcomes: TwOutcome[] = [
      { kind: "missing" },
      ran(2, "", "unrecognized arguments: --entries"),
      ran(0, "JSON でない"),
      ran(0, JSON.stringify({ entries: [{ value: 1 }] })),
    ]

    const results = await Promise.all(
      outcomes.map((entries) => readWorkflowEntries(portOf({ entries }))),
    )

    expect(results).toEqual([[], [], [], []])
  })
})

describe("readWorkflowSetting", () => {
  it("tw が起動できなければ tw-missing で、探した場所を添える", async () => {
    const view = await readWorkflowSetting(portOf({ schema: { kind: "missing" } }), PLACE)

    expect(view).toEqual({
      kind: "unavailable",
      repository: REPOSITORY,
      reason: "tw-missing",
      detail: "/架空/取り込み/bin/tw",
    })
  })

  it("--schema の失敗は原因ごとに別の理由になる", async () => {
    const outcomes = [
      ran(2, "", "unrecognized arguments: --schema"),
      ran(1, "", "tw: 架空の異常\n続き"),
      ran(1, ""),
      ran(0, "JSON でない"),
      ran(0, JSON.stringify({ schema: "二" })),
      ran(0, JSON.stringify(SCHEMA_1)),
      ran(0, JSON.stringify({ ...SCHEMA, schema: 3 })),
    ]

    const views = await Promise.all(
      outcomes.map(async (schema) => {
        const view = await readWorkflowSetting(portOf({ schema }), PLACE)
        return view.kind === "unavailable" ? [view.reason, view.detail] : view.kind
      }),
    )

    expect(views).toEqual([
      ["schema-outdated", ""],
      ["schema-failed", "終了コード 1: tw: 架空の異常"],
      ["schema-failed", "終了コード 1"],
      ["schema-unreadable", ""],
      ["schema-unreadable", ""],
      ["schema-outdated", ""],
      ["schema-newer", ""],
    ])
  })

  it("--schema が時間内に返らなければ timeout", async () => {
    const view = await readWorkflowSetting(portOf({ schema: { kind: "timeout" } }), PLACE)

    expect(view).toMatchObject({ kind: "unavailable", reason: "timeout" })
  })

  it("--json が時間内に返らなければ、終了コードでなく timeout と言う", async () => {
    const view = await readWorkflowSetting(portOf({ config: { kind: "timeout" } }), PLACE)

    expect(view).toMatchObject({ kind: "unavailable", reason: "timeout" })
  })

  it("tw config が MISSING（終了コード6）なら config-missing", async () => {
    const view = await readWorkflowSetting(
      portOf({ config: ran(6, "MISSING\t.tw/config.toml") }),
      PLACE,
    )

    expect(view).toMatchObject({ kind: "unavailable", reason: "config-missing" })
  })

  it("tw config が失敗すれば config-unreadable で、理由は stderr でなく終了コードの意味で言う", async () => {
    const exitCodes = [3, 2, 1]

    const details = await Promise.all(
      exitCodes.map(async (exitCode) => {
        const view = await readWorkflowSetting(
          portOf({ config: ran(exitCode, "", "stderr の文は使わない\n") }),
          PLACE,
        )
        return view.kind === "unavailable" ? [view.reason, view.detail] : view.kind
      }),
    )

    expect(details).toEqual([
      ["config-unreadable", "設定ファイルが不正で、tw が読めない"],
      ["config-unreadable", "tw が config --json を知らない古い版"],
      ["config-unreadable", "終了コード 1"],
    ])
  })

  it("終了コード0でも出力が JSON として読めなければ config-unreadable", async () => {
    const outputs = ["JSON でない", JSON.stringify({ keys: [] })]

    const reasons = await Promise.all(
      outputs.map(async (config) => {
        const view = await readWorkflowSetting(portOf({ config: ran(0, config) }), PLACE)
        return view.kind === "unavailable" ? view.reason : view.kind
      }),
    )

    expect(reasons).toEqual(["config-unreadable", "config-unreadable"])
  })

  it("読めれば、steps の欄を config の値の配列で描き、title の無い候補は label で埋める", async () => {
    const view = await readWorkflowSetting(
      portOf({
        config: ran(0, configJson([{ key: "steps", value: ["架空:二つ目", "架空:消えた"] }])),
      }),
      PLACE,
    )

    expect(view).toEqual({
      kind: "available",
      repository: REPOSITORY,
      sections: [
        {
          heading: { kind: "none" },
          fields: [
            {
              kind: "steps",
              key: "steps",
              label: "並び",
              description: "並びの説明",
              values: [
                { value: "架空:一つ目", label: "一つ目", title: "架空の一つ目", description: "" },
                { value: "架空:二つ目", label: "二つ目", title: "二つ目", description: "" },
              ],
              current: ["架空:二つ目", "架空:消えた"],
            },
          ],
        },
      ],
    })
  })

  it("steps の値が config に無い・文字列の配列でなければ default を使う", async () => {
    const outputs = [configJson([]), configJson([{ key: "steps", value: "壊れた" }])]

    const currents = await Promise.all(
      outputs.map(async (config) => {
        const view = await readWorkflowSetting(portOf({ config: ran(0, config) }), PLACE)
        return fieldsOf(view)[0]?.current
      }),
    )

    expect(currents).toEqual([["架空:一つ目"], ["架空:一つ目"]])
  })

  it("読まない kind の欄は読み飛ばし、読める欄だけを返す", async () => {
    const fixed = { key: "架空の固定", label: "固定", kind: "架空の種類" }
    const mixed = { ...SCHEMA, keys: [...SCHEMA.keys, fixed] }

    const view = await readWorkflowSetting(portOf({ schema: ran(0, JSON.stringify(mixed)) }), PLACE)

    expect(fieldsOf(view).map((field) => field.key)).toEqual(["steps"])
  })

  it("読める欄が無ければセクションは空で、読めない面にしない", async () => {
    const onlyFixed = {
      schema: 2,
      groups: [{ id: "架空の群", label: "群" }],
      keys: [{ key: "架空の固定", kind: "架空の種類", group: "架空の群" }],
    }

    const view = await readWorkflowSetting(
      portOf({ schema: ran(0, JSON.stringify(onlyFixed)) }),
      PLACE,
    )

    expect(view).toEqual({ kind: "available", repository: REPOSITORY, sections: [] })
  })

  it("steps・choice・readonly・command の欄を schema の順に返す", async () => {
    const schema = {
      schema: 2,
      keys: [
        ...SCHEMA.keys,
        {
          key: "架空の選択",
          label: "選択",
          description: "選択の説明",
          kind: "choice",
          default: "a",
          values: [
            { value: "a", label: "甲", description: "甲の説明" },
            { value: "b", label: "乙", description: "乙の説明" },
          ],
        },
        { key: "架空の固定", label: "固定", description: "", kind: "readonly" },
        {
          key: "架空の命令",
          label: "命令",
          description: "命令の説明",
          kind: "command",
          default: "なし",
        },
      ],
    }
    const config = configJson([
      { key: "steps", value: ["架空:二つ目"] },
      { key: "架空の選択", value: "b" },
      { key: "架空の命令", value: "架空の命令行" },
      { key: "架空の固定", value: "固定の値" },
    ])

    const view = await readWorkflowSetting(
      portOf({ schema: ran(0, JSON.stringify(schema)), config: ran(0, config) }),
      PLACE,
    )

    expect(fieldsOf(view).map((field) => field.kind)).toEqual([
      "steps",
      "choice",
      "readonly",
      "command",
    ])
    expect(fieldsOf(view).slice(1)).toEqual([
      {
        kind: "choice",
        key: "架空の選択",
        label: "選択",
        description: "選択の説明",
        values: [
          { value: "a", label: "甲", description: "甲の説明" },
          { value: "b", label: "乙", description: "乙の説明" },
        ],
        current: "b",
      },
      {
        kind: "readonly",
        key: "架空の固定",
        label: "固定",
        description: "",
        current: "固定の値",
      },
      {
        kind: "command",
        key: "架空の命令",
        label: "命令",
        description: "命令の説明",
        current: "架空の命令行",
      },
    ])
  })

  it("readonly の値は1行の文字列にする（無い・null は -、数・真偽値・配列・入れ子）", async () => {
    const schema = {
      schema: 2,
      keys: [
        "文字列",
        "数",
        "真偽値",
        "配列",
        "空の配列",
        "入れ子",
        "配列の入れ子",
        "null",
        "欠け",
      ].map((key) => ({ key, label: key, description: "", kind: "readonly" })),
    }
    const config = configJson([
      { key: "文字列", value: "架空の文字列" },
      { key: "数", value: 12 },
      { key: "真偽値", value: false },
      { key: "配列", value: ["甲", 2, true] },
      { key: "空の配列", value: [] },
      { key: "入れ子", value: { 甲: 1 } },
      { key: "配列の入れ子", value: [{ 乙: 2 }, "丙"] },
      { key: "null", value: null },
    ])

    const view = await readWorkflowSetting(
      portOf({ schema: ran(0, JSON.stringify(schema)), config: ran(0, config) }),
      PLACE,
    )

    expect(fieldsOf(view).map((field) => [field.key, field.current])).toEqual([
      ["文字列", "架空の文字列"],
      ["数", "12"],
      ["真偽値", "false"],
      ["配列", "甲, 2, true"],
      ["空の配列", "-"],
      ["入れ子", '{"甲":1}'],
      ["配列の入れ子", '{"乙":2}, 丙'],
      ["null", "-"],
      ["欠け", "-"],
    ])
  })

  it("--json に値が無い、または文字列でない choice・command は default が current になる", async () => {
    const schema = {
      schema: 2,
      keys: [
        {
          key: "架空の選択",
          label: "選択",
          description: "",
          kind: "choice",
          default: "a",
          values: [{ value: "a", label: "甲", description: "" }],
        },
        { key: "架空の命令", label: "命令", description: "", kind: "command", default: "なし" },
      ],
    }
    const configs = [configJson([]), configJson([{ key: "架空の命令", value: ["配列"] }])]

    const currents = await Promise.all(
      configs.map(async (config) => {
        const view = await readWorkflowSetting(
          portOf({ schema: ran(0, JSON.stringify(schema)), config: ran(0, config) }),
          PLACE,
        )
        return fieldsOf(view).map((field) => (field.kind === "steps" ? "" : field.current))
      }),
    )

    expect(currents).toEqual([
      ["a", "なし"],
      ["a", "なし"],
    ])
  })

  it.each([
    ["readonly の label が欠けた", { key: "架空の固定", description: "", kind: "readonly" }],
    [
      "choice の values が欠けた",
      { key: "架空の選択", label: "選択", description: "", kind: "choice", default: "a" },
    ],
    ["形の崩れた steps", { key: "steps", kind: "steps" }],
  ])("%s欄があると欄は作られず schema-unreadable になる", async (_, field) => {
    const broken = { schema: 2, keys: [field] }

    const view = await readWorkflowSetting(
      portOf({ schema: ran(0, JSON.stringify(broken)) }),
      PLACE,
    )

    expect(view).toEqual({
      kind: "unavailable",
      repository: REPOSITORY,
      reason: "schema-unreadable",
      detail: "",
    })
  })
})

describe("readWorkflowSetting の群と使う条件", () => {
  it("群の表の順に見出しのあるセクションを組み、中は keys の順で、注・使う条件・打たない値を渡す", async () => {
    const view = await readSchema({
      schema: 2,
      groups: [
        { id: "checks", label: "検査", note: "検査の注" },
        { id: "progress", label: "進め方" },
      ],
      keys: [
        choiceEntry("flow", { group: "progress" }),
        { ...SCHEMA.keys[0], group: "progress", when: { key: "flow", values: ["甲"] } },
        commandEntry("verify", { group: "checks", off: "なし" }),
      ],
    })

    expect(view.kind === "available" ? view.sections : view.kind).toEqual([
      {
        heading: { kind: "shown", label: "検査", note: "検査の注" },
        fields: [
          {
            kind: "command",
            key: "verify",
            label: "verifyの名",
            description: "",
            current: "なし",
            off: "なし",
          },
        ],
      },
      {
        heading: { kind: "shown", label: "進め方" },
        fields: [
          expect.objectContaining({ key: "flow", kind: "choice" }),
          expect.objectContaining({
            key: "steps",
            kind: "steps",
            when: { key: "flow", values: ["甲"] },
          }),
        ],
      },
    ])
  })

  it("群の表を返さない schema は、見出しの無いセクション1つに keys の順で全欄を入れる", async () => {
    const view = await readSchema({
      schema: 2,
      keys: [readonlyEntry("甲"), commandEntry("乙", { group: "架空の群" }), choiceEntry("丙")],
    })

    expect(outlineOf(view)).toEqual([["", ["甲", "乙", "丙"]]])
  })

  it("群に入らない欄は先頭の見出しの無いセクションに入れ、欄の無い群は出さず、同じ id の群は最初の行を使う", async () => {
    const view = await readSchema({
      schema: 2,
      groups: [
        { id: "甲群", label: "甲群" },
        { id: "空群", label: "空群" },
        { id: "甲群", label: "甲群の二度目" },
      ],
      keys: [
        readonlyEntry("甲", { group: "甲群" }),
        readonlyEntry("乙"),
        readonlyEntry("丙", { group: "表に無い群" }),
        readonlyEntry("丁", { group: "甲群" }),
      ],
    })

    expect(outlineOf(view)).toEqual([
      ["", ["乙", "丙"]],
      ["甲群", ["甲", "丁"]],
    ])
  })

  it("使う条件は、自分以外の使う条件を持たない choice の欄を指し、値が当たるときだけ、当たる値に絞って残す", async () => {
    const view = await readSchema({
      schema: 2,
      keys: [
        choiceEntry("flow"),
        choiceEntry("自分を指す", { when: { key: "自分を指す", values: ["甲"] } }),
        commandEntry("命令"),
        readonlyEntry("choice でない欄を指す", { when: { key: "命令", values: ["なし"] } }),
        readonlyEntry("条件を持つ欄を指す", { when: { key: "自分を指す", values: ["甲"] } }),
        readonlyEntry("無い欄を指す", { when: { key: "無い欄", values: ["甲"] } }),
        readonlyEntry("値が当たらない", { when: { key: "flow", values: ["丙"] } }),
        readonlyEntry("一部の値が当たる", { when: { key: "flow", values: ["乙", "丙"] } }),
        readonlyEntry("当たる", { when: { key: "flow", values: ["甲", "乙"] } }),
      ],
    })

    expect(
      fieldsOf(view).map((field) => [field.key, "when" in field ? field.when : "いつも"]),
    ).toEqual([
      ["flow", "いつも"],
      ["自分を指す", "いつも"],
      ["命令", "いつも"],
      ["choice でない欄を指す", "いつも"],
      ["条件を持つ欄を指す", "いつも"],
      ["無い欄を指す", "いつも"],
      ["値が当たらない", "いつも"],
      ["一部の値が当たる", { key: "flow", values: ["乙"] }],
      ["当たる", { key: "flow", values: ["甲", "乙"] }],
    ])
  })

  it.each([
    ["群の表が配列でない", "壊れた群"],
    ["群の表の行の形が違う", [{ id: "甲群", label: 1 }]],
  ])(
    "%s・形の違う group・when・off があっても、その属性が無いものとして面を返す",
    async (_, groups) => {
      const view = await readSchema({
        schema: 2,
        groups,
        keys: [
          readonlyEntry("甲", { group: "甲群" }),
          readonlyEntry("乙", { group: 1 }),
          readonlyEntry("丙", { when: "壊れた条件" }),
          readonlyEntry("丁", { when: { key: 1, values: ["甲"] } }),
          commandEntry("戊", { off: 2 }),
          commandEntry("己", { off: "" }),
        ],
      })

      expect(outlineOf(view)).toEqual([["", ["甲", "乙", "丙", "丁", "戊", "己"]]])
      expect(fieldsOf(view).filter((field) => "when" in field || "off" in field)).toEqual([])
    },
  )
})

describe("changeWorkflowSetting", () => {
  it("SET なら読み直した面を返す", async () => {
    const port = portOf({})

    const change = await changeWorkflowSetting(port, PLACE, "steps", '["架空:二つ目"]')

    expect(port.sets).toEqual([["steps", '["架空:二つ目"]']])
    expect(change).toMatchObject({ kind: "view", view: { kind: "available" } })
  })

  it("語彙の外（終了コード2）なら failed で、stderr の1行目を添える", async () => {
    const change = await changeWorkflowSetting(
      portOf({ set: ran(2, "", "tw config set: 架空の値 は語彙の外\n") }),
      PLACE,
      "steps",
      "架空の値",
    )

    expect(change).toEqual({
      kind: "failed",
      key: "steps",
      message: "tw config set: 架空の値 は語彙の外",
    })
  })

  it("時間内に返らなければ failed で、終了コード -1 とは言わず、書けたか分からないと言う", async () => {
    const change = await changeWorkflowSetting(
      portOf({ set: { kind: "timeout" } }),
      PLACE,
      "steps",
      "[]",
    )

    expect(change).toMatchObject({ kind: "failed", key: "steps" })
    expect(change.kind === "failed" ? change.message : "").toContain("書けたかは分からない")
    expect(change.kind === "failed" ? change.message : "").not.toContain("-1")
  })

  it.each([
    ["設定が無い（終了コード6）", ran(6, "MISSING\t.tw/config.toml"), "config-missing"],
    ["tw が起動できない", { kind: "missing" } as const, "tw-missing"],
  ])("%s なら %s の面", async (_, set, reason) => {
    const change = await changeWorkflowSetting(portOf({ set }), PLACE, "steps", "[]")

    expect(change).toMatchObject({ kind: "view", view: { kind: "unavailable", reason } })
  })
})
