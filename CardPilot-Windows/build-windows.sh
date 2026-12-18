#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

export ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
export ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"

npm install --no-audit --no-fund
npx electron-builder --win portable --x64 --config electron-builder.yml

echo "构建完成：$ROOT/dist"
ls -lh "$ROOT/dist"
