<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🔒 Security Policy (`SECURITY.md`) — `qa-11x-lab`

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](SECURITY.es.md)

## Supported Versions

| Version | Supported |
| :--- | :---: |
| `0.2.0` (`Unreleased`) | ✅ Yes |
| `0.1.0` | ✅ Yes |

## Scope of Negative Benchmarks (`scenarios/`)

This repository contains **intentional synthetic defects** across all scenarios under `scenarios/` **except positive Gold-Standard benchmarks (`*-compliant-*`)** — including broken HTTP calls, insecure `eval`/`shell=True`/polyglot/agentic-AI patterns, unpinned or template-injection CI workflows, permissive RLS policies/views, synthetic Unicode BiDi/Variation-Selector vectors and unpinned `.mcp.json` configs, expired suppressions, `.gitignore.fixture` traps, and synthetic `FAKE_TEST_ONLY_...` markers — strictly to verify deterministic detection by `@sinfallas/mcp-qa-11x`.

- Zero files under `scenarios/` contain real credentials or proprietary client source code.
- Synthetic secret markers strictly use the `FAKE_TEST_ONLY_...` prefix (`SEC-06`).

## Active Harness Security Controls

- **Rule Zero & Zero `docker.sock`:** Every verifier, Graphify AST build, image contract probe, and agentic benchmark self-test executes inside immutable `@sha256:`-pinned non-root ephemeral Docker containers (`--rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true`, `QA_MAX_CONCURRENT_CONTAINERS=1`) orchestrated sequentially from host Bash with **zero `/var/run/docker.sock` container mounts**.
- **Zero-Footprint & Path Containment (`SEC-PATH-01`):** Source scenarios (`01`..`22`) remain immutable; read-only suites verify clean `git status --porcelain` on every subproject, and disposable sandbox paths are confined via `harness/_sandbox-path-guard.sh`.
- **Executable Integrity & Local Sovereignty (`QA-GIT-MODE-01`, `QA-GIT-GATE-01`):** All shebang scripts preserve mode `100755` / `+x`, and every workflow terminates at local `git commit` with zero automated `git push`.

## Reporting a Real Vulnerability

If you discover a genuine security vulnerability in the harness itself (`harness/`, `benchmarks/agentic/`, `Makefile`) or in `@sinfallas/mcp-qa-11x` (outside the intentional synthetic defects under `scenarios/`), report it privately to `soporte@tecnoconsultores.net` or via GitHub Security Advisories on `tecno-consultores/qa-11x-lab` before opening a public issue.
