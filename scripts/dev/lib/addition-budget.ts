import { WORK_RULE_PROMPTS } from "../../../src/server/system-prompt/core/system-prompt.ts"

// 値は字数（`[...text].length`）。

export const AGENTS_MD_LIMIT = 2300

export const RULES_TOTAL_LIMIT = 1700

export const SYSTEM_PROMPT_TOTAL_LIMIT = 5300

export const IMPLEMENTER_BRIEF_LIMIT = 3600

export const TASK_WRITING_LIMIT = 10_000

export const REPORT_INPUT_SCHEMA_MAX_CHARS = 30_000

export const SYSTEM_PROMPT_TEXTS = WORK_RULE_PROMPTS
