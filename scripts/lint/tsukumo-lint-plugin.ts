import { commentCallerList } from "./lib/comment-caller-list.ts"
import { commentEmphasis } from "./lib/comment-emphasis.ts"
import { commentJsdocOpening } from "./lib/comment-jsdoc-opening.ts"
import { commentLinkInLine } from "./lib/comment-link-in-line.ts"
import { commentLinkTarget } from "./lib/comment-link-target.ts"
import { commentNumberedSection } from "./lib/comment-numbered-section.ts"
import { commentSourceFileName } from "./lib/comment-source-file-name.ts"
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
    "comment-source-file-name": commentSourceFileName,
    "comment-numbered-section": commentNumberedSection,
    "comment-link-in-line": commentLinkInLine,
    "comment-emphasis": commentEmphasis,
    "comment-caller-list": commentCallerList,
    "comment-jsdoc-opening": commentJsdocOpening,
    "comment-link-target": commentLinkTarget,
  },
}
