#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HERDR_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
MODE="copy"

if [[ "${1:-}" == "--link" ]]; then
  MODE="link"
fi

mkdir -p "$HERDR_HOME/layouts" "$HERDR_HOME/mods"

if [[ "$MODE" == "link" ]]; then
  ln -sfn "$REPO_DIR/layouts/slate.json" "$HERDR_HOME/layouts/slate.json"
  ln -sfn "$REPO_DIR/layouts/slate.svg" "$HERDR_HOME/layouts/slate.svg"
  rm -rf "$HERDR_HOME/mods/slate"
  ln -sfn "$REPO_DIR/mods/slate" "$HERDR_HOME/mods/slate"
  echo "Linked herdr-slate into $HERDR_HOME"
else
  rm -f "$HERDR_HOME/layouts/slate.json" "$HERDR_HOME/layouts/slate.svg"
  cp "$REPO_DIR/layouts/slate.json" "$HERDR_HOME/layouts/slate.json"
  cp "$REPO_DIR/layouts/slate.svg" "$HERDR_HOME/layouts/slate.svg"
  rm -rf "$HERDR_HOME/mods/slate"
  cp -R "$REPO_DIR/mods/slate" "$HERDR_HOME/mods/slate"
  echo "Installed herdr-slate into $HERDR_HOME"
fi

if command -v herdr-app >/dev/null 2>&1; then
  herdr-app check "$HERDR_HOME/mods/slate"
  echo "Check passed! Switch layout with: herdr-app do layout.switch --name slate"
fi
