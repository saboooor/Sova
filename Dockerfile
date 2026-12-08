FROM oven/bun:alpine
WORKDIR /app

COPY package.json bun.lock ./
COPY packages/Sova/package.json ./packages/Sova/
COPY packages/DrizzleSchema/package.json ./packages/DrizzleSchema/
COPY packages/Sova-Dashboard/package.json ./packages/Sova-Dashboard/
RUN bun install --frozen-lockfile --filter sova --filter @sova/drizzle-schema

COPY packages/Sova/src ./packages/Sova/src
COPY packages/Sova/tsconfig.json ./packages/Sova/tsconfig.json
COPY packages/DrizzleSchema/src ./packages/DrizzleSchema/src

EXPOSE 3000
CMD ["bun", "run", "start:bot"]
