// サーバの機能とブラウザの枠・画面・置かれる機能の一覧。
// CommonJS から require(esm) で読まれるので、トップレベルの await を書かない。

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
  "view-server": ["session", "resident"],
  resident: ["host"],
  chat: ["character-pack"],
  usage: ["session-driver"],
  "session-driver": ["report", "work-plan", "question", "architecture-map"],
  diary: ["repository"],
  achievement: ["repository"],
  worktree: ["repository", "usage"],
  checkout: ["character-pack"],
  diagnostic: [],
  "character-pack": [],
  host: [],
  repository: [],
  recommendation: [],
  "welcome-greeting": [],
  "workflow-setting": [],
  report: [],
  item: [],
  "architecture-map": [],
  "auto-memory": [],
  "work-plan": [],
  question: [],
  "task-intake": [],
} as const

type ServerFeature = keyof typeof SERVER_FEATURE_IMPORTS

export const FEATURE_REGISTRY = {
  serverFeatureImports: SERVER_FEATURE_IMPORTS,
  // キーは `<機能>/<層>`（共有の箱は層だけ）、値は子ディレクトリごとの、読んでよい同じ層の子。子を切ったら1行足す。
  // 層の直下のファイル（子ではない）は、どの子からも読んでよい。
  serverChildImports: {
    "report/core": {
      rules: [],
      review: ["rules"],
      usage: ["rules", "image"],
      image: ["rules"],
      prompt: [],
      body: [],
      export: ["rules", "image"],
      archive: ["image"],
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
  },
  sharedFeatures: [
    "achievement",
    "architecture-map",
    "auto-memory",
    "character-pack",
    "chat",
    "diagnostic",
    "diary",
    "item",
    "recommendation",
    "report",
    "repository",
    "session",
    "session-driver",
    "task-intake",
    "usage",
    "view-server",
    "workflow-setting",
    "worktree",
  ] satisfies readonly ServerFeature[],
  browserFrames: [
    "components/frame/screen-nav",
    "components/frame/session-sidebar",
    "components/frame/sidebar",
    "components/frame/command-palette",
  ],
  browserScreens: [
    "components/page/conversation",
    "components/page/character",
    "components/page/token-usage",
    "components/page/achievement",
    "components/page/report-archive",
  ],
  browserPlacedFeatures: [
    "features/task-board",
    "features/current-work",
    "features/run-setting",
    "features/session-switcher",
    "features/report",
    "features/architecture-map",
    "features/auto-memory",
    "features/task-intake",
  ],
} as const
