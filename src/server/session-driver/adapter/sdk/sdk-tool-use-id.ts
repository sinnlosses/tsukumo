// MCP の handler が受けた呼び出しの ID の読み取り。

import { isPlainObject } from "remeda"

import { parseToolUseId, type ToolUseId } from "../../../../shared/session/tool-use-id.ts"

/**
 * MCP の handler の第2引数から、Claude Code がツールの呼び出しに付ける ID（`_meta["claudecode/toolUseId"]`。公開の型に無い）を読む。
 * 無ければ undefined。
 */
export function toolUseIdOfCall(extra: unknown): ToolUseId | undefined {
  if (!isPlainObject(extra)) {
    return undefined
  }
  const { _meta: meta } = extra
  return isPlainObject(meta) ? parseToolUseId(meta[TOOL_USE_ID_META_KEY]) : undefined
}

const TOOL_USE_ID_META_KEY = "claudecode/toolUseId"
