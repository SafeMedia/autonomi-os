
FROM rust:1.95-bookworm AS build
WORKDIR /src
RUN apt-get update && apt-get install -y --no-install-recommends perl make cmake && rm -rf /var/lib/apt/lists/*
COPY Cargo.toml Cargo.lock ./
COPY src ./src
RUN cargo build --release --locked && strip target/release/autonomi-os

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 autonomi && mkdir -p /data && chown autonomi:autonomi /data
COPY --from=build /src/target/release/autonomi-os /usr/local/bin/autonomi-os
USER autonomi
ENV AUTONOMI_OS_HOME=/data
VOLUME ["/data"]
EXPOSE 27156
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
    CMD ["/usr/local/bin/autonomi-os", "status", "--json"]
ENTRYPOINT ["/usr/local/bin/autonomi-os"]
CMD ["run", "--host", "0.0.0.0", "--no-browser"]
