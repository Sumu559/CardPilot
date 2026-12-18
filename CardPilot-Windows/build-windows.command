#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

export ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
export ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"

echo "正在安装依赖..."
npm install --no-audit --no-fund

echo "正在构建 Windows 版..."
npx electron-builder --win portable --x64 --config electron-builder.yml

EXE="$ROOT/dist/CardPilot-Windows.exe"
if [ -f "$EXE" ]; then
  echo "构建完成：$EXE"
  open "$ROOT/dist"
else
  echo "构建失败，未找到 $EXE"
  exit 1
fi
