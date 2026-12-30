import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { type ReactElement, useState } from "react"
import { createPortal } from "react-dom"
import { afterEach, describe, expect, it } from "vitest"

import {
  Table,
  TableCell,
  TableDetailRow,
  TableFoot,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableRows,
  type TableSort,
} from "../../../../../src/browser/components/ui/table/table.tsx"

afterEach(cleanup)

/** 開け閉めする行1つ。セルの中から portal で body へ描く子（パスの浮きと同じ形）を持つ。 */
function OpenerTable(): ReactElement {
  const [open, setOpen] = useState(false)
  return (
    <Table>
      <TableRows>
        <TableRow className="" header={false} opener={{ open, onToggle: () => setOpen(!open) }}>
          <TableCell align="left" className="" hidden={false} span={1}>
            行の字
            {createPortal(<p>浮きの字</p>, document.body)}
          </TableCell>
        </TableRow>
        {open && (
          <TableDetailRow className="" cellClassName="" span={1}>
            詳しい中身
          </TableDetailRow>
        )}
      </TableRows>
    </Table>
  )
}

function renderTable(sort: TableSort): void {
  render(
    <Table>
      <TableHead>
        <TableRow className="" header>
          <TableHeaderCell align="right" sort={sort} hidden={false} scope="col">
            件数
          </TableHeaderCell>
          <TableHeaderCell align="left" sort="unspecified" hidden scope="col">
            {""}
          </TableHeaderCell>
        </TableRow>
      </TableHead>
      <TableRows>
        <TableRow className="dummy-row" header={false}>
          <TableCell align="center" className="" hidden={false} span={2}>
            中身
          </TableCell>
        </TableRow>
      </TableRows>
      <TableFoot>
        <TableRow className="" header={false}>
          <TableCell align="left" className="" hidden={false} span={1}>
            合計
          </TableCell>
        </TableRow>
      </TableFoot>
    </Table>,
  )
}

describe("Table", () => {
  it("見出し・本体・合計を table・thead・tbody・tfoot で描く", () => {
    renderTable("unspecified")
    const table = screen.getByRole("table")
    expect(table.tagName).toBe("TABLE")
    expect(table.querySelector("thead th")?.textContent).toBe("件数")
    expect(table.querySelector("tbody td")?.textContent).toBe("中身")
    expect(table.querySelector("tfoot td")?.textContent).toBe("合計")
  })

  it("揃えは text-align に写り（左は何も付けない）、span は colspan に写る", () => {
    renderTable("unspecified")
    expect(screen.getByRole("columnheader", { name: "件数" }).style.textAlign).toBe("right")
    expect(screen.getByRole("cell", { name: "中身" }).style.textAlign).toBe("center")
    expect(screen.getByRole("cell", { name: "合計" }).style.textAlign).toBe("")
    expect(screen.getByRole("cell", { name: "中身" }).getAttribute("colspan")).toBe("2")
  })

  it("sort は aria-sort に写り、unspecified は付けない", () => {
    renderTable("ascending")
    expect(screen.getByRole("columnheader", { name: "件数" }).getAttribute("aria-sort")).toBe(
      "ascending",
    )
    cleanup()
    renderTable("unspecified")
    expect(screen.getByRole("columnheader", { name: "件数" }).hasAttribute("aria-sort")).toBe(false)
  })

  it("explicitRoles の表だけ、部品の全部に role を属性で付ける", () => {
    const rolesOf = (explicitRoles: boolean) => {
      const { container } = render(
        <Table explicitRoles={explicitRoles}>
          <TableHead>
            <TableRow className="" header>
              <TableHeaderCell align="left" sort="unspecified" hidden={false} scope="col">
                件数
              </TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableRows>
            <TableRow className="" header={false}>
              <TableHeaderCell align="left" sort="unspecified" hidden={false} scope="row">
                行の頭
              </TableHeaderCell>
            </TableRow>
            <TableDetailRow className="" cellClassName="" span={1}>
              中身
            </TableDetailRow>
          </TableRows>
          <TableFoot>
            <TableRow className="" header={false}>
              <TableCell align="left" className="" hidden={false} span={1}>
                合計
              </TableCell>
            </TableRow>
          </TableFoot>
        </Table>,
      )
      const roles = Array.from(
        container.querySelectorAll("table, thead, tbody, tfoot, tr, th, td"),
        (element) => element.getAttribute("role"),
      )
      cleanup()
      return roles
    }

    expect(rolesOf(true)).toEqual([
      "table",
      "rowgroup",
      "row",
      "columnheader",
      "rowgroup",
      "row",
      "rowheader",
      "row",
      "cell",
      "rowgroup",
      "row",
      "cell",
    ])
    expect(new Set(rolesOf(false))).toEqual(new Set([null]))
  })

  it("開け閉めする行は、portal で行の外に描いた子を押しても開かず、行の中を押すと開く", () => {
    render(<OpenerTable />)
    fireEvent.click(screen.getByText("浮きの字"))
    expect(screen.queryByText("詳しい中身")).toBeNull()
    fireEvent.click(screen.getByText("行の字"))
    expect(screen.queryByText("詳しい中身")).not.toBeNull()
  })
})
