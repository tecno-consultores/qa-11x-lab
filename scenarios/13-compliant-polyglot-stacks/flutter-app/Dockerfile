FROM sinfallas/base-flutter:3.50@sha256:5372025650d3328ecc34e8fe6390244411fe30c63e5db8a681513ebff90e7785
WORKDIR /work
COPY pubspec.yaml pubspec.lock ./
RUN flutter pub get --enforce-lockfile
USER 10001:10001
