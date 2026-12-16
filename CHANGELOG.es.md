<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Changelog

> 🌐 **Idioma:** [🇬🇧 English (Canonical)](CHANGELOG.md) · **Español (Espejo 1:1)**

Todos los cambios notables de **`qa-11x-lab`** se documentan en este archivo (formato Keep a Changelog / SemVer).

## [Unreleased]

### Añadido
- **Ola 4 (`Pasos 14 y 15`) — Verificación CLI Ground-Truth para Baseline SARIF Brownfield M45 y Mutación Incremental AST Graphify M46 (`harness/verify-cli.mjs`):**
  - Añadido `cli:m45-sarif-brownfield-baseline` validando supresión legítima de deuda histórica por `partialFingerprints` SARIF `2.1.0` (`PASSED`), rechazo fail-closed `QA-BASELINE-EXPIRED` por vencimiento y rechazo fail-closed `QA-BASELINE-FORBIDDEN` ante `CRITICAL` / `SEC-10` usando el binario real `qa-11x audit`.
  - Añadido `cli:m46-ast-incremental-mutation` validando alcance incremental a 1 salto de `select_tests_by_blast_radius.py --emit-mutation-targets --write-summary`, auto-escalado fail-closed a `--full` ante rutas de seguridad/RLS, ramas protegidas y ausencia de `graph.json`, preservación intacta de `_budgets.py`, artefacto dedicado `.agents/artifacts/mutation_summary.json` (`mutation-summary.v1.schema.json` `"1.0"`) e inmutabilidad `I1` de la raíz de `pr-verdict-attestation.v1.schema.json` (`15/15` checks CLI en verde junto a `43/43` MCP, `10/10` reverse-specs, `12/12` benchmark-selftest y `E2E-01`/`E2E-02` offline con `Huella Cero 9/9`).

## [1.3.0] - 2026-12-15

### Añadido
- **Hito 3 (Congelación Suite `v1.0.0`) — Certificación Completa del Ecosistema de 9 Repos y Paridad de Contratos M43/M44 (`SPEC-ECOSYSTEM-WAVE3-STEP12-V100-FREEZE` `REQ-008`):**
  - Ampliado `harness/verify-resources-and-toolsets.mjs` con `m43:frozen-schemas-and-20-tools` validando exactamente `20/20` tools MCP canónicas, `mcp_tools_catalog_sha256` de 64 hex y los `5/5` esquemas M43 Draft 2020-12 en `.agents/schemas/` (`43/43` checks totales en `verify-local-mcp.mjs --all`).
  - Ampliado `harness/verify-cli.mjs` con aserciones deterministas 64-hex `partialFingerprints` SARIF, `diagnose-session` `schema_version: "1.0.0"` y `cli:m44-doctor-fleet-lock` probando lockfiles válidos (`PASSED`), con deriva/sin certificar/sin pin (`FAILED`) y rechazo por clave JSON duplicada o traversal `SEC-PATH-01` (`INVALID`) (`13/13` checks CLI en verde).
  - Actualizado `harness/ecosystem/stage2_fleet_sync.py` exigiendo `35` imágenes fijadas (incluyendo `qa-11x-hub-api-1.0.0` y `qa-11x-hub-web-1.0.0` multi-arch) y verificando el sidecar determinista `fleet.lock.json.sha256` vía `verify_lockfile_sidecars()`.
  - Ampliado `harness/ecosystem/e2e02_adversarial_node.mjs` validando `qa-11x doctor --fleet-lock` nominal y fail-closed con deriva/sin certificar contra el `fleet.lock.json` real de Etapa 2, y actualizado `harness/ecosystem/live_hub_verify.py` (`--with-live-hub`) verificando `GET /api/v1/audit-log/checkpoint` por tenant (`HTTP 200`, `schema_version: "1.0.0"`, `valid: true`, recálculo independiente de `checkpoint_sha256` canónico).
  - Certificado extremo a extremo el ecosistema completo de 9 repos QA-11X (`run-lab.sh all`: `43/43` MCP + `13/13` CLI + `10/10` reverse-specs; `benchmark-selftest`: `12/12` tareas; `ecosystem`: `E2E-01` `8/8` + `E2E-02` PASS en `17s` offline con `9/9` Huella Cero; `ecosystem --with-live-hub`: `6/6` `HTTP 201` + `dashboard/summary=200` + `WORM checkpoint=200` + `SEC-06 422`; FINOS CALM `v1.3.0` válido; `0` hallazgos ShellCheck/STIG).
- **Hito 2 (`v0.3.0`) — Escenario Dedicado `23-ecosystem-e2e-golden` y Harness Cross-Repo `E2E-01` / `E2E-02` (`SPEC-LAB-V030-ECOSYSTEM-E2E-CHAIN`):**
  - Redactada especificación EARS `APPROVED` [`docs/specs/features/v030-ecosystem-e2e-chain.spec.md`](docs/specs/features/v030-ecosystem-e2e-chain.spec.md) (`REQ-001`..`REQ-006`) alineada con los `11/11` contratos congelados y las guardias de regresión `R1`–`R6` en `qa-11x-ecosystem/CONTRACTS.es.md`.
  - Añadido el escenario inmutable de solo lectura `scenarios/23-ecosystem-e2e-golden/` (preservando intactos `scenarios/01`..`22`) con `.qa-11x.json` v3 (`tier: "enterprise"`, omitiendo deliberadamente `manifest.json` para `R1`), FINOS CALM `architecture/service.calm.json` (`R5`), `APPROVED` EARS `docs/specs/features/golden.spec.md`, `sbom.cyclonedx.json` (`R5`), `.openvex.json`, transcripción sintética de sesión (`R3`), `graphify-out/graph.json`, código/tests mínimos Python con `100%` de cobertura y `expected-findings.json` (`kind: "ecosystem-e2e-golden"`).
  - Implementado `./harness/run-lab.sh ecosystem` (`make verify-ecosystem`) orquestado desde host y los scripts modulares bajo `harness/ecosystem/` ejecutando **E2E-01 (`golden-chain-offline`, 8 etapas)** y **E2E-02 (`adversarial-chain-fail-closed`, `R1`–`R6`, `SEC-06`, bit-flip de compliance y manipulación UI/bench/website + `9/9` Huella Cero)** estrictamente offline (`--network none`, `QA_MAX_CONCURRENT_CONTAINERS=1`, `0` `docker.sock`, `$0`, `~15s` en caliente `< 90s`) con los `9` repositorios hermanos montados en `:ro`.
  - Añadida la bandera opt-in `--with-live-hub` (`WITH_LIVE_HUB=1 make verify-ecosystem`) levantando Compose efímero de `qa-11x-hub` sobre una red `internal: true` (`QA_OFFLINE=1`, PostgreSQL 17 `NOBYPASSRLS` + KeyDB + FastAPI API, limpieza garantizada vía `trap EXIT`) para verificar `6/6` `POST /api/v1/ingest/*` (`HTTP 201`), `GET /api/v1/dashboard/summary` (`HTTP 200`) y rechazo en servidor ante SARIF con snippets crudos `SEC-06` (`HTTP 422`).
  - Actualizado el modelo FINOS CALM [`architecture/qa-11x-lab.calm.json`](architecture/qa-11x-lab.calm.json) (`v0.3.0`) con `lab-ecosystem-e2e-orchestrator` y control activo `QA-E2E-ZERO-FOOTPRINT`, y ampliado el preflight de `harness/verify-local-mcp.mjs` (`42/42` checks) validando `23-ecosystem-e2e-golden`, cero `docker.sock` y `QA-GIT-MODE-01` sobre `harness/ecosystem/`.

## [1.2.0] - 2026-12-14

### Añadido
- **Hito 1 (`v0.2.0`) — Endurecimiento Rule Zero, Contrato `results.json` `1.2.0` (`R4`) y Gobernanza Enterprise (`SPEC-LAB-V020-RULE-ZERO-AND-RESULTS`):**
  - Redactada especificación EARS `APPROVED` [`docs/specs/features/v020-rule-zero-and-results-v12.spec.md`](docs/specs/features/v020-rule-zero-and-results-v12.spec.md) con matriz completa de trazabilidad `REQ-001`..`REQ-006`.
  - Publicado modelo arquitectónico válido FINOS CALM en [`architecture/qa-11x-lab.calm.json`](architecture/qa-11x-lab.calm.json) documentando orquestación en host, verificadores MCP/CLI/imágenes sin socket, precálculo AST de Graphify, benchmarking agéntico y controles de Huella Cero en sandbox inmutable.
  - Actualizado `.qa-11x.json` a `tier: "enterprise"` (`lang: "en"`, `roadmapPolicy: "living"`, `specsDir: "docs/specs/features"`, `"ROADMAP.md": "enabled"`, `"architecture/calm.json": "enabled"`).
  - Migrados `README.md`, `CHANGELOG.md`, `TESTING.md` y `SECURITY.md` a inglés canónico con espejos 1:1 en español (`README.es.md`, `CHANGELOG.es.md`, `TESTING.es.md`, `SECURITY.es.md`) y el bloque unificado del Mapa Oficial de los `10` Repositorios (`tecno-consultores/*`).
  - Añadida verificación `--precomputed-graphs` y aserciones de preflight de gobernanza `REQ-001`, `REQ-002`, `REQ-004`, `REQ-005` y `REQ-006` en `harness/verify-local-mcp.mjs`, junto con pruebas `results.json` `"1.2.0"` / `R4` (`REQ-003`, `REQ-006`) en `benchmarks/agentic/run.mjs --selftest`.
- Documentos bilingües de gobernanza comunitaria ([`CONTRIBUTING.md`](CONTRIBUTING.md) / [`CONTRIBUTING.es.md`](CONTRIBUTING.es.md) y [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) / [`CODE_OF_CONDUCT.es.md`](CODE_OF_CONDUCT.es.md)).
- **Sincronización Ola 4 y Milestone 42 (`14/14` CLI, plugins multi-marketplace, hook `SessionStart` y `find_test_polluter.py`):**
  - Añadido check CLI `cli:m42-diagnose-session` en `harness/verify-cli.mjs` cubriendo el 14.º subcomando `qa-11x diagnose-session` (`--help` EN/ES, análisis de las 5 dimensiones forenses con citas `path:line`, exportación redactada `0600` con `--redact evidence --export-dir`, bloqueo `[SEC-PATH-01]` ante path traversal y `--discover --json` solo lectura), además de cobertura Ola 4 para `blast-radius --max-tokens/--max-items`, rechazo `tms-sync --timeout-ms > 600000` e instalación de las referencias de Milestone 42 en `install-skill`.
  - Añadido check `m42:plugins-and-session-hook` y aserciones de manifiesto M42 (`16-harness-tools-and-worktrees.md`, `subagent-execution-and-review.md`, `test-pollution-and-waiting.md`, `session-forensics-playbook.md`, `find_test_polluter.py`) en `harness/verify-resources-and-toolsets.mjs` validando los 7 manifiestos multi-marketplace, las 6 evaluaciones de `promptfoo_skills_matrix.yaml` y el hook `hooks/qa-11x-session-start.cjs`.
  - Ampliado `harness/verify-dual-consumer-parity.py` (`10 -> 12` checks sin `PYTHONPATH`) con bisección binaria `O(log N)` y guardia `[SEC-PATH-01]` sobre `.agents/scripts/find_test_polluter.py`.
- Escenarios `07`–`22` cubriendo benchmarks positivos Gold Standard (`07`, `13`, `16`, `18`, `20`, `22`) y benchmarks negativos de seguridad/SDD/políglotas/IA/CI/móvil (`08`, `09`, `10`, `11`, `12`, `14`, `15`, `17`, `19`, `21`), cobertura `20/20` tools MCP, `13/13` resources (`?lang=es|en`), `--toolset=core|auto|full`, `13/13` imágenes `sinfallas/*` + Playwright `v1.65.2-noble`, `harness/verify-reverse-specs-output.mjs` (`10/10` mutantes negativos) y suite opt-in `benchmarks/agentic/` (`12/12` tareas quirúrgicas en `--suite core` y `--suite extended`).

### Cambiado
- **Orquestación Rule Zero sin Socket y Pines `@sha256:` (`REQ-001`, `REQ-002`):**
  - Eliminados por completo `run_docker_node_with_sock` y todo montaje de `/var/run/docker.sock` en `harness/run-lab.sh`, reestructurando `graphs` (precálculo secuencial desde host con `QA_GRAPHIFY_IMAGE` `:ro` hacia `analisis/.graphs/<slug>/` + `verify-local-mcp.mjs --with-graphs --precomputed-graphs` sin socket) e `images` (`verify-docker-images.mjs --emit-plan` / `--verify-results` sin socket + `docker image inspect` y contenedores sonda `--read-only` secuenciales en host bajo `QA_MAX_CONCURRENT_CONTAINERS=1`).
  - Fijados por digest inmutable `@sha256:` los valores por defecto de `QA_NODE_IMAGE`, `QA_PYTHON_IMAGE` y `QA_GRAPHIFY_IMAGE` en `Makefile` y `harness/run-lab.sh` alineados con `fleet.lock.json` `"1.0"` de `qa-11x-fleet-sync`.
  - Aplicada conformidad `QA-GIT-MODE-01` (`100755` / `+x`) en todos los scripts con shebang bajo `harness/` y `benchmarks/agentic/`.
- **Esquema `results.json` `"1.2.0"` en Benchmark Agéntico (`REQ-003`, Guardia de Regresión `R4`):**
  - Actualizados `benchmarks/agentic/isolation.mjs` y `benchmarks/agentic/run.mjs` para emitir `schema_version: "1.2.0"` con `arm_fingerprints` SHA-256 completos de 64 hex en minúsculas (incluyendo `baseline = sha256("baseline:v1")`, retirando `'baseline-none'`, `'external-provided'` y el truncado a 16 hex), campos raíz `selftest_passed`, `started_at`, `model`, `qa11x_version`, `synthetic_demo` y `runs_per_task` (conservando alias `runs_per_cell`), y enum congelado `runner` `claude | codex | custom`.
- **Conformidad `QA-GIT-MODE-01` en Escenarios Gold-Standard (`13-compliant-polyglot-stacks` y `16-compliant-v316-web-and-ai`):** Restaurado el modo `100755` y permiso `+x` en los 18 scripts `scripts/{auditar-infra,verificar-secretos}.sh` de ambos escenarios positivos.
- **Sincronización Ola 1B y Ola 3 (`B-042`, `LAB-P03`..`LAB-P17`):** Actualizados manifiestos de escenarios (`Python >=3.13`, `express ^4.21.2`/`vitest ^4.1.0`, `php >=8.4`), endurecidos `verify-docker-images.mjs` y `verify-reverse-specs-output.mjs`, añadidos comandos `grade-reverse-specs` y `dual-consumer`, endurecida `benchmarks/agentic/` (`NO_PASSING_TESTS -> 0`, `pass@1`/`pass^k`, IC 95% bootstrap pareado, contrabalanceo `--seed` AB/BA, división modular `tasks-core.mjs` + `tasks-extended.mjs`), y endurecidos los benchmarks positivos Gold Standard `07` y `22` con cero falsos positivos.

## [0.1.0] - 2026-11-27

### Añadido
- Línea base inicial de `qa-11x-lab` con escenarios `01`..`06`, generador de sandboxes desechables y verificador `stdio` en Docker efímero no-root.
