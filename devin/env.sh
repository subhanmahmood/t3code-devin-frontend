# Puts the repo's own binaries on PATH. Set DEVIN_NODE_PATH to use a specific Node and pnpm.
DEVIN_REPO="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/.." && pwd)"
export PATH="${DEVIN_NODE_PATH:+$DEVIN_NODE_PATH:}$DEVIN_REPO/node_modules/.bin:$PATH"
