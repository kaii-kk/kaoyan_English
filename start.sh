#!/usr/bin/env bash
# 考研英语学习网站 - 一键启动 (Linux/macOS/Git Bash)
set -e
cd "$(dirname "$0")"
export PORT=8741

echo "============================================"
echo "  考研英语学习网站 - 一键启动"
echo "  端口: $PORT"
echo "============================================"
echo

if ! command -v node >/dev/null 2>&1; then
  echo "[错误] 未检测到 Node.js，请先安装 Node 18+ : https://nodejs.org"
  exit 1
fi

if [ ! -d "server/node_modules" ]; then
  echo "[1/3] 安装服务端依赖..."
  (cd server && npm install --no-audit --no-fund)
else
  echo "[1/3] 服务端依赖已就绪"
fi

if [ ! -f "data/papers.json" ]; then
  echo "[2/3] 未发现真题数据，启动爬虫抓取（首次约 1 分钟）..."
  [ ! -d "scraper/node_modules" ] && (cd scraper && npm install --no-audit --no-fund)
  (cd scraper && node scrape.mjs)
else
  echo "[2/3] 真题数据已就绪"
fi

echo "[3/3] 启动服务..."
echo
echo "  地址: http://localhost:$PORT"
echo "  API配置: http://localhost:$PORT/config.html"
echo "  按 Ctrl+C 停止服务"
echo

# 尝试打开浏览器（失败也无妨）
(sleep 1
  if command -v cmd >/dev/null 2>&1; then cmd //c start "http://localhost:$PORT" 2>/dev/null || true
  elif command -v open >/dev/null 2>&1; then open "http://localhost:$PORT" || true
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "http://localhost:$PORT" || true
  fi
) &

cd server
node index.js
