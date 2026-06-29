#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "[错误] 未检测到 Node.js，请先安装 Node 18+ : https://nodejs.org"
  exit 1
fi

PORT=8741

echo ""
echo "  📚 考研英语学习站"
echo "  ────────────────────────────────────"

# ── 端口清理 ──
echo "  [端口] 检查 $PORT ..."
if PIDS=$(lsof -ti:"$PORT" 2>/dev/null); then
  for pid in $PIDS; do
    echo "         ⚠ 被 PID $pid 占用，正在终止..."
    kill -9 "$pid" 2>/dev/null
  done
  sleep 2
  echo "         ✓ 已释放"
fi

# ── 启动 ──
echo "  [启动] 启动服务..."
echo ""
exec node launcher.mjs "$@"
