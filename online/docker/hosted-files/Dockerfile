FROM busybox:1.37-musl
ARG VERSION=dev
LABEL org.opencontainers.image.title="Autonomi OS, hosted build" \
      org.opencontainers.image.description="The files of Autonomi OS built for the /autonomi-os path, to be served by a web server with the headers in website/Caddyfile" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.licenses="MIT"
COPY --from=os / /srv/autonomi-os
CMD ["sh", "-c", "mkdir -p /target && rm -rf /target/* && cp -a /srv/autonomi-os/. /target/ && echo \"copied $(find /target -type f | wc -l) files\""]
