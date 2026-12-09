FROM oven/bun:1.3.4
WORKDIR /app

COPY package.json bun.lock* ./
COPY apps/http/package.json apps/http
COPY packages/db/package.json packages/db/
RUN bun install

COPY packages/db/ packages/db/
COPY apps/http/ apps/http/

WORKDIR /app/packages/db
RUN bunx prisma generate

WORKDIR /app/apps/http
EXPOSE 4000
CMD ["sh" , "-c" , "cd /app/packages/db && bunx prisma migrate deploy && cd /app/apps/http && exec bun run start"]