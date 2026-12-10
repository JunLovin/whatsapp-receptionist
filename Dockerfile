FROM node:24-slim

ENV NODE_ENV=production
RUN npm install --global corepack@latest && corepack enable

WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY packages/core/package.json packages/core/
RUN pnpm install --frozen-lockfile --prod --filter @receptionist/api...

COPY packages/core/src packages/core/src
COPY apps/api/src apps/api/src
COPY apps/api/scripts apps/api/scripts

USER node
WORKDIR /app/apps/api
EXPOSE 3001
CMD ["node", "--import", "./src/instrument.ts", "src/main.ts"]
