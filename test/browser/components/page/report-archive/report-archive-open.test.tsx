import { fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import type { ArchivedReport } from "../../../../../src/shared/session/report-archive.ts"
import { a2uiParts } from "../../../../fixture/a2ui-component.ts"
import { reportArchiveEntry } from "../../../../fixture/report-archive.ts"
import type { RpcFetchStub } from "../../../rpc-fetch-stub.ts"
import { archivedReport, renderArchivePage } from "./archive-page.tsx"

/** 見直しの画面で、保存した1件を開いて読むことを測る。保存物は架空。 */

let fetchStub: RpcFetchStub | undefined = undefined

afterEach(() => {
  window.history.replaceState(null, "", "/")
  fetchStub?.restore()
  fetchStub = undefined
})

const NEWEST: ArchivedReport = {
  ...reportArchiveEntry("2026-01-02-030405-toolu_1", {
    conclusion: "架空の新しい結論",
    content: {
      keyFigures: [],
      favor: "",
      checks: [
        {
          status: "ok",
          label: "架空の検査",
          figure: "",
          command: "fictional check",
          detail: "",
          howToVerify: "",
        },
      ],
      components: a2uiParts(
        { id: "root", component: "Report", conclusion: ["架空の新しい結論"], children: ["s1"] },
        {
          id: "s1",
          component: "Section",
          heading: "架空のセクション",
          children: ["p1", "pic", "svg"],
        },
        {
          id: "svg",
          component: "Svg",
          title: "架空の矢印",
          width: 100,
          height: 40,
          shapes: [
            {
              kind: "line",
              x1: 0,
              y1: 20,
              x2: 90,
              y2: 20,
              arrow: true,
              label: "",
              dashed: false,
              tone: "none",
            },
          ],
          legend: [],
        },
        { id: "p1", component: "Paragraph", text: "架空の本文の段落" },
        { id: "pic", component: "Picture", path: "架空/a.png", caption: "架空の図" },
      ),
      changeSummary: { kind: "none" },
      verification: { kind: "none" },
      unshelvedImages: [],
    },
    timing: {
      phaseTimes: [
        {
          kind: "phase",
          label: "1/1 架空のフェーズ",
          start: { kind: "known", milliseconds: 0 },
          duration: { kind: "known", milliseconds: 90_000 },
          absence: "none",
        },
      ],
      checkRuns: [{ runs: 3, duration: { kind: "known", milliseconds: 1000 } }],
    },
    images: [{ path: "架空/a.png", file: "1.png", width: 320, height: 180 }],
  }),
  droppedCount: 2,
}

const OLDER = archivedReport("2026-01-01-030405-toolu_2", { conclusion: "架空の古い結論" })

const REPORTS = [NEWEST, OLDER]

describe("ReportArchive（1件を開く）", () => {
  it("指定が無ければいちばん新しい1件の本文・所要時間・検証の回数を出す", async () => {
    window.history.replaceState(null, "", "/?t=fictional-token")
    fetchStub = renderArchivePage({ reports: REPORTS })

    await screen.findByText("架空の本文の段落")

    expect(screen.getByText("記録あり・3回")).toBeDefined()
    expect(screen.getByRole("table", { name: "フェーズごとの所要時間" }).textContent).toContain(
      "架空のフェーズ",
    )
    expect(screen.getByText("今の形では描けない部品が 2 件あります")).toBeDefined()
    await waitFor(() => {
      expect(document.querySelector("img")?.getAttribute("src")).toContain(
        "/report-archive-image/2026-01-02-030405-toolu_1/1.png?t=fictional-token",
      )
    })
  })

  it("行を押すとその1件を開き、開いた行は結論を出さない", async () => {
    fetchStub = renderArchivePage({ reports: REPORTS })

    fireEvent.click(await screen.findByRole("button", { name: /架空の古い結論/ }))

    await waitFor(() => {
      expect(window.location.hash).toBe("#report?open=2026-01-01-030405-toolu_2")
    })
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /紙に開いている/ }).closest("li")?.textContent,
      ).not.toContain("架空の古い結論")
    })
  })

  it("図の矢じりの定義は、会話の画面の同じ図と `id` が重ならない", async () => {
    fetchStub = renderArchivePage({ reports: REPORTS })

    await waitFor(() => {
      expect(document.querySelector("marker")?.id).toBe("archive-report-svg-arrow")
    })
    expect(document.querySelector("line")?.getAttribute("marker-end")).toBe(
      "url(#archive-report-svg-arrow)",
    )
  })

  it("保存先を読めないときは、空の一覧と別の文を出す", async () => {
    fetchStub = renderArchivePage({ reports: [], listing: { kind: "unreadable" } })

    expect(await screen.findByText("保存したレポートの保存先を読めません")).toBeDefined()
  })
})
