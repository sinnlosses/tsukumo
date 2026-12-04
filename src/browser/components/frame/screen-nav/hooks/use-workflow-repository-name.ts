// ナビの「このリポジトリ」の見出しの右に出す、リポジトリの名前。
// 面の読み取り（`workflowSetting.read`）と同じ取得を共有し、読めないあいだは空の文字列。

import { useQuery } from "@tanstack/react-query"

import { WORKFLOW_SETTING_READ_QUERY } from "./use-workflow-setting.ts"

export function useWorkflowRepositoryName(): string {
  const query = useQuery(WORKFLOW_SETTING_READ_QUERY)
  return query.data?.repository.worktreeName ?? ""
}
