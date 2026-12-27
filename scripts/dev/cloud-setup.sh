#!/usr/bin/env bash
# Claude Code のクラウド環境（Ubuntu 24.04・x86_64）に、このリポジトリの検証に要る道具を導入する。
# 環境の「Setup script」に全文を貼って使う。リポジトリの clone より前に走りうるので、版は mise.toml などから読まずに同じ値を書く。
# 工程ごとに `STEP<TAB>名前<TAB>秒` を出し、失敗した工程は `FAILED<TAB>名前` を出して終了する。

set -Eeuo pipefail

NODE_VERSION="26.10.0"
NODE_SHA256="ca70e9e349de048b9522abb3adc05b3bd6f43c5ffd3ec57916c7da292f59f022"
PNPM_VERSION="12.6.0"
BD_VERSION="1.3.1"
BD_SHA256="3219443a9734b89b93fb16ee8d65844759fa1b3cd3cf139c606b7353cfb0715c"
PLAYWRIGHT_VERSION="1.66.1"
NODE_HOME="/opt/node26"

current_step="開始"
trap 'printf "FAILED\t%s\n" "$current_step" >&2' ERR

step() {
  current_step="$1"
  shift
  local started=$SECONDS
  "$@"
  printf 'STEP\t%s\t%s\n' "$current_step" "$((SECONDS - started))"
}

# 引数: URL・sha256・保存先
download() {
  curl -fsSL --retry 3 -o "$3" "$1"
  echo "$2  $3" | sha256sum -c - >/dev/null
}

install_node() {
  download "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" \
    "$NODE_SHA256" /tmp/node.tar.xz
  mkdir -p "$NODE_HOME"
  tar -xJf /tmp/node.tar.xz -C "$NODE_HOME" --strip-components=1
  ln -sf "$NODE_HOME/bin/node" "$NODE_HOME/bin/npm" "$NODE_HOME/bin/npx" /usr/local/bin/
}

install_pnpm() {
  npm install --global --silent "pnpm@${PNPM_VERSION}"
  ln -sf "$NODE_HOME/bin/pnpm" /usr/local/bin/pnpm
}

install_bd() {
  download "https://github.com/gastownhall/beads/releases/download/v${BD_VERSION}/beads_${BD_VERSION}_linux_amd64.tar.gz" \
    "$BD_SHA256" /tmp/bd.tar.gz
  tar -xzf /tmp/bd.tar.gz -C /usr/local/bin bd
}

install_browser_library() {
  npx --yes "playwright-core@${PLAYWRIGHT_VERSION}" install-deps chromium-headless-shell webkit >/dev/null
}

export PATH="$NODE_HOME/bin:$PATH"

step "node" install_node
step "pnpm" install_pnpm
step "bd" install_bd
step "browser-library" install_browser_library
