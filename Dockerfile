# 阶段 1：安装依赖
# 使用阿里云镜像（国内加速），如需切回官方源改为 node:20-alpine
FROM registry.cn-hangzhou.aliyuncs.com/library/node:20-alpine AS deps
WORKDIR /app
# 仅拷贝 package 文件以最大化缓存命中
COPY server/package*.json ./server/
RUN cd server && npm ci --omit=dev

# 阶段 2：运行时镜像
FROM registry.cn-hangzhou.aliyuncs.com/library/node:20-alpine
WORKDIR /app

ENV NODE_ENV=production \
    PORT=8741 \
    TZ=Asia/Shanghai

# 复制已安装的 node_modules
COPY --from=deps /app/server/node_modules ./server/node_modules
# 复制服务端源码
COPY server/ ./server/
# 复制前端静态资源（Express 直接 serve frontend/static）
COPY frontend/static ./frontend/static

EXPOSE 8741

# 非 root 用户运行
USER node

# 健康检查：每 30s 访问 /api/status，3 次失败视为不健康
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8741/api/status >/dev/null || exit 1

CMD ["node", "server/index.js"]
