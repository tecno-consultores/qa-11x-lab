FROM sinfallas/base-java:25@sha256:f142ea1f89f41b8d2cdae9d1d42bea4b57234a6929d8d8a6d86b47ea3de10edd
WORKDIR /work
COPY pom.xml ./
RUN mvn -B -o dependency:go-offline
USER 10001:10001
