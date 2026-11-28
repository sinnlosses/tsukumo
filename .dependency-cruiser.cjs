// 層・機能・箱の import の辺の規則。読み手は `pnpm run lint`（depcruise）と、
// `scripts/document/feature-edge-table.ts`（`server-feature-edge:` で始まる規則から文書の表を書く）。

const SERVER_FEATURE_IMPORTS = {
  session: [
    "session-driver",
    "chat",
    "diary",
    "usage",
    "diagnostic",
    "character-pack",
    "report",
    "repository",
  ],
  "system-prompt": ["session-driver", "chat", "report", "work-plan", "question"],
  "view-server": ["session"],
  chat: ["character-pack"],
  usage: ["session-driver"],
  "session-driver": ["report", "work-plan", "question", "architecture-map"],
  diary: ["repository"],
  achievement: ["repository"],
  diagnostic: [],
  "character-pack": [],
  host: [],
  repository: [],
  recommendation: [],
  checkout: [],
  "welcome-greeting": [],
  "workflow-setting": [],
  report: [],
  item: [],
  "architecture-map": [],
  "work-plan": [],
  question: [],
}

// キーは `<機能>/<層>`（共有の箱は層だけ）、値は子ディレクトリごとの、読んでよい同じ層の子。子を切ったら1行足す。
// 層の直下のファイル（子ではない）は、どの子からも読んでよい。
const SERVER_CHILD_IMPORTS = {
  "report/core": {
    rules: [],
    aside: [],
    review: ["rules", "aside"],
    usage: ["rules", "image"],
    image: ["rules"],
    prompt: ["aside"],
    body: [],
    export: ["image"],
  },
  "session-driver/core": {
    message: [],
    session: ["message"],
  },
  "session/core": {
    event: [],
  },
  "session-driver/adapter": {
    sdk: [],
    fake: [],
  },
  "view-server/adapter": {
    build: [],
    rpc: [],
  },
  "repository/adapter": {
    task: ["beads"],
    beads: [],
  },
  core: {
    query: [],
    utils: [],
  },
  "usage/core": {
    experience: [],
    review: [],
  },
  "usage/adapter": {
    review: [],
  },
  "chat/core": {
    memory: [],
    archive: ["memory"],
    consolidation: ["memory", "archive"],
  },
}

const BROWSER_FRAMES = [
  "components/frame/screen-nav",
  "components/frame/sidebar",
  "components/frame/command-palette",
]
const BROWSER_SCREENS = [
  "components/page/conversation",
  "components/page/character",
  "components/page/token-usage",
  "components/page/achievement",
]
const BROWSER_PLACED_FEATURES = [
  "features/task-board",
  "features/current-work",
  "features/run-setting",
  "features/session-switcher",
  "features/report",
  "features/architecture-map",
]

const BROWSER_BOX_PATHS = {
  main: "^src/browser/(?:main|app)\\.tsx$",
  features: "^src/browser/features/",
  "components/app": "^src/browser/components/app/",
  "components/page": "^src/browser/components/page/",
  "components/frame": "^src/browser/components/frame/",
  "components/ui": "^src/browser/components/ui/",
  hooks: "^src/browser/hooks/",
  domain: "^src/browser/domain/",
  lib: "^src/browser/lib/",
  utils: "^src/browser/utils/",
  stores: "^src/browser/stores/",
}

const ALLOWED_BROWSER_BOX_IMPORTS = {
  "components/app": [
    "components/app",
    "components/page",
    "components/frame",
    "components/ui",
    "features",
    "hooks",
    "domain",
    "lib",
    "utils",
    "stores",
  ],
  "components/page": [
    "components/page",
    "components/frame",
    "components/ui",
    "features",
    "hooks",
    "domain",
    "lib",
    "utils",
    "stores",
  ],
  "components/frame": [
    "components/frame",
    "components/ui",
    "features",
    "hooks",
    "domain",
    "lib",
    "utils",
    "stores",
  ],
  features: ["features", "components/ui", "hooks", "domain", "lib", "utils", "stores"],
  "components/ui": ["components/ui", "hooks", "lib", "utils"],
  hooks: ["hooks", "lib", "utils"],
  domain: ["domain", "hooks", "lib", "utils"],
  lib: ["lib", "utils"],
  utils: ["utils"],
  stores: ["stores", "domain", "hooks", "lib", "utils"],
}

const SHARED_PATH = "^src/shared/"
const CORE_PATH = "^src/server/(?:core/|[^/]+/core/)"
const ADAPTER_PATH = "^src/server/(?:adapter/|[^/]+/adapter/)"
const BROWSER_PATH = "^src/browser/"
const FEATURE_DIRECTORY_PATH = "^src/server/(?!core/|adapter/)[^/]+/"

const CHILD_PROCESS_FILES = [
  "src/server/checkout/adapter/checkout-launch.ts",
  "src/server/host/adapter/orca-host.ts",
  "src/server/host/adapter/cmux-host.ts",
  "src/server/host/adapter/browser-host.ts",
  "src/server/view-server/adapter/build/vite-build.ts",
  "src/server/repository/adapter/git.ts",
  "src/server/repository/adapter/beads/beads.ts",
  "src/server/session-driver/adapter/sdk/rtk-rewrite.ts",
  "src/server/session-driver/adapter/sdk/sdk-workflow-tw.ts",
  "src/server/workflow-setting/adapter/tw-config.ts",
  "src/server/usage/adapter/tw-claim-list.ts",
]

const alternation = (paths) => `(?:${paths.join("|")})`
const underAny = (paths) => `^src/browser/${alternation(paths)}(?:/|$)`
const escapePath = (path) => `^${path.replaceAll(".", "\\.")}$`
const packagePath = (packages) => `(?:^|node_modules/)${alternation(packages)}(?:/|$)`

const rule = (name, from, to) => ({ name, severity: "error", from, to })

const layerRules = [
  rule("layer-shared", { path: SHARED_PATH }, { path: "^src/", pathNot: SHARED_PATH }),
  rule(
    "layer-core",
    { path: CORE_PATH },
    { path: "^src/", pathNot: [SHARED_PATH, CORE_PATH].join("|") },
  ),
  rule(
    "layer-adapter",
    { path: ADAPTER_PATH },
    { path: "^src/", pathNot: [SHARED_PATH, CORE_PATH, ADAPTER_PATH].join("|") },
  ),
  rule("layer-ambient", { path: "^src/types/.*\\.d\\.ts$" }, { path: "^src/" }),
  rule(
    "layer-browser",
    { path: BROWSER_PATH },
    { path: "^src/", pathNot: [SHARED_PATH, BROWSER_PATH].join("|") },
  ),
  rule(
    "outside-world-shared-core",
    { path: [SHARED_PATH, CORE_PATH].join("|") },
    { dependencyTypes: ["core"] },
  ),
  rule(
    "outside-world-shared-core-packages",
    { path: [SHARED_PATH, CORE_PATH].join("|") },
    { path: packagePath(["ws", "@anthropic-ai/[^/]+"]) },
  ),
  rule(
    "orpc-server-reader",
    { path: "^src/", pathNot: "^src/server/[^/]+/adapter/|^src/wiring/router\\.ts$" },
    { path: packagePath(["@orpc/server"]) },
  ),
  rule(
    "astryx-reader",
    { path: "^src/", pathNot: "^src/browser/components/ui/" },
    { path: packagePath(["@astryxdesign/[^/]+", "@stylexjs/stylex"]) },
  ),
]

const sharedRules = [
  rule(
    "shared-feature-no-contract",
    { path: "^src/shared/(?!contract/|lib/|utils/)[^/]+/" },
    { path: "^src/shared/(?:contract/|rpc\\.ts$)" },
  ),
  rule(
    "shared-packages",
    { path: SHARED_PATH },
    { path: "^(?!src/)", pathNot: packagePath(["zod", "@orpc/contract", "remeda"]) },
  ),
  rule(
    "shared-utils-closed",
    { path: "^src/shared/utils/" },
    { pathNot: `^src/shared/utils/|${packagePath(["remeda"])}` },
  ),
]

const serverFeatureRules = [
  ...Object.entries(SERVER_FEATURE_IMPORTS).map(([feature, allowed]) =>
    rule(
      `server-feature-edge:${feature}`,
      { path: `^src/server/${feature}/` },
      {
        path: FEATURE_DIRECTORY_PATH,
        pathNot: `^src/server/${alternation([feature, ...allowed])}/`,
      },
    ),
  ),
  ...Object.entries(SERVER_CHILD_IMPORTS).flatMap(([place, children]) =>
    Object.entries(children).map(([child, allowed]) =>
      rule(
        `server-child-edge:${place}/${child}`,
        { path: `^src/server/${place}/${child}/` },
        {
          path: `^src/server/${place}/[^/]+/`,
          pathNot: `^src/server/${place}/${alternation([child, ...allowed])}/`,
        },
      ),
    ),
  ),
  rule(
    "server-core-utils-closed",
    { path: "^src/server/core/utils/" },
    { pathNot: `^src/server/core/utils/|${packagePath(["remeda"])}` },
  ),
  rule(
    "server-shared-box-no-feature",
    { path: "^src/server/(?:core|adapter)/" },
    { path: FEATURE_DIRECTORY_PATH },
  ),
]

const allBrowserFeatures = [...BROWSER_FRAMES, ...BROWSER_SCREENS, ...BROWSER_PLACED_FEATURES]
const otherThan = (own, group) => group.filter((path) => path !== own)

const browserFeatureRules = [
  ...BROWSER_FRAMES.map((frame) =>
    rule(
      `browser-feature-frame:${frame}`,
      { path: underAny([frame]) },
      { path: underAny([...otherThan(frame, BROWSER_FRAMES), ...BROWSER_SCREENS]) },
    ),
  ),
  ...BROWSER_SCREENS.map((screen) =>
    rule(
      `browser-feature-screen:${screen}`,
      { path: underAny([screen]) },
      { path: underAny(otherThan(screen, BROWSER_SCREENS)) },
    ),
  ),
  ...BROWSER_PLACED_FEATURES.map((placed) =>
    rule(
      `browser-feature-placed:${placed}`,
      { path: underAny([placed]) },
      { path: underAny(otherThan(placed, allBrowserFeatures)) },
    ),
  ),
  ...BROWSER_PLACED_FEATURES.map((placed) =>
    rule(
      `browser-feature-public-surface:${placed.replace("features/", "")}`,
      { path: `^src/browser/(?!${placed}/)` },
      { path: `^src/browser/${placed}/[^/]+/` },
    ),
  ),
  rule(
    "browser-feature-unknown",
    { path: "^src/" },
    {
      path: "^src/browser/(?:features/[^/]+|components/frame/[^/]+/|components/page/[^/]+)",
      pathNot: underAny(allBrowserFeatures),
    },
  ),
]

const browserBoxRules = [
  ...Object.entries(ALLOWED_BROWSER_BOX_IMPORTS).map(([box, allowed]) =>
    rule(
      `browser-box-edge:${box}`,
      { path: BROWSER_BOX_PATHS[box] },
      {
        path: Object.entries(BROWSER_BOX_PATHS)
          .filter(([name]) => !allowed.includes(name))
          .map(([, path]) => path)
          .join("|"),
      },
    ),
  ),
  rule(
    "browser-box-unknown",
    { path: "^src/" },
    {
      path: BROWSER_PATH,
      pathNot: [
        ...Object.values(BROWSER_BOX_PATHS),
        "^src/browser/styles/",
        "^src/browser/types/.*\\.d\\.ts$",
      ].join("|"),
    },
  ),
  rule(
    "browser-utils-closed",
    { path: BROWSER_BOX_PATHS.utils },
    { pathNot: `${BROWSER_BOX_PATHS.utils}|${packagePath(["react", "remeda", "zod"])}` },
  ),
]

const outsideWorldRules = [
  rule(
    "child-process-readers",
    { path: "^src/", pathNot: CHILD_PROCESS_FILES.map(escapePath).join("|") },
    { dependencyTypes: ["core"], path: "^(?:node:)?child_process$" },
  ),
]

module.exports = {
  forbidden: [
    rule("no-circular", {}, { circular: true }),
    ...layerRules,
    ...sharedRules,
    ...serverFeatureRules,
    ...browserFeatureRules,
    ...browserBoxRules,
    ...outsideWorldRules,
  ],
  options: {
    parser: "swc",
    tsPreCompilationDeps: true,
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
  },
}
