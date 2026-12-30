#!/bin/bash
# Builds the web app and installs it where T3 Code's "Use Custom Frontend…" points.
set -eu
. "$(dirname "${BASH_SOURCE[0]}")/env.sh"
cd "$DEVIN_REPO"
DEST="${DEST:-$HOME/.local/share/devin-frontend}"
# The T3 Code version this source was taken from, so the app does not report a version mismatch.
export APP_VERSION="${APP_VERSION:-0.1.19-nightly.20261226.6833}"
(cd apps/web && vp build)
mkdir -p "$DEST"
# index.html goes last, so a running app never loads a page whose files are not there yet.
rsync -a --exclude '*.map' --exclude /index.html apps/web/dist/ "$DEST/"
cp apps/web/dist/index.html "$DEST/index.html"
echo "Installed to $DEST"
