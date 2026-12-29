import { describe, expect, it } from "vitest"

import {
  LABEL_FONT_PX,
  labelWidthPx,
} from "../../../../src/browser/domain/report/timeline-label-width.ts"
import { timelineLayoutOf } from "../../../../src/browser/domain/report/timeline-layout.ts"
import { timelineBlockSchema } from "../../../../src/shared/report/timeline-block.ts"
import { seededRandom } from "../../../fixture/seeded-random.ts"

const levelsOf = (events: readonly { readonly at: string; readonly label: string }[]) =>
  timelineLayoutOf(
    timelineBlockSchema.parse({
      kind: "timeline",
      rows: [{ name: "架空の作業", start: "14:00", end: "16:30" }],
      events,
    }),
  ).events.map((event) => event.level)

describe("timelineLayoutOf の出来事の段", () => {
  const at = (...rows: readonly (readonly [string, string])[]) =>
    rows.map(([time, label]) => ({ at: time, label }))

  it.each([
    [
      "近い時刻の 3 つは、3 つの段に分かれる",
      at(
        ["14:02", "架空の警報に気づく"],
        ["14:05", "架空の連絡を送る"],
        ["14:11", "架空の切り戻しを決める"],
      ),
      [0, 1, 2],
    ],
    [
      "離れた出来事は、どれも 0 段のまま",
      at(["14:00", "開始"], ["15:00", "中間"], ["16:30", "終了"]),
      [0, 0, 0],
    ],
    [
      "前のラベルが終わったあとの出来事は、空いた段へ戻る",
      at(["14:00", "架空の長い出来事の名前"], ["14:05", "近い"], ["16:00", "遠い"]),
      [0, 1, 0],
    ],
    [
      "出てくる順が時刻の順でなくても、入力の順に段を返す",
      at(["14:05", "架空の後の出来事"], ["14:02", "架空の先の出来事"]),
      [1, 0],
    ],
    [
      "名前だけなら収まる近さでも、時刻の字を足した幅で重なるなら次の段へ送る",
      at(["14:00", "ab"], ["14:05", "cd"]),
      [0, 1],
    ],
  ])("%s", (_, events, levels) => {
    expect(levelsOf(events)).toEqual(levels)
  })
})

describe("timelineLayoutOf の出来事のラベルと点線の重なり（生成した入力）", () => {
  const random = seededRandom(3558)
  const cases = Array.from({ length: 1500 }, () => ({
    axisPx: random.int(200, 900),
    events: Array.from({ length: random.int(2, 7) }, () => {
      const minute = random.int(0, 70)
      return {
        at: `${String(10 + Math.floor(minute / 60))}:${String(minute % 60).padStart(2, "0")}`,
        label: random.pick(["架", "a"]).repeat(random.int(1, 30)),
      }
    }),
  }))

  it("どの点線も同じ段か下の段のほかのラベルの字を通らず、同じ段のラベルは重ならない", () => {
    const broken = cases.filter(({ axisPx, events }) => {
      const block = timelineBlockSchema.parse({
        kind: "timeline",
        rows: [{ name: "架空の作業", start: "10:00", end: "11:10" }],
        events,
      })
      const placed = timelineLayoutOf(block, axisPx).events.map((event) => {
        const lineAt = (event.marginLeft / 100) * axisPx
        const width = event.maxWidthPx ?? labelWidthPx(`${event.time} ${event.label}`)
        const offset = LABEL_FONT_PX / 4
        const left = event.side === "start" ? lineAt + offset : lineAt - offset - width
        return { level: event.level, lineAt, left, right: left + width }
      })
      return placed.some((label, at) =>
        placed.some(
          (other, otherAt) =>
            at !== otherAt &&
            ((label.level >= other.level &&
              other.lineAt > label.left &&
              other.lineAt < label.right) ||
              (label.level === other.level &&
                label.left < other.right &&
                other.left < label.right)),
        ),
      )
    })

    expect(broken.slice(0, 1)).toEqual([])
  })
})

describe("timelineLayoutOf の出来事のラベルの幅と置き場", () => {
  const layoutOf = (
    events: readonly { readonly at: string; readonly label: string }[],
    axisPx: number,
  ) =>
    timelineLayoutOf(
      timelineBlockSchema.parse({
        kind: "timeline",
        rows: [{ name: "架空の作業", start: "10:00", end: "11:00" }],
        events,
      }),
      axisPx,
    ).events

  it("軸 390px 相当の幅で 10 分おきの 4 件を置くと、重なるラベルは別の段に分かれる", () => {
    const events = layoutOf(
      [
        { at: "10:05", label: "架空のビルド開始" },
        { at: "10:15", label: "架空のテスト完了" },
        { at: "10:25", label: "架空の修正を送った" },
        { at: "10:35", label: "架空の確認完了" },
      ],
      390,
    )

    expect(events.map((event) => event.level)).toEqual([0, 1, 2, 3])
  })

  it("ラベルは線の同じ側にそろえ、点線は前のラベルより下の段から引く", () => {
    const events = layoutOf(
      [
        { at: "10:50", label: "架空の失敗" },
        { at: "10:52", label: "架空の再開" },
      ],
      390,
    )

    expect(events.map((event) => [event.side, event.level])).toEqual([
      ["start", 0],
      ["start", 1],
    ])
  })

  it("右へ戻したラベルが左へ伸びたままの別のラベルと掛かり合うなら、それも右へ戻す", () => {
    const events = timelineLayoutOf(
      timelineBlockSchema.parse({
        kind: "timeline",
        rows: [{ name: "架空の作業", start: "10:00", end: "11:10" }],
        events: [
          { at: "10:00", label: "架空の警報に気づく" },
          { at: "10:51", label: "架空の切り戻しを決める" },
          { at: "10:55", label: "架空の復旧を確かめる" },
        ],
      }),
      274,
    ).events

    expect(events.map((event) => [event.side, event.level])).toEqual([
      ["start", 0],
      ["start", 1],
      ["start", 2],
    ])
  })

  it("軸の右端に近い出来事は、線の左へ伸ばす", () => {
    const [event] = layoutOf([{ at: "11:00", label: "架空の長めの出来事の名前" }], 390)

    expect(event?.side).toBe("end")
    expect(event?.maxWidthPx).toBeUndefined()
  })

  it("どちらへも収まらない長い名前は、広い側で器の幅に切る", () => {
    const [event] = layoutOf(
      [{ at: "10:30", label: "架空の非常に長い出来事の名前がとても長く続いてしまう場合" }],
      300,
    )

    expect(event?.maxWidthPx).toBeLessThanOrEqual(234)
    expect(event?.maxWidthPx).toBeGreaterThan(0)
  })
})

describe("timelineLayoutOf の目盛り", () => {
  const axisOf = (axisPx: number) =>
    timelineLayoutOf(
      timelineBlockSchema.parse({
        kind: "timeline",
        rows: [{ name: "架空の作業", start: "10:00", end: "11:10" }],
      }),
      axisPx,
    ).axis

  it("広い軸は全部の目盛りを出し、狭い軸は等間隔のまま間引く", () => {
    expect(axisOf(700).map((tick) => tick.label)).toEqual([
      "10:00",
      "10:10",
      "10:20",
      "10:30",
      "10:40",
      "10:50",
      "11:00",
      "11:10",
    ])
    expect(axisOf(262).map((tick) => tick.label)).toEqual([
      "10:00",
      "10:20",
      "10:40",
      "11:00",
      "11:20",
    ])
    expect(axisOf(262).map((tick) => tick.width)).toEqual([25, 25, 25, 25, 0])
  })
})

describe("timelineLayoutOf の行の名前の行数", () => {
  const linesOf = (name: string, axisPx: number) =>
    timelineLayoutOf(
      timelineBlockSchema.parse({ kind: "timeline", rows: [{ name, start: 0, end: 10 }] }),
      axisPx,
    ).nameLines

  it("短い名前は1行で、長い名前は項目名の列と帯の上の幅ごとに折り返す行数を数える", () => {
    expect(linesOf("架空の甲", 700)).toEqual({ wide: 1, stacked: 1 })
    expect(linesOf("架".repeat(30), 260)).toEqual({ wide: 4, stacked: 2 })
  })

  it("数と単位は間で折れないので、1つの塊として行数に入る", () => {
    expect(linesOf("架空の件数 1,234 件の取り込み作業", 700).wide).toBe(3)
    expect(linesOf("置き場の確認 120 msの取り込み作業", 700).wide).toBe(3)
  })

  it("英単語は途中で折れないので、行末の空くぶんも行数に入る", () => {
    expect(linesOf("validation refactoring deployment monitoring", 700).wide).toBe(4)
  })
})

describe("timelineLayoutOf の出来事の時刻の字", () => {
  const timesOf = (
    rows: readonly { start: string | number }[],
    events: readonly (string | number)[],
  ) =>
    timelineLayoutOf(
      timelineBlockSchema.parse({
        kind: "timeline",
        rows: rows.map((row) => ({ name: "架空の作業", ...row })),
        events: events.map((at) => ({ at, label: "架空の出来事" })),
      }),
    ).events.map((event) => event.time)

  it("分の尺度は n分、時刻は HH:MM で書く", () => {
    expect(timesOf([{ start: 0 }], [5, 12.5])).toEqual(["5分", "12.5分"])
    expect(timesOf([{ start: "09:00" }], ["09:05", "14:30"])).toEqual(["09:05", "14:30"])
  })

  it("ISO は同じ日なら時刻だけ、日をまたぐなら日付を添える", () => {
    expect(
      timesOf([{ start: "2026-01-02T09:00" }], ["2026-01-02T09:05", "2026-01-02T10:00"]),
    ).toEqual(["09:05", "10:00"])
    expect(
      timesOf([{ start: "2026-01-02T22:00" }], ["2026-01-02T23:30", "2026-01-03T01:15"]),
    ).toEqual(["1/2 23:30", "1/3 01:15"])
  })

  it("日付だけの図は、12/31 に終わっても出来事に年を添えず、書かれた日が年をまたげば添える", () => {
    const december = { start: "2026-12-01", end: "2026-12-31" }

    expect(timesOf([december], ["2026-12-24"])).toEqual(["12/24"])
    expect(timesOf([december], ["2026-12-24", "2027-01-01"])).toEqual(["2026/12/24", "2027/1/1"])
  })
})

describe("timelineLayoutOf の待つ行の矢印と止まりうる区間", () => {
  const plan = timelineLayoutOf(
    timelineBlockSchema.parse({
      kind: "timeline",
      rows: [
        { name: "架空の検索の改善", start: "2026-11-04", end: "2026-11-15" },
        {
          name: "架空の決済の更新",
          start: "2026-11-08",
          end: "2026-11-18",
          uncertain: { until: "2026-11-22", label: "架空の承認待ち" },
        },
        {
          name: "架空の負荷試験",
          start: "2026-11-16",
          end: "2026-11-22",
          after: ["架空の検索の改善"],
        },
        {
          name: "架空の公開の準備",
          start: "2026-11-23",
          end: "2026-11-30",
          after: ["架空の負荷試験", "架空の決済の更新"],
        },
        {
          name: "架空の公開",
          start: "2026-12-01",
          end: "2026-12-03",
          after: ["架空の公開の準備"],
        },
      ],
    }),
  )
  const rows = plan.lanes.flatMap((lane) => lane.rows)

  it("矢印は待たれる行の終わり（止まりうる区間があればその終わり）からこの行の開始へ、間の行と一言の数を持つ", () => {
    expect(rows.map((row) => row.arrows)).toEqual([
      [],
      [],
      [{ from: 34.29, to: 34.29, rowSpan: 2, laneSpan: 0, labelSpan: 1 }],
      [
        { from: 54.29, to: 54.29, rowSpan: 1, laneSpan: 0, labelSpan: 0 },
        { from: 54.29, to: 54.29, rowSpan: 2, laneSpan: 0, labelSpan: 1 },
      ],
      [{ from: 77.14, to: 77.14, rowSpan: 1, laneSpan: 0, labelSpan: 0 }],
    ])
  })

  it("止まりうる区間は延びた分の後ろの幅と一言で出し、凡例に止まりうる分を足す", () => {
    const uncertain = rows[1]?.track.kind === "bar" ? rows[1].track.uncertain : undefined

    expect(uncertain?.kind === "shown" && uncertain.label).toBe("架空の承認待ち")
    expect(uncertain?.kind === "shown" && uncertain.width).toBeCloseTo(11.43)
    expect(plan.axis.at(-1)?.label).toBe("12/9")
    expect(plan.legend).toEqual([{ swatch: "uncertain", label: "止まりうる分" }])
  })

  it("レーンを跨ぐ矢印は見出しの数を数え、待たれる行が下なら負の向きにする", () => {
    const laned = timelineLayoutOf(
      timelineBlockSchema.parse({
        kind: "timeline",
        rows: [
          { name: "架空の甲", start: 0, end: 10, lane: "架空の役A", after: ["架空の乙"] },
          { name: "架空の乙", start: 10, end: 20, lane: "架空の役B", after: ["架空の丙"] },
          { name: "架空の丙", start: 5, end: 8, lane: "架空の役A" },
        ],
      }),
    )

    expect(laned.lanes.flatMap((lane) => lane.rows.map((row) => [row.name, row.arrows]))).toEqual([
      ["架空の甲", [{ from: 100, to: 0, rowSpan: -2, laneSpan: -1, labelSpan: 0 }]],
      ["架空の丙", []],
      ["架空の乙", [{ from: 40, to: 50, rowSpan: 1, laneSpan: 1, labelSpan: 0 }]],
    ])
  })

  it("描かない行・名前が1つに決まらない行からの矢印は出さない", () => {
    const layout = timelineLayoutOf(
      timelineBlockSchema.parse({
        kind: "timeline",
        rows: [
          { name: "架空の甲", start: "14時", end: "14:10" },
          { name: "架空の乙", start: "14:00", end: "14:10" },
          { name: "架空の乙", start: "14:10", end: "14:20" },
          { name: "架空の丙", start: "14:20", end: "14:30", after: ["架空の甲", "架空の乙"] },
        ],
      }),
    )

    expect(layout.lanes.flatMap((lane) => lane.rows.flatMap((row) => row.arrows))).toEqual([])
  })
})

const tracksOf = (rows: readonly Record<string, unknown>[]) =>
  timelineLayoutOf(timelineBlockSchema.parse({ kind: "timeline", rows })).lanes.flatMap((lane) =>
    lane.rows.map((row) => [row.name, row.track] as const),
  )

const durationsOf = (rows: readonly Record<string, unknown>[]) =>
  tracksOf(rows).map(([, track]) => (track.kind === "bar" ? track.duration : undefined))

const waitsOf = (rows: readonly Record<string, unknown>[]) =>
  tracksOf(rows).map(([name, track]) => [
    name,
    track.kind === "bar" && track.wait.kind === "shown" ? track.wait.label : undefined,
  ])

describe("timelineLayoutOf の行の並び", () => {
  it("群の無い行は、書いた順が先でも群のある行のあとに並べる", () => {
    const layout = timelineLayoutOf(
      timelineBlockSchema.parse({
        kind: "timeline",
        rows: [
          { name: "架空の甲", start: 0, end: 5 },
          { name: "架空の乙", start: 5, end: 10, lane: "架空の役A" },
          { name: "架空の丙", start: 10, end: 20, lane: "架空の役B" },
        ],
      }),
    )

    expect(layout.lanes.map((lane) => [lane.lane, lane.rows.map((row) => row.name)])).toEqual([
      ["架空の役A", ["架空の乙"]],
      ["架空の役B", ["架空の丙"]],
      ["", ["架空の甲"]],
    ])
  })
})

describe("timelineLayoutOf の行の状態の塗り", () => {
  const incident = (emphasis: readonly string[]) =>
    timelineLayoutOf(
      timelineBlockSchema.parse({
        kind: "timeline",
        rows: [
          { name: "架空の集計（停止）", start: "01:00", end: "03:00", tone: "ng" },
          { name: "架空のバックアップ", start: "03:00", end: "03:30", tone: "warn" },
          { name: "架空の気づき", start: "03:10", tone: "warn" },
          { name: "架空の集計（再開）", start: "03:30", end: "04:00", tone: "ok" },
          { name: "架空の通常の集計", start: "04:00", end: "04:30" },
        ],
        emphasis,
      }),
    )
  const paintsOf = (layout: ReturnType<typeof timelineLayoutOf>) =>
    layout.lanes.flatMap((lane) => lane.rows.map((row) => [row.name, row.track.paint]))

  it("tone を書いた行は帯も一点もその語で塗り、省いた行は plain・emphasis の行は emphasis", () => {
    expect(paintsOf(incident(["架空の通常の集計"]))).toEqual([
      ["架空の集計（停止）", "ng"],
      ["架空のバックアップ", "warn"],
      ["架空の気づき", "warn"],
      ["架空の集計（再開）", "ok"],
      ["架空の通常の集計", "emphasis"],
    ])
    expect(paintsOf(incident([])).at(-1)).toEqual(["架空の通常の集計", "plain"])
  })

  it("emphasis と tone を同じ行に書くと、状態の語で塗り、凡例に注目を出さない", () => {
    const layout = incident(["架空の集計（停止）"])

    expect(paintsOf(layout)[0]).toEqual(["架空の集計（停止）", "ng"])
    expect(layout.legend.map((item) => item.swatch)).not.toContain("emphasis")
  })

  it("状態の色で塗った行も emphasis なら印を持ち、凡例に注目の行を出す", () => {
    const layout = incident(["架空の集計（停止）"])

    expect(layout.lanes.flatMap((lane) => lane.rows).map((row) => row.emphasized)[0]).toBe(true)
    expect(layout.legend[0]).toEqual({ swatch: "emphasis-mark", label: "注目の行" })
  })

  it("凡例は使った状態の語だけを、注目・ほかの後ろに ok・warn・ng の順で出す", () => {
    expect(incident(["架空の通常の集計"]).legend).toEqual([
      { swatch: "emphasis", label: "注目" },
      { swatch: "plain", label: "ほか" },
      { swatch: "ok", label: "正常" },
      { swatch: "warn", label: "注意" },
      { swatch: "ng", label: "異常" },
      { swatch: "point", label: "一点" },
    ])
    expect(
      timelineLayoutOf(
        timelineBlockSchema.parse({
          kind: "timeline",
          rows: [
            { name: "架空の甲", start: 0, end: 10, tone: "ng" },
            { name: "架空の乙", start: 10, end: 20 },
          ],
        }),
      ).legend,
    ).toEqual([{ swatch: "ng", label: "異常" }])
  })
})

describe("timelineLayoutOf の所要の字", () => {
  it("clock は時間と分、分の尺度は分、ISO は日と時間で書く", () => {
    expect(durationsOf([{ name: "甲", start: "14:00", end: "15:05" }])).toEqual(["1時間5分"])
    expect(durationsOf([{ name: "甲", start: "14:00", end: "14:25" }])).toEqual(["25分"])
    expect(durationsOf([{ name: "甲", start: 10, end: 35 }])).toEqual(["25分"])
    expect(durationsOf([{ name: "甲", start: "2026-11-20", end: "2026-11-22T03:00" }])).toEqual([
      "2日3時間",
    ])
  })

  it("日付だけの図は終わりの日を数え、延びた分も最後の日までを数える", () => {
    expect(
      durationsOf([
        { name: "甲", start: "2026-03-01", end: "2026-03-03" },
        { name: "乙", start: "2026-03-15", end: "2026-03-19", extra: ["2026-03-20"] },
        { name: "丙", start: "2026-03-31", end: "2026-03-31" },
      ]),
    ).toEqual(["3日", "6日", "1日"])
  })

  it("日付だけの図で終わりが開始の前の日の行は、帯にせず飛ばす", () => {
    expect(
      durationsOf([
        { name: "甲", start: "2026-03-04", end: "2026-03-03" },
        { name: "乙", start: "2026-03-05", end: "2026-03-05" },
      ]),
    ).toEqual(["1日"])
  })

  it("延びた分があれば最後までの長さにし、一点の行には付けない", () => {
    expect(
      durationsOf([
        { name: "甲", start: "14:00", end: "14:10", extra: ["14:30"] },
        { name: "乙", start: "14:40" },
      ]),
    ).toEqual(["30分", undefined])
  })
})

describe("timelineLayoutOf の待ちの区間", () => {
  const parallel = [
    { name: "型検査", start: "02:10", end: "03:00", lane: "検査" },
    { name: "テスト", start: "02:10", end: "04:30", lane: "検査" },
    { name: "ビルド", start: "04:30", end: "05:00", lane: "出荷", after: ["型検査", "テスト"] },
  ]

  it("並列の2行を待つ行があるとき、先に終わる側だけに出て、待つ相手の無い行には出ない", () => {
    expect(waitsOf(parallel)).toEqual([
      ["型検査", "1時間30分"],
      ["テスト", undefined],
      ["ビルド", undefined],
    ])
  })

  it("延びた分があれば、その最後から測る", () => {
    expect(
      waitsOf([
        { name: "甲", start: "14:00", end: "14:10", extra: ["14:20"] },
        { name: "乙", start: "14:50", end: "15:00", after: ["甲"] },
      ]),
    ).toEqual([
      ["甲", "30分"],
      ["乙", undefined],
    ])
  })

  it("日付だけの図は終わりの日の翌日から数え、翌日に始まる行の前には出ない", () => {
    expect(
      waitsOf([
        { name: "甲", start: "2026-03-01", end: "2026-03-03" },
        { name: "乙", start: "2026-03-04", end: "2026-03-05", after: ["甲"] },
        { name: "丙", start: "2026-03-08", end: "2026-03-08", after: ["乙"] },
      ]),
    ).toEqual([
      ["甲", undefined],
      ["乙", "2日"],
      ["丙", undefined],
    ])
  })

  it("止まりうる区間のある行には出さず、凡例の待ちも出ない", () => {
    const rows = [
      {
        name: "甲",
        start: "14:00",
        end: "14:10",
        uncertain: { until: "14:20", label: "承認待ち" },
      },
      { name: "乙", start: "14:50", end: "15:00", after: ["甲"] },
    ]

    expect(waitsOf(rows).map(([, wait]) => wait)).toEqual([undefined, undefined])
    expect(
      timelineLayoutOf(timelineBlockSchema.parse({ kind: "timeline", rows })).legend.map(
        (item) => item.swatch,
      ),
    ).not.toContain("wait")
  })

  it("待ちがあれば凡例に待ちを足す", () => {
    const { legend } = timelineLayoutOf(
      timelineBlockSchema.parse({ kind: "timeline", rows: parallel }),
    )

    expect(legend).toContainEqual({ swatch: "wait", label: "待ち" })
  })
})

describe("timelineLayoutOf", () => {
  const block = timelineBlockSchema.parse({
    kind: "timeline",
    rows: [
      { name: "架空の甲", start: "10:00", end: "10:10", extra: ["10:15"], lane: "架空の役" },
      { name: "架空の乙", start: "10:10" },
      { name: "架空の丙", start: "10:10", end: "10:20" },
    ],
    events: [{ at: "10:12", label: "架空の出来事" }],
    emphasis: ["架空の甲"],
  })

  it("行・出来事の名前と時刻が全部、値に残る", () => {
    const layout = timelineLayoutOf(block)

    expect(layout.lanes.flatMap((lane) => lane.rows.map((row) => row.name)).toSorted()).toEqual(
      ["架空の乙", "架空の丙", "架空の甲"].toSorted(),
    )
    expect(layout.events.map((event) => event.label)).toEqual(["架空の出来事"])
    expect(layout.legend.map((item) => item.swatch)).toEqual([
      "emphasis",
      "plain",
      "extra",
      "point",
      "event",
    ])
  })

  it("状態の語が無ければ、凡例に状態の見本を出さない", () => {
    expect(timelineLayoutOf(block).legend.map((item) => item.label)).toEqual([
      "注目",
      "ほか",
      "延びた分",
      "一点",
      "出来事",
    ])
  })

  it("行を 1 つ落とすと、残る名前の確かめが落ちる", () => {
    const dropped = timelineLayoutOf({ ...block, rows: block.rows.slice(1) })

    expect(dropped.lanes.flatMap((lane) => lane.rows.map((row) => row.name))).not.toContain(
      "架空の甲",
    )
  })
})
