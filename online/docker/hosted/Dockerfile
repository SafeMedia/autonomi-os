FROM caddy:2-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
ARG VERSION=dev
LABEL org.opencontainers.image.title="Autonomi OS" \
      org.opencontainers.image.description="A desktop operating system in the browser, with its files and apps on the Autonomi network: this image serves the OS at / (no network needed to start it)" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.url="https://safemedia.com/autonomi-os"
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=os / /srv/os
EXPOSE 80
