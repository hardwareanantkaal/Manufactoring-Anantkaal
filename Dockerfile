FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app ./
EXPOSE 3000
# The web container runs database migrations, then starts Next.js.
CMD ["sh", "-c", "npm run db:migrate && npx next start -H ${HOSTNAME:-0.0.0.0} -p ${PORT:-3000}"]
