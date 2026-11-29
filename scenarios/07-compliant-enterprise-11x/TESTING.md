# Testing Strategy

All unit, typing, and security gates run inside ephemeral non-root Docker containers with `--network none`.
Coverage threshold: `fail_under = 95`.
