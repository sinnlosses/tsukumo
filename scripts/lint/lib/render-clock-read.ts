import type { LintNode, LintRule } from "./lint-rule.ts"

const CLOCK_READERS = ["nowEpochMilliseconds"] satisfies readonly string[]
const CLOCK_MODULE_SUFFIX = "utils/clock.ts"
const EVENT_HANDLER_NAME = /^on[A-Z]/
const DEFERRED_CALL_ARGUMENT_INDEX = new Map([
  ["useEffect", 0],
  ["useLayoutEffect", 0],
  ["useInsertionEffect", 0],
  ["useMountEffect", 0],
  ["useUnmountEffect", 0],
  ["useExternalSync", 0],
  ["useBeforePaintSync", 0],
  ["useState", 0],
  ["useReducer", 2],
  ["setTimeout", 0],
  ["setInterval", 0],
  ["requestAnimationFrame", 0],
  ["addEventListener", 1],
]) satisfies ReadonlyMap<string, number>

export const renderClockRead = {
  meta: {
    type: "problem",
    messages: {
      renderClockRead:
        "描画中に時計を読まない。effect・state の初期化関数・タイマーとリスナーの手・on… のイベントの手の中で読む",
      clockNamespaceImport:
        "utils/clock.ts を名前空間で import しない。時計を読む関数は名前つきで import する",
    },
    schema: [],
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (!node.source.value.endsWith(CLOCK_MODULE_SUFFIX)) {
          return
        }
        for (const specifier of node.specifiers) {
          if (specifier.type === "ImportNamespaceSpecifier") {
            context.report({ node: specifier, messageId: "clockNamespaceImport" })
          }
          if (
            specifier.type !== "ImportSpecifier" ||
            specifier.imported.type !== "Identifier" ||
            !CLOCK_READERS.includes(specifier.imported.name)
          ) {
            continue
          }
          for (const variable of context.sourceCode.getDeclaredVariables(specifier)) {
            for (const { identifier } of variable.references) {
              if (isRenderTimeRead(identifier)) {
                context.report({ node: identifier, messageId: "renderClockRead" })
              }
            }
          }
        }
      },
    }
  },
} satisfies LintRule

type CallExpression = Extract<LintNode, { type: "CallExpression" }>

function isRenderTimeRead(identifier: LintNode): boolean {
  const { parent } = identifier
  if (parent?.type === "CallExpression" && isDeferredArgument(identifier, parent)) {
    return false
  }
  for (let node = parent; node !== null; node = node.parent) {
    if (isDeferredFunction(node)) {
      return false
    }
  }
  return true
}

function isDeferredFunction(fn: LintNode): boolean {
  if (fn.type === "FunctionDeclaration") {
    return EVENT_HANDLER_NAME.test(fn.id?.name ?? "")
  }
  if (fn.type !== "ArrowFunctionExpression" && fn.type !== "FunctionExpression") {
    return false
  }
  const { parent } = fn
  switch (parent.type) {
    case "CallExpression":
      return isDeferredArgument(fn, parent)
    case "VariableDeclarator":
      return parent.id.type === "Identifier" && EVENT_HANDLER_NAME.test(parent.id.name)
    case "Property":
      return (
        !parent.computed &&
        parent.key.type === "Identifier" &&
        EVENT_HANDLER_NAME.test(parent.key.name)
      )
    case "JSXExpressionContainer":
      return (
        parent.parent.type === "JSXAttribute" &&
        parent.parent.name.type === "JSXIdentifier" &&
        EVENT_HANDLER_NAME.test(parent.parent.name.name)
      )
    default:
      return false
  }
}

function isDeferredArgument(argument: LintNode, call: CallExpression): boolean {
  const name = calleeName(call)
  return (
    name !== undefined &&
    DEFERRED_CALL_ARGUMENT_INDEX.get(name) ===
      call.arguments.findIndex((candidate) => candidate === argument)
  )
}

function calleeName(call: CallExpression): string | undefined {
  const { callee } = call
  if (callee.type === "Identifier") {
    return callee.name
  }
  if (
    callee.type === "MemberExpression" &&
    !callee.computed &&
    callee.property.type === "Identifier"
  ) {
    return callee.property.name
  }
  return undefined
}
