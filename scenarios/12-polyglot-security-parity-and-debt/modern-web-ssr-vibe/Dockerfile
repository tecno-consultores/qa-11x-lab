FROM sinfallas/base-node-ionic:26@sha256:4d5e0875682fc64f5063940093a24c422968662fe79a4555fb42fd4ecf1686a4
WORKDIR /work
COPY package.json ./
RUN CI=true pnpm install
USER 10001:10001
