import { browserDomainGlobal } from "./lib/browser-domain-global.ts"
import { childProcessWholesaleImport } from "./lib/child-process-wholesale-import.ts"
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
import { localStorageAccess } from "./lib/local-storage.ts"
import { presenterHookCall } from "./lib/presenter-hook-call.ts"
import { procedureFailure } from "./lib/procedure-failure.ts"
import { recordAnnotation } from "./lib/record-annotation.ts"
import { renderClockRead } from "./lib/render-clock-read.ts"
import { reportEventLiteral } from "./lib/report-event-literal.ts"
import { routePathLiteral } from "./lib/route-path-literal.ts"
import { serverTemporalNow } from "./lib/server-temporal-now.ts"
import { sharedBrowserGlobal } from "./lib/shared-browser-global.ts"
import { smoothScroll } from "./lib/smooth-scroll.ts"
import { swallowedCatch } from "./lib/swallowed-catch.ts"
import { writeFileSyncImport } from "./lib/write-file-sync-import.ts"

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
    "local-storage": localStorageAccess,
    "shared-browser-global": sharedBrowserGlobal,
    "browser-domain-global": browserDomainGlobal,
    "child-process-wholesale-import": childProcessWholesaleImport,
    "write-file-sync-import": writeFileSyncImport,
    "smooth-scroll": smoothScroll,
    "route-path-literal": routePathLiteral,
    "report-event-literal": reportEventLiteral,
    "procedure-failure": procedureFailure,
    "swallowed-catch": swallowedCatch,
  },
}
