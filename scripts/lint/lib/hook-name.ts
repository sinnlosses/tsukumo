export function isHookName(name: string): boolean {
  return /^use([A-Z]|$)/.test(name)
}
