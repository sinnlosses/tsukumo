// ハブのページの入口。`vite build --mode hub`（`UI_TARGETS` の `hub`）がここから辿る。
// 中身は `<Hub>` で、ここは mount だけを持つ。

// zod のスキーマが作られる前に評価されないと効かないので、ほかのどの import よりも前に置く。
import "./lib/zod-jitless.ts"
// 層の順の宣言。ほかの CSS より先に評価されないと順が決まらないので、`Hub` の import より前に置く。
import "./styles/layer-order.css"
import { QueryClientProvider } from "@tanstack/react-query"
import { createRoot } from "react-dom/client"

import { Hub } from "./components/page/hub/hub.tsx"
import { queryClient } from "./lib/query-client.ts"
import "./styles/theme.css"

const hubRoot = document.querySelector("#hub")

if (hubRoot !== null) {
  createRoot(hubRoot).render(
    <QueryClientProvider client={queryClient}>
      <Hub />
    </QueryClientProvider>,
  )
}
