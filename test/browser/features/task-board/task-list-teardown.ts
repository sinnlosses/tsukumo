// 一覧とサイドシートを描くテストが共有する、本文の読み込みの先行と、テスト間で残るストアの後始末。

import { cleanup } from "@testing-library/react"
import { afterEach, beforeAll, vi } from "vitest"

import { loadTaskBody } from "../../../../src/browser/features/task-board/deferred-task-body.tsx"
import { useTaskSearchQuery } from "../../../../src/browser/features/task-board/stores/task-search-query.ts"
import { useSideSheet } from "../../../../src/browser/stores/side-sheet.ts"
import { useTaskBoardRequest } from "../../../../src/browser/stores/task-board-request.ts"

beforeAll(async () => {
  await loadTaskBody()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useTaskBoardRequest.setState(useTaskBoardRequest.getInitialState(), true)
  useSideSheet.setState(useSideSheet.getInitialState(), true)
  useTaskSearchQuery.setState(useTaskSearchQuery.getInitialState(), true)
})
