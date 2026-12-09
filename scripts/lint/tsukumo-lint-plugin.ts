import { componentReexport } from "./lib/component-reexport.ts"
import { explicitUndefined } from "./lib/explicit-undefined.ts"
import { floatingThen } from "./lib/floating-then.ts"
import { functionOrder } from "./lib/function-order.ts"
import { hookFileExport } from "./lib/hook-file-export.ts"
import { jsxNullBranch } from "./lib/jsx-null-branch.ts"
import { presenterHookCall } from "./lib/presenter-hook-call.ts"
import { recordAnnotation } from "./lib/record-annotation.ts"
import { renderClockRead } from "./lib/render-clock-read.ts"
import { serverTemporalNow } from "./lib/server-temporal-now.ts"

export default {
  meta: { name: "tsukumo" },
  rules: {
    "floating-then": floatingThen,
    "jsx-null-branch": jsxNullBranch,
    "presenter-hook-call": presenterHookCall,
    "hook-file-export": hookFileExport,
    "component-reexport": componentReexport,
    "render-clock-read": renderClockRead,
    "server-temporal-now": serverTemporalNow,
    "record-annotation": recordAnnotation,
    "explicit-undefined": explicitUndefined,
    "function-order": functionOrder,
  },
}
