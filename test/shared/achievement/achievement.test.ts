import { describe, expect, it } from "vitest"

import {
  achievementReflectionRequestText,
  nextDateKey,
  previousDateKey,
  resolveAchievementDateKey,
  type DiaryMaterialTask,
} from "../../../src/shared/achievement/achievement.ts"
import { dateKey } from "../../fixture/date-key.ts"

// ここで使う日付・タスクはすべて手で書いた架空のもの（実物の履歴・リポジトリの記録は使わない）。

describe("previousDateKey / nextDateKey", () => {
  it("前後の日を1日ぶんだけ動かす", () => {
    expect(previousDateKey(dateKey("2026-09-24"))).toBe("2026-09-23")
    expect(nextDateKey(dateKey("2026-09-24"))).toBe("2026-09-25")
  })

  it("月・年をまたぐ", () => {
    expect(previousDateKey(dateKey("2026-10-01"))).toBe("2026-09-30")
    expect(nextDateKey(dateKey("2026-12-31"))).toBe("2027-01-01")
  })
})

describe("resolveAchievementDateKey", () => {
  const TODAY = dateKey("2026-09-24")

  const chosen = (date: string) => ({ kind: "chosen", date: dateKey(date) }) as const

  it("選んだ正しい日付キーはそのまま", () => {
    expect(resolveAchievementDateKey(chosen("2026-09-20"), TODAY)).toBe("2026-09-20")
  })

  it("今日そのものを選んでもそのまま", () => {
    expect(resolveAchievementDateKey(chosen(TODAY), TODAY)).toBe(TODAY)
  })

  it("今日を選んだ・今日より先のときは今日に倒す", () => {
    expect(resolveAchievementDateKey({ kind: "today" }, TODAY)).toBe(TODAY)
    expect(resolveAchievementDateKey(chosen("2026-09-25"), TODAY)).toBe(TODAY)
  })
})

function materialTask(
  id: string,
  summary: string,
  minute = 0,
  marks: Partial<Pick<DiaryMaterialTask, "dropped" | "fromDraft">> = {},
): DiaryMaterialTask {
  return {
    id,
    summary,
    dropped: false,
    fromDraft: false,
    ...marks,
    closedAtEpochMilliseconds: minute * 60_000,
    closedAtLabel: `10:${String(minute % 60).padStart(2, "0")}`,
  }
}

const ONE_TASK: readonly DiaryMaterialTask[] = [materialTask("T-1", "架空のタスク")]

const NO_PARAGRAPHS: readonly string[] = []

describe("achievementReflectionRequestText", () => {
  const BASE = {
    date: dateKey("2026-09-24"),
    today: dateKey("2026-09-24"),
    materialTasks: ONE_TASK,
    graduations: [],
    milestones: [],
    sameDayParagraphs: NO_PARAGRAPHS,
  }

  it("今日の依頼文を、終えたタスクの数と一覧としおりの頼みで組む", () => {
    const text = achievementReflectionRequestText({
      ...BASE,
      materialTasks: [materialTask("T-100", "架空のタスク1", 5)],
    })
    expect(text).toContain(
      "今日の成果を一緒に振り返って、この日の日記を書いてほしい。終えたタスクは 1 件。",
    )
    expect(text).toContain("- 10:05 T-100 架空のタスク1")
  })

  it("この日の名前とできるようになったことの上限を頼み、取り下げを選ばない頼みを持つ", () => {
    const text = achievementReflectionRequestText(BASE)
    expect(text).toContain("dayName）は14字まで")
    expect(text).toContain("abilities）は1〜3件で、各40字まで")
    expect(text).toContain("［取り下げ］のタスクは選ばない")
  })

  it("昨日・それより前の言い方", () => {
    const yesterday = achievementReflectionRequestText({ ...BASE, date: dateKey("2026-09-23") })
    expect(yesterday.startsWith("昨日の成果")).toBe(true)

    const earlier = achievementReflectionRequestText({ ...BASE, date: dateKey("2026-09-21") })
    expect(earlier.startsWith("9月21日の成果")).toBe(true)
  })

  const manyTasks = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      materialTask(`T-${String(index)}`, `架空のタスク${String(index)}`, index),
    )
  const listedLines = (text: string) =>
    text.split("\n").filter((line) => /^- \d\d:\d\d T-/.test(line))

  it("200件までは全件を載せる", () => {
    const text = achievementReflectionRequestText({ ...BASE, materialTasks: manyTasks(200) })
    expect(listedLines(text)).toHaveLength(200)
    expect(text).not.toContain("ほか")
  })

  it("201件目から「ほか n 件」に畳む", () => {
    const text = achievementReflectionRequestText({ ...BASE, materialTasks: manyTasks(203) })
    expect(text).toContain("- ほか 3 件")
    expect(listedLines(text)).toHaveLength(200)
  })

  it("取り下げ・振り返り由来の印を行に付ける。印の無い行には付けない", () => {
    const text = achievementReflectionRequestText({
      ...BASE,
      materialTasks: [
        materialTask("T-1", "架空の取り下げ", 1, { dropped: true }),
        materialTask("T-2", "架空の由来", 2, { fromDraft: true }),
        materialTask("T-3", "架空の通常", 3),
      ],
    })
    expect(text).toContain("- 10:01 T-1 ［取り下げ］架空の取り下げ")
    expect(text).toContain("- 10:02 T-2 ［振り返り由来］架空の由来")
    expect(text).toContain("- 10:03 T-3 架空の通常")
  })

  it("渡された順（閉じた時刻の順）のまま並べる", () => {
    const text = achievementReflectionRequestText({
      ...BASE,
      materialTasks: [materialTask("T-2", "架空の後", 7), materialTask("T-1", "架空の先", 3)],
    })
    expect(text.indexOf("10:07 T-2")).toBeLessThan(text.indexOf("10:03 T-1"))
  })

  it("小さな驚き（卒業・節目）があれば行を足す", () => {
    const text = achievementReflectionRequestText({
      ...BASE,
      graduations: [
        { id: "T-9", summary: "架空の先輩タスク", registeredOn: "2026-09-01", days: 12 },
      ],
      milestones: [{ count: 250, taskId: "T-1" }],
    })
    expect(text).toContain("小さな驚き:")
    expect(text).toContain("- 先輩タスクの卒業: T-9（登録から 12 日）")
    expect(text).toContain("- 節目: 通算 250 件目のタスク")
  })

  it("小さな驚きが無ければ行を出さない", () => {
    expect(achievementReflectionRequestText(BASE)).not.toContain("小さな驚き")
  })

  it("その日に既に日記があれば、続きとして書き足す頼みと既にある段落を載せる", () => {
    const text = achievementReflectionRequestText({
      ...BASE,
      sameDayParagraphs: ["架空の1段落目", "架空の2段落目"],
    })
    expect(text).toContain(
      "この日の日記は既にあるので、続きとして書き足す。同じ中身を繰り返さず、続きを書く。",
    )
    expect(text).toContain("この日の既にある段落:\n架空の1段落目\n\n架空の2段落目")
  })

  it("既にある段落が600字を超えたら、新しい側を600字残す", () => {
    const old = "古".repeat(400)
    const recent = "新".repeat(300)
    const text = achievementReflectionRequestText({ ...BASE, sameDayParagraphs: [old, recent] })
    expect(text).toContain(`${"古".repeat(298)}\n\n${recent}`)
    expect(text).not.toContain("古".repeat(299))
  })

  it("既にある段落が無ければ、書き足しの頼みを出さない", () => {
    const text = achievementReflectionRequestText(BASE)
    expect(text).not.toContain("既にある")
  })

  it("直近の日記があれば、繰り返しを避けるために300字まで載せる", () => {
    const text = achievementReflectionRequestText({
      ...BASE,
      recentDiaryParagraph: "前".repeat(350),
    })
    expect(text).toContain(
      "直近の日記の最後の段落（同じ書き出し・言い回し・締め方を繰り返さないために見せる。中身に触れなくてよい）:\n" +
        "前".repeat(300),
    )
    expect(text).not.toContain("前".repeat(301))
  })

  it("直近の日記が無ければ行を出さない", () => {
    expect(achievementReflectionRequestText(BASE)).not.toContain("直近の日記")
  })

  it("末尾の指示が、件数から書き始めない・1つを選ぶ・材料に無いことを作らない・400字までを頼む", () => {
    const text = achievementReflectionRequestText(BASE)
    expect(text).toContain("件数から書き始めない")
    expect(text).toContain("その仕事の前に何に困っていて、今は何ができるか")
    expect(text).toContain("心が動いた所をひとつ、その訳と一緒に書く")
    expect(text).toContain("利用者が言った・決めた・気づいたことにしない")
    expect(text).toContain("400字までにする")
  })
})
