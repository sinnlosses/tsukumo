import { setImmediate } from "node:timers/promises"

/** 溜まったマイクロタスクを流し終えても、`promise` が解けていないか。 */
export async function isPending(promise: Promise<unknown>): Promise<boolean> {
  return Promise.race([promise.then(() => false), setImmediate(true)])
}
