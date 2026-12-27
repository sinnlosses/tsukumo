import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { useDraftLineRequest } from "../../../../../src/browser/stores/draft-line-request.ts"
import type { ArchivedReportRow } from "../../../../../src/shared/session/report-archive.ts"
import type { SessionState } from "../../../../../src/shared/session/session-state.ts"
import { a2uiParts } from "../../../../fixture/a2ui-component.ts"
import {
  characterInfo,
  characterPackEntry,
  characterPackName,
} from "../../../../fixture/character.ts"
import { checkedReportArchiveId } from "../../../../fixture/report-archive.ts"
import type { RpcFetchStub } from "../../../rpc-fetch-stub.ts"
import type { SentCommand } from "../../../session-store.ts"
import { archivedReport, readableRow, renderArchivePage } from "./archive-page.tsx"

/** 見直しの画面の絞り込み・舞台・操作を測る。保存物は架空。 */

let fetchStub: RpcFetchStub | undefined = undefined

afterEach(() => {
  window.history.replaceState(null, "", "/")
  useDraftLineRequest.getState().clear()
  fetchStub?.restore()
  fetchStub = undefined
})

const ALPHA = archivedReport("2026-01-03-101500-toolu_a", {
  conclusion: "架空のあいうえおを直した",
  project: "架空プロジェクト甲",
  task: { kind: "task", id: "X-4", name: "架空の見出し直し", outcome: "finished", genre: "work" },
  taskIds: ["X-4"],
  closing: {
    kind: "speech",
    pack: characterPackName("fictional"),
    text: "架空の締めのひとこと",
    expression: "default",
  },
})

const BETA = archivedReport("2026-01-02-101500-toolu_b", {
  conclusion: "架空のかきくけこを足した",
  project: "架空プロジェクト乙",
  task: { kind: "task", id: "X-41", name: "架空の追加", outcome: "finished", genre: "work" },
  taskIds: ["X-41", "X-42"],
  content: {
    keyFigures: [],
    favor: "",
    checks: [],
    components: a2uiParts(
      { id: "root", component: "Report", conclusion: ["架空の結論"], children: ["a", "b"] },
      { id: "a", component: "Slide", heading: "X-41 架空の一枚目", text: "p1" },
      { id: "p1", component: "Paragraph", text: "架空の一枚目の段落" },
      { id: "b", component: "Slide", heading: "X-42 架空の二枚目", text: "p2" },
      { id: "p2", component: "Paragraph", text: "架空の二枚目の段落" },
    ),
    changeSummary: { kind: "none" },
    verification: { kind: "none" },
    unshelvedImages: [],
  },
  closing: {
    kind: "speech",
    pack: characterPackName("other"),
    text: "別のパックの架空のひとこと",
    expression: "default",
  },
})

const BROKEN: ArchivedReportRow = {
  kind: "unreadable",
  id: checkedReportArchiveId("2026-01-01-101500-toolu_c"),
}

const SESSION = {
  character: characterInfo(),
  characterPacks: [characterPackEntry("other", "架空の別の精霊")],
  tasks: {
    kind: "known",
    omittedClosedCount: 0,
    items: [
      {
        id: "X-4",
        summary: "架空の見出し直し",
        status: { kind: "known", status: "todo" },
        dependencies: [],
        waitingFor: [],
        labels: [],
        epic: { id: "E-1", title: "架空のエピック" },
        importance: "normal",
        urgency: "normal",
        body: "",
        location: { kind: "none" },
        createdAtEpochMilliseconds: 0,
      },
    ],
  },
} satisfies Partial<SessionState>

function renderPage(hash?: string): void {
  fetchStub = renderArchivePage({
    reports: [ALPHA, BETA],
    rows: [readableRow(ALPHA), readableRow(BETA), BROKEN],
    session: SESSION,
    ...(hash === undefined ? {} : { hash }),
  })
}

/** 一覧の行1件（結論・ID・時刻を含む `li`）の字。 */
function listedRows(): readonly string[] {
  return screen.queryAllByRole("listitem").flatMap((item) => {
    const list = item.closest("[data-archive-rows]")
    return list === null ? [] : [item.textContent ?? ""]
  })
}

function search(word: string): void {
  fireEvent.change(screen.getByRole("textbox", { name: "レポートを探す" }), {
    target: { value: word },
  })
}

describe("ReportArchive（絞り込み）", () => {
  it.each([
    ["タスクの ID", "x-42", "架空のかきくけこ"],
    ["題", "見出し直し", "紙に開いている"],
    ["結論", "かきくけこ", "架空のかきくけこ"],
  ])("語は%sに当たる", async (_, word, shown) => {
    renderPage()
    await screen.findByText("架空の締めのひとこと", { exact: false })

    search(word)

    expect(listedRows()).toHaveLength(1)
    expect(listedRows()[0]).toContain(shown)
  })

  it("エピックと作業先の札は語と重ねて絞り、外すと戻る", async () => {
    renderPage()
    await screen.findByText("架空の締めのひとこと", { exact: false })

    fireEvent.click(screen.getByRole("button", { name: "架空のエピック" }))
    expect(listedRows()).toHaveLength(1)

    search("かきくけこ")
    expect(screen.getByText("当てはまるレポートがありません")).toBeDefined()

    fireEvent.click(screen.getByRole("button", { name: "条件を外す" }))
    expect(listedRows()).toHaveLength(3)

    fireEvent.click(screen.getByRole("button", { name: "架空プロジェクト乙" }))
    expect(listedRows()).toHaveLength(1)
    fireEvent.click(screen.getByRole("button", { name: "架空プロジェクト乙 の絞り込みを外す" }))
    expect(listedRows()).toHaveLength(3)
  })

  it.each(["架空のエピック", "架空プロジェクト甲"])(
    "掛かっている札（%s）をもう一度押すと外れる",
    async (chip) => {
      renderPage()
      await screen.findByText("架空の締めのひとこと", { exact: false })

      fireEvent.click(screen.getByRole("button", { name: chip }))
      expect(listedRows()).toHaveLength(1)

      fireEvent.click(screen.getByRole("button", { name: chip }))
      expect(listedRows()).toHaveLength(3)
    },
  )

  it("開いた行が隠れても紙は替わらず、紙の頭に日付を出す", async () => {
    renderPage()
    await screen.findByText("架空の締めのひとこと", { exact: false })

    search("かきくけこ")

    expect(screen.getByRole("region", { name: "X-4" })).toBeDefined()
    expect(screen.getByText("1月3日（土） 10:15")).toBeDefined()
  })

  it("開いた行は結論とタスクの ID を出さない", async () => {
    renderPage()
    await screen.findByText("架空の締めのひとこと", { exact: false })

    expect(listedRows()[0]).toContain("紙に開いている")
    expect(listedRows()[0]).not.toContain("架空のあいうえお")
    expect(listedRows()[0]).not.toContain("X-4")
  })

  it("開けない1件は、時刻と開けないことと消すだけを出す", async () => {
    renderPage()
    await screen.findByText("架空の締めのひとこと", { exact: false })

    expect(listedRows()[2]).toBe("10:15開けません消す")
  })
})

describe("ReportArchive（舞台と紙の頭）", () => {
  it("同じパックなら締めのひとことを出し、書き手の名前は出さない", async () => {
    renderPage()

    expect(await screen.findByText("架空の精霊: 架空の締めのひとこと")).toBeDefined()
    expect(screen.queryByText(/書いたのは/)).toBeNull()
  })

  it("違うパックなら吹き出しを出さず、紙の頭で書き手を言う", async () => {
    renderPage(`#report?open=${BETA.id}`)

    expect(await screen.findByText("書いたのは『架空の別の精霊』")).toBeDefined()
    expect(screen.queryByText(/別のパックの架空のひとこと/)).toBeNull()
  })

  it("複数のタスクを覆う1件は、ID を押すとそのスライドに印が付く", async () => {
    renderPage()
    await screen.findByText("架空の締めのひとこと", { exact: false })

    fireEvent.click(screen.getByRole("button", { name: "X-42" }))

    const mark = await screen.findByText("開いたタスク")
    await waitFor(() => {
      expect(mark.closest("[data-report-region]")?.textContent).toContain("架空の二枚目の段落")
    })
    expect(window.location.hash).toBe(`#report?open=${BETA.id}&task=X-42`)
  })
})

describe("ReportArchive（聞くと消す）", () => {
  it("聞くと、日付とタスクの ID だけの1行を依頼して会話へ移る", async () => {
    renderPage()

    fireEvent.click(await screen.findByRole("button", { name: "このレポートについて聞く" }))

    expect(useDraftLineRequest.getState().line).toBe("1月3日（土） の X-4 の最終レポートについて: ")
    expect(window.location.hash).not.toContain("#report")
  })

  it("消すと確かめてから、次の1件を開く", async () => {
    const sent: SentCommand[] = []
    fetchStub = renderArchivePage({
      reports: [ALPHA, BETA],
      session: SESSION,
      commands: (command) => sent.push(command),
    })
    await screen.findByText("架空の締めのひとこと", { exact: false })

    fireEvent.click(screen.getByRole("button", { name: "消す" }))
    const dialog = screen.getByRole("dialog")
    expect(dialog.textContent).toContain("1月3日（土） 10:15 の X-4 の最終レポートを消します")
    expect(sent).toEqual([])

    fireEvent.click(within(dialog).getByRole("button", { name: "消す" }))

    await waitFor(() => {
      expect(window.location.hash).toBe(`#report?open=${BETA.id}`)
    })
    expect(sent).toEqual([{ procedure: "reportArchive.remove", id: ALPHA.id }])
    await waitFor(() => {
      expect(listedRows()).toHaveLength(1)
    })
  })

  it("消せなければ残して、消せなかったことを言う", async () => {
    fetchStub = renderArchivePage({
      reports: [ALPHA],
      session: SESSION,
      commands: () => Promise.reject(new Error("架空の失敗")),
    })
    await screen.findByText("架空の締めのひとこと", { exact: false })

    fireEvent.click(screen.getByRole("button", { name: "消す" }))
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "消す" }))

    expect(await screen.findByText("消せませんでした")).toBeDefined()
    expect(listedRows()).toHaveLength(1)
  })

  it("消せなかったことは、別の1件を開くと出さない", async () => {
    fetchStub = renderArchivePage({
      reports: [ALPHA, BETA],
      session: SESSION,
      commands: () => Promise.reject(new Error("架空の失敗")),
    })
    await screen.findByText("架空の締めのひとこと", { exact: false })

    fireEvent.click(screen.getByRole("button", { name: "消す" }))
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "消す" }))
    await screen.findByText("消せませんでした")
    fireEvent.click(screen.getByRole("button", { name: "X-42" }))

    await screen.findByText("書いたのは『架空の別の精霊』")
    expect(screen.queryByText("消せませんでした")).toBeNull()
  })

  it("開けない1件が消せなければ、その行で言う", async () => {
    fetchStub = renderArchivePage({
      reports: [ALPHA],
      rows: [readableRow(ALPHA), BROKEN],
      session: SESSION,
      commands: () => Promise.reject(new Error("架空の失敗")),
    })
    await screen.findByText("架空の締めのひとこと", { exact: false })

    const unreadableRow = screen.getByText("開けません").closest("li")
    if (unreadableRow === null) {
      throw new Error("開けない1件の行が無い")
    }
    fireEvent.click(within(unreadableRow).getByRole("button", { name: "消す" }))
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "消す" }))

    await waitFor(() => {
      expect(unreadableRow.textContent).toContain("消せませんでした")
    })
    expect(screen.getAllByText("消せませんでした")).toHaveLength(1)
  })
})

describe("ReportArchive（空の一覧）", () => {
  it("保存が無いことを言う", async () => {
    fetchStub = renderArchivePage({ reports: [] })

    expect(await screen.findByText(/保存したレポートはまだありません/)).toBeDefined()
    expect(screen.queryByRole("textbox")).toBeNull()
  })
})
