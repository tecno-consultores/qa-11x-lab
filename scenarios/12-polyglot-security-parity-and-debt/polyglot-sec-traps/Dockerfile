FROM alpine:3.21@sha256:bc21487101ae47172509130ee1092cc273a831968d64b617776d1f69c81e42ab
WORKDIR /work
# Seeded QA-DOCKER-LOCK-01 traps across .NET, Go (with env prefix), Rust, and Flutter
RUN dotnet restore
RUN CI=true go build ./...
RUN cargo build --release
RUN flutter pub get
USER 10001:10001
