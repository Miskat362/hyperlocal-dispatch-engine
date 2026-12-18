FROM node:20-alpine
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9 --activate
ARG VITE_API_URL=http://localhost:3000
ENV VITE_API_URL=$VITE_API_URL
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared ./packages/shared
COPY apps/web ./apps/web
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @logistics/shared build
RUN pnpm --filter @logistics/web build
EXPOSE 5173
CMD ["pnpm", "--filter", "@logistics/web", "preview", "--host", "0.0.0.0", "--port", "5173"]