#!/usr/bin/env bash
# 疯狂水世界 · 离线版启动脚本（本地静态服务器，无需网络）
# 用法：./start.sh [端口，默认 8765]
set -e
cd "$(dirname "$0")/game"
PORT="${1:-8765}"
URL="http://127.0.0.1:${PORT}/"
# 找一个空闲端口
for try in $(seq 0 20); do
  P=$((PORT + try))
  if ! (echo >/dev/tcp/127.0.0.1/$P) 2>/dev/null; then PORT=$P; URL="http://127.0.0.1:${P}/"; break; fi
done
python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null || true' EXIT INT TERM
sleep 0.7
echo "疯狂水世界 · 离线版已启动：$URL"
echo "（关闭此窗口或按 Ctrl+C 结束本地服务器；也可以直接双击 crazy-water-world-offline.html 免服务器游玩）"
if command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1 || true
elif command -v open >/dev/null 2>&1; then open "$URL" >/dev/null 2>&1 || true
fi
wait $SRV
