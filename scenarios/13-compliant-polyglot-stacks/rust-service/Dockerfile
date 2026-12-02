FROM sinfallas/base-rust:stable@sha256:f7ff83096f4243743a3844ec387122d73e5a1e60e155d0aa36df0780c2e3d68b
WORKDIR /work
COPY Cargo.toml Cargo.lock ./
RUN cargo build --release --locked
USER 10001:10001
