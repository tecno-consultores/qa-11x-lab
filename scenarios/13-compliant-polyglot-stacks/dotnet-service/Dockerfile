FROM sinfallas/base-dotnet:11@sha256:d0dfabee0436166f59b17a5027135cc5be388ca75e925c9e7c0d80a16a9a5043
WORKDIR /work
COPY Service.csproj packages.lock.json ./
RUN dotnet restore --locked-mode
USER 10001:10001
