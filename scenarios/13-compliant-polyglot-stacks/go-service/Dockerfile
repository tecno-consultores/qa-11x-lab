FROM sinfallas/base-go:1.27@sha256:73927141b6bcf25b6cc6c40de9c91e036a9870dd578af42951f229446664b84b
WORKDIR /work
COPY go.mod ./
RUN go build -mod=readonly ./...
USER 10001:10001
