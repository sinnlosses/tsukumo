import { describe, expect, it } from "vitest"

import {
  readPlanUsage as readPlanUsageReporting,
  readUsageDiagnosis,
} from "../../../../../src/server/session-driver/adapter/sdk/sdk-plan-usage.ts"
import {
  NOT_APPLICABLE_PLAN_USAGE,
  UNAVAILABLE_PLAN_USAGE,
} from "../../../../../src/shared/usage/plan-usage.ts"

function readPlanUsage(
  session: Parameters<typeof readPlanUsageReporting>[0],
): ReturnType<typeof readPlanUsageReporting> {
  return readPlanUsageReporting(session, () => {})
}

/** SDK が実験中の口で返す形の抜粋（手で書いた架空の値。鍵の綴りは実測に合わせた snake_case）。 */
const SDK_PLAN_USAGE = {
  rate_limits_available: true,
  rate_limits: {
    five_hour: { utilization: 34, resets_at: "2027-01-01T00:00:00Z" },
    seven_day: { utilization: 61, resets_at: "2027-01-08T00:00:00Z" },
  },
}

/** `readPlanUsage` が要る口だけを持つ偽のセッション。 */
function fakeSession(value: unknown): {
  usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: (opts: {
    skipBehaviors?: boolean
  }) => Promise<unknown>
} {
  return {
    usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: () => Promise.resolve(value),
  }
}

describe("readPlanUsage", () => {
  it("SDK の形を画面が要る2つの枠に写す（戻る時刻はエポックミリ秒）", async () => {
    const report = await readPlanUsage(fakeSession(SDK_PLAN_USAGE))

    expect(report).toEqual({
      kind: "ready",
      usage: {
        fiveHour: {
          utilization: 34,
          resetsAt: Temporal.Instant.from("2027-01-01T00:00:00Z").epochMilliseconds,
        },
        sevenDay: {
          utilization: 61,
          resetsAt: Temporal.Instant.from("2027-01-08T00:00:00Z").epochMilliseconds,
        },
        modelWindows: [],
      },
    })
  })

  it("モデルごとの7日間枠は名前つきで写し、形の合わない件だけを捨てる", async () => {
    const report = await readPlanUsage(
      fakeSession({
        ...SDK_PLAN_USAGE,
        rate_limits: {
          ...SDK_PLAN_USAGE.rate_limits,
          model_scoped: [
            { display_name: "Fable", utilization: 42, resets_at: null },
            { display_name: 7, utilization: 1, resets_at: null },
          ],
        },
      }),
    )

    expect(report.kind === "ready" ? report.usage.modelWindows : undefined).toEqual([
      { name: "Fable", utilization: 42, resetsAt: undefined },
    ])
  })

  it("枠が丸ごと null のときは utilization・resetsAt とも undefined", async () => {
    const report = await readPlanUsage(
      fakeSession({
        rate_limits_available: true,
        rate_limits: { five_hour: null, seven_day: null },
      }),
    )

    expect(report).toEqual({
      kind: "ready",
      usage: {
        fiveHour: { utilization: undefined, resetsAt: undefined },
        sevenDay: { utilization: undefined, resetsAt: undefined },
        modelWindows: [],
      },
    })
  })

  it("枠はあるが utilization・resets_at が null のときはそれぞれ undefined", async () => {
    const report = await readPlanUsage(
      fakeSession({
        rate_limits_available: true,
        rate_limits: {
          five_hour: { utilization: null, resets_at: null },
          seven_day: { utilization: 61, resets_at: "2027-01-08T00:00:00Z" },
        },
      }),
    )

    expect(report.kind === "ready" ? report.usage.fiveHour : undefined).toEqual({
      utilization: undefined,
      resetsAt: undefined,
    })
  })

  it("rate_limits_available が false のときは「該当しない」（API キーなど。再読み込みしても変わらない）", async () => {
    const report = await readPlanUsage(
      fakeSession({ rate_limits_available: false, rate_limits: null }),
    )

    expect(report).toEqual(NOT_APPLICABLE_PLAN_USAGE)
  })

  it("読めない形が届いたら「取れない」（例外を投げない）", async () => {
    expect(await readPlanUsage(fakeSession({ rate_limits_available: "たくさん" }))).toEqual(
      UNAVAILABLE_PLAN_USAGE,
    )
    expect(await readPlanUsage(fakeSession(undefined))).toEqual(UNAVAILABLE_PLAN_USAGE)
  })

  it("SDK への問い合わせ自体が失敗しても「取れない」（例外を投げない）", async () => {
    const failing = {
      usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: () =>
        Promise.reject(new Error("架空の失敗")),
    }

    expect(await readPlanUsage(failing)).toEqual(UNAVAILABLE_PLAN_USAGE)
  })

  it("問い合わせが例外なら plan-usage-threw を1件、読めない形なら plan-usage-unreadable を1件知らせる", async () => {
    const reported: { place: string; error: unknown }[] = []
    const report = (place: string, error: unknown): void => {
      reported.push({ place, error })
    }

    await readPlanUsageReporting(
      {
        usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: () =>
          Promise.reject(new Error("架空の失敗")),
      },
      report,
    )
    await readPlanUsageReporting(fakeSession({ rate_limits_available: "たくさん" }), report)
    await readPlanUsageReporting(fakeSession(SDK_PLAN_USAGE), report)

    expect(reported.map((entry) => entry.place)).toEqual([
      "plan-usage-threw",
      "plan-usage-unreadable",
    ])
  })

  it("会話の中身に触らせないため skipBehaviors: true を必ず渡す", async () => {
    let received: { skipBehaviors?: boolean } | undefined
    const session = {
      usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: (opts: {
        skipBehaviors?: boolean
      }) => {
        received = opts
        return Promise.resolve(SDK_PLAN_USAGE)
      },
    }

    await readPlanUsage(session)

    expect(received).toEqual({ skipBehaviors: true })
  })
})

/** 診断の窓1つぶんの架空の値（鍵の綴りは SDK の snake_case）。 */
function sdkWindow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    request_count: 120,
    session_count: 7,
    behaviors: [
      { key: "always_on_context", pct: 34, count: 80 },
      { key: "unknown_factor", pct: 5, count: 3 },
    ],
    recommendations: [
      { key: "always_on_context", pct: 34, title: "架空の題", detail: "架空の補足" },
      { key: "unknown_recommendation", pct: 9, title: "架空の題2" },
    ],
    fix: { keys: ["always_on_context"], messages: ["架空の直し方"] },
    agents: [{ name: "example-agent", pct: 21 }],
    skills: [{ name: "example-skill", pct: 0.4 }],
    plugins: [],
    mcp_servers: [{ name: "example-server", pct: 12 }],
    ...overrides,
  }
}

function diagnosisSession(value: unknown): Parameters<typeof readUsageDiagnosis>[0] {
  return {
    usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: () => Promise.resolve(value),
  }
}

describe("readUsageDiagnosis", () => {
  const response = { behaviors: { day: sdkWindow(), week: sdkWindow({ request_count: 900 }) } }

  it("指定した窓だけを写し、知らない鍵の件は捨てる", async () => {
    const diagnosis = await readUsageDiagnosis(diagnosisSession(response), "week")

    expect(diagnosis).toEqual({
      kind: "ready",
      diagnosis: {
        window: "week",
        requestCount: 900,
        sessionCount: 7,
        factors: [{ key: "always_on_context", pct: 34, count: 80 }],
        recommendations: [{ key: "always_on_context", pct: 34 }],
        attributions: [
          { kind: "agent", name: "example-agent", pct: 21 },
          { kind: "mcp_server", name: "example-server", pct: 12 },
        ],
      },
    })
  })

  it("推奨の文と fix は写しに現れない", async () => {
    const diagnosis = await readUsageDiagnosis(diagnosisSession(response), "day")

    const text = JSON.stringify(diagnosis)
    expect(text).not.toContain("架空の題")
    expect(text).not.toContain("架空の補足")
    expect(text).not.toContain("架空の直し方")
  })

  it("skipBehaviors を渡さずに呼ぶ", async () => {
    let received: unknown
    await readUsageDiagnosis(
      {
        usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: (opts) => {
          received = opts
          return Promise.resolve(response)
        },
      },
      "day",
    )

    expect(received).toEqual({})
  })

  it("帰属は種類ごとに割合の大きい順に5件まで、割合1未満は落とし、名前は80字で切る", async () => {
    const agents = Array.from({ length: 7 }, (_, index) => ({
      name: `agent-${index}`,
      pct: 10 + index,
    }))
    const diagnosis = await readUsageDiagnosis(
      diagnosisSession({
        behaviors: {
          day: sdkWindow({
            agents: [...agents, { name: "ー".repeat(100), pct: 99 }, { name: "tiny", pct: 0.9 }],
            skills: [],
            mcp_servers: [],
          }),
        },
      }),
      "day",
    )

    const names =
      diagnosis.kind === "ready" ? diagnosis.diagnosis.attributions.map((entry) => entry.name) : []
    expect(names).toHaveLength(5)
    expect(names[0]).toBe("ー".repeat(80))
    expect(names).not.toContain("tiny")
    expect(names[1]).toBe("agent-6")
  })

  it("behaviors が null・窓が無い・読めない形・例外は「取れない」", async () => {
    const unavailable = { kind: "unavailable" }
    expect(await readUsageDiagnosis(diagnosisSession({ behaviors: null }), "day")).toEqual(
      unavailable,
    )
    expect(await readUsageDiagnosis(diagnosisSession({ behaviors: {} }), "day")).toEqual(
      unavailable,
    )
    expect(
      await readUsageDiagnosis(
        diagnosisSession({ behaviors: { day: { request_count: "x" } } }),
        "day",
      ),
    ).toEqual(unavailable)
    expect(await readUsageDiagnosis(diagnosisSession(undefined), "day")).toEqual(unavailable)
    expect(
      await readUsageDiagnosis(
        {
          usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: () =>
            Promise.reject(new Error("架空の失敗")),
        },
        "day",
      ),
    ).toEqual(unavailable)
  })
})
