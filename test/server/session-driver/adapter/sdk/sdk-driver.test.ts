import type { SDKAssistantMessageError } from "@anthropic-ai/claude-agent-sdk"
import { describe, expectTypeOf, it } from "vitest"

import type { ApiErrorKind } from "../../../../../src/shared/session-driver/api-trouble.ts"

describe("shared の値の一覧と SDK の型", () => {
  it("API_ERROR_KINDS は SDK の SDKAssistantMessageError と同じ綴りの集まり", () => {
    expectTypeOf<ApiErrorKind>().toEqualTypeOf<SDKAssistantMessageError>()
  })
})
