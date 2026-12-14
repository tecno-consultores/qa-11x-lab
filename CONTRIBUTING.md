<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🤝 Contributing to `qa-11x-lab`

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](CONTRIBUTING.es.md)

Thank you for contributing to **`qa-11x-lab`** (`tecno-consultores/qa-11x-lab`), the multi-stack polyrepo Ground-Truth Testbed and cross-repo E2E harness for `@sinfallas/mcp-qa-11x` and the QA-11X ecosystem.

---

## 1. Repository Invariants & AI Agent Directives

- **Never Mutate `scenarios/` During Experiments:** Directories under `scenarios/` contain controlled Ground-Truth fixtures (both intentionally seeded defects and positive `*-compliant-*` Gold-Standard benchmarks). Always run mutating experiments against disposable copies via `./harness/run-lab.sh sandbox`.
- **Local Upstream Build & Synthetic Secrets Only:** All harness checks must target the local upstream build (`QA11X_UPSTREAM_DIR`, default `../qa-testing-blueprints`), never `npx @sinfallas/mcp-qa-11x@latest`. Seeded secrets under `scenarios/` must strictly use synthetic `FAKE_TEST_ONLY_...` markers (`SEC-06`).
- **Executable Script Mode (`QA-GIT-MODE-01`):** Keep `harness/run-lab.sh` and compliant scenario scripts executable (`+x` on disk and `100755` in Git).
- **AI Coding Agents:** Autonomous agents must follow [AGENTS.md](AGENTS.md) and coordinate cross-repo benchmark (`results.json`) and E2E scenario contracts with `tecno-consultores/qa-11x-ecosystem`.

## 2. How to Propose Changes

1. **Spec Before Code (SDD / EARS):** Non-trivial harness or scenario additions require an approved EARS specification (`docs/specs/features/<slug>.spec.md`, `Status: APPROVED`) before implementation; cross-repo E2E suites coordinate with `qa-11x-ecosystem/docs/specs/ecosystem/`.
2. **Co-Evolve Ground Truth & Harnesses (`QA-TEST-SYNC-01`):** Whenever updating a scenario fixture, update its `expected-findings.json` and the matching verifier under `harness/` together so Gold-Standard benchmarks remain at zero false positives.
3. **Documentation Parity:** Keep [README.md](README.md), [CHANGELOG.md](CHANGELOG.md), [ROADMAP.md](ROADMAP.md), and [TESTING.md](TESTING.md) synchronized with zero broken relative links and zero hardcoded host paths (`SEC-06`).
4. **Local Sovereignty (`QA-GIT-GATE-01`):** Use Conventional Commits (`feat(harness): ...`, `fix(scenarios): ...`, `docs(lab): ...`). Clean transient sandboxes (`./harness/run-lab.sh clean`) before committing locally; never add auto-push workflows.

## 3. Mandatory Offline Validation (Rule Zero)

Run all verifiers inside non-root ephemeral Docker (`--rm --restart=no --network none --cap-drop=ALL`, serialized `QA_MAX_CONCURRENT_CONTAINERS=1`), as documented in [TESTING.md](TESTING.md):

```bash
./harness/run-lab.sh all
./harness/run-lab.sh clean
```

## 4. Code of Conduct & Security

- All participants must abide by our [Code of Conduct](CODE_OF_CONDUCT.md).
- Report security issues privately following [SECURITY.md](SECURITY.md) rather than opening public issues.
