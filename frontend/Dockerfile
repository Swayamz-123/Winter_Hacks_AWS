FROM node:26-bookworm-slim AS base

WORKDIR /app

RUN chown node:node /app

USER node

COPY --chown=node:node package.json package-lock.json ./

RUN npm ci

COPY --chown=node:node . .

FROM base AS dev

EXPOSE 5173

CMD ["npm", "run", "dev"]

FROM base AS prod

RUN npm run build

EXPOSE 5173

CMD ["npm", "run", "preview"]
