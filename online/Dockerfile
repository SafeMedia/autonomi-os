FROM node:22-alpine AS builder

ENV NODE_OPTIONS=--openssl-legacy-provider

RUN apk add --no-cache git

WORKDIR /autonomi_os
COPY . .

RUN yarn
RUN yarn build

FROM node:22-alpine

WORKDIR /autonomi_os
COPY --from=builder /autonomi_os/out ./out

RUN npm install -g serve@latest

CMD ["serve", "out"]
