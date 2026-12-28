<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Changelog

> 🌐 **Idioma:** [🇬🇧 English (Canonical)](CHANGELOG.md) · **Español (Espejo 1:1)**

Todos los cambios notables de **`qa-11x-lab`** se documentan en este archivo (formato Keep a Changelog / SemVer).

## [Unreleased]

## [1.5.1] - 2026-12-27

### Añadido
- **Aserciones Ground-Truth para Skill #14 `qa-11x-convergence-loop` y Skill #15 `qa-11x-curia` (`harness/verify-cli.mjs`, `harness/verify-resources-and-toolsets.mjs`):** Sincronizadas las aserciones de `install-skill` y `uninstall` global a `15/15` skills modulares verificando `qa-11x-convergence-loop/SKILL.md` (3 refs), `qa-11x-curia/SKILL.md` (2 refs), `.agents/scripts/convergence_loop_ctl.py`, `.agents/schemas/convergence-state.v1.schema.json` y `.agents/schemas/curia-decision.v1.schema.json` en `manifest.json` preservando `20/20` tools MCP y `13/13` recursos (`25/25` escenarios, `17/17` comprobaciones CLI y `10/10` mutantes `reverse-specs` en PASS).

## [1.5.0] - 2026-12-25

### Añadido
- **Benchmarks Ground-Truth de Frameworks Nivel 1 y Kotlin JVM de Primera Clase (`scenarios/24-v326-polyglot-frameworks-and-kotlin-parity/`, `scenarios/25-compliant-v326-polyglot-frameworks-and-kotlin/`):** Añadidos benchmarks negativo (`24`) y positivo Gold-Standard (`25`) validando Astro, Remix/React Router v7, TanStack Start, Drizzle ORM/TypeORM, Litestar, Blazor/Razor (`bUnit`), Quarkus/JAX-RS, Micronaut, Ktor y Kotlin JVM (`Detekt`, JetBrains Exposed e inyección SQL template `SEC-03`) con `0` imágenes Docker nuevas (`25` escenarios totales, preservando intactos `01..23`).
- **Cobertura Ground-Truth del Stack IaC #16 (`iac/` — OpenTofu 1.13 y Terraform 1.17):** Añadidas sondas de contrato offline `img:base-opentofu` e `img:base-terraform` en `harness/verify-docker-images.mjs`, ampliados `harness/verify-resources-and-toolsets.mjs` y `harness/verify-mutations.mjs` a `16/16` stacks (incluyendo `blueprint://iac/readme` bilingüe), añadido el benchmark positivo gold-standard `scenarios/13-compliant-polyglot-stacks/iac-module/` y la trampa negativa HCL `SEC-03` `scenarios/12-polyglot-security-parity-and-debt/polyglot-sec-traps/iac/insecure.tf`.

### Corregido
- **Paridad de Fixtures de Deuda de Supresión y Sonda OpenGrep de `42` Reglas (`scenarios/09-ci-docker-boundaries-sarif/`, `scenarios/12-polyglot-security-parity-and-debt/`, `harness/verify-docker-images.mjs`):** Alineados los fixtures `QA-IGNORE-EXPIRED` y `QA-IGNORE-NO-TRIGGER` en los Escenarios `09` y `12` con el endurecimiento `v3.24+` de `QA-IGNORE-FORBIDDEN` (empleando líneas `SEC-07` no prohibidas junto a trampas `SEC-03` prohibidas para certificar las tres reglas), y rotado `img:base-sast-opengrep` al digest multi-arch en vivo `sha256:759284e4...` verificando `>= 42` reglas incl. HCL de Terraform/OpenTofu (`qa11x.terraform.security.unrestricted-ingress-cidr`).

## [1.4.0] - 2026-12-24

### Añadido
- **Driver Nativo `gemini`, PCG32/McNemar/Holm-Bonferroni y Exportador Inspect JSONL (`SPEC-LAB-V140-GEMINI-STATS`, `benchmarks/agentic/{isolation,compare,run}.mjs`, `tests/unit/test_harness_node.test.mjs`):**
  - Añadido driver CLI nativo opt-in `--runner gemini` con `cellHome/.gemini/settings.json` aislado solo en brazos no-baseline (guardia anti-placebo fail-closed en baseline) y parseo determinista `extractGeminiTelemetry`.
  - Añadidas banderas opt-in `--bootstrap-resamples <N>` (`100..50000`, incl. `10000`), `--prng pcg32|lcg` (PCG32 `BigInt` 64-bit), `--stats-extended` (prueba exacta de McNemar + corrección Holm-Bonferroni) y `--export-inspect-jsonl <path>` (`SEC-PATH-01` y `SEC-06`), manteniendo intactas las compuertas offline `$0` por defecto (`1000`/LCG).

## [1.3.3] - 2026-12-24

### Cambiado
- **Alineación Etapa 2 Hub `1.2.2` y Sincronización de Gobernanza (`harness/ecosystem/stage2_fleet_sync.py`, `architecture/qa-11x-lab.calm.json`, `ROADMAP.{md,es.md}`, `CHANGELOG.{md,es.md}`):** Actualizados los tags requeridos de `qa-11x-hub-{api,web}` en Etapa 2 a `1.2.2` en vivo en Docker Hub, sincronizado `ROADMAP.{md,es.md}` (`E2E-01` de 9 etapas incl. `ops-11x`, `44/44` MCP, `16/16` CLI) y completadas las notas de Ola 5.5 Etapa 9 en `[1.3.1]`.

### Corregido
- **Conformidad de Lint en CI (`harness/*.sh`, `harness/ecosystem/*.py`, `harness/verify-dual-consumer-parity.py`):** Formateados `harness/{_sandbox-path-guard,clean-sandbox,spawn-sandbox}.sh` con `shfmt -i 2 -ci` y resueltos 41 hallazgos de Ruff (`I001`, `RUF100`, `PLW1510`, `TRY004`, `ISC004`) en los scripts del harness de ecosistema.

## [1.3.2] - 2026-12-22

### Endurecimiento, Suites Propias y `QA-LAB-11X-STD` (Remediación Auditoría 2026-12-22)
- **Aislamiento del Harness y Determinismo Temporal (`CON-01`, `CON-19`, `CON-22`):** Aplicada lista blanca de entorno hijo (`0o700`, tope 8 MiB) en `benchmarks/agentic/isolation.mjs`, `assert_upstream_env_safe` + máscara `/dev/null` para `.env` + `--read-only`/límites + rechazo `root:*`/symlinks en `harness/run-lab.sh`, `--skip-optional-siblings` en `run-ecosystem.sh` y reloj determinista `QA11X_REFERENCE_DATE=2026-12-15` para el Escenario 22.
- **Auto-Pruebas, AST y `QA-LAB-11X-STD` (`CON-05`):** Añadidos `docker-compose.qa.yml`, `lefthook.yml`, `.github/workflows/ci.yml`, `tests/bats/test_harness_scripts.bats`, `tests/unit/test_harness_node.test.mjs`, `tests/unit/test_ecosystem_stages.unit.py`, `.graphifyignore` + grafo AST raíz (`graphify-out/graph.json`), paridad de 9 etapas en `architecture/qa-11x-lab.calm.json` y auto-laboratorio de 4 escenarios (`tests/lab/run-lab.mjs --json`) preservando `scenarios/01..23`.
- **Alineación del Ecosistema (`16220dc`):** Alineada la verificación de Etapa 2 al tag de Hub `1.2.1`, actualizado el log de Etapa 8 a las `10` rutas `ADR-002` de `qa-11x-website` y añadidos enlaces canónicos bilingües a `docs-11x` en `README.{md,es.md}`.

## [1.3.1] - 2026-12-18

### Añadido
- **Estabilización Ola 5.5 (`139075e`) — Etapa 9 `ops-11x`, Modularización de `local-mcp` y Paridad Real Olas 4–5/`boundaries`:** Añadida la Etapa 9 (`harness/ecosystem/stage9_ops_deploy_gate.py`) validando `deploy_gate.py` de `ops-11x` frente a `pr_verdict_attestation.json` y `fleet.lock.json --group ops-11x` en `E2E-01`/`E2E-02`, modularizado `harness/verify-local-mcp.mjs` en `harness/local-mcp/{clientAndHelpers,ecosystemAssertions,governancePreflight,polyglotVerifiers,scenarioVerifiers}.mjs`, añadida paridad Dual-Consumer Python↔TS de `boundaries.json` (`harness/verify-dual-consumer-boundaries-ts.mjs`) y actualizadas las pruebas E2E de Olas 4–5 con ejecución real de herramientas offline.
- **Ejecución Silenciosa Docker y Modos Pass-Quiet en el Harness (`QA-AI-TOKEN-ECON-01`, `harness/run-lab.sh`):** Añadidos flags globales `-q/--quiet`, `--json`, `--tail <N>` y `--log-dir <dir>` en `harness/run-lab.sh` (guardando logs completos en `.logs/` modo `0700` dentro del sandbox fuera del repo para preservar Huella Cero, saneando CSI+OSC+bytes de control y exigiendo tope exacto en bytes UTF-8 `<= 2048 B` PASS / `<= 8192 B` FAIL) e inyectados `NO_COLOR=1` + `TERM=dumb` en todos los helpers Docker efímeros.
- **Mandato #5 — Compuertas de Verificación de Economía Estricta de Tokens IA (`QA-AI-TOKEN-ECON-01`, `harness/verify-resources-and-toolsets.mjs`, `harness/verify-cli.mjs`):**
  - Añadido `m5:ai-token-economy-budgets` (`44/44` checks MCP) validando en vivo `tools/list` de `mcp-qa-11x` (`full <= 22,528 B`, `core <= 14,336 B`, `0` tools `> 160c`, `0` parámetros `> 80c`), `18-ai-token-economy.md` y presupuestos `llms.txt <= 4096 B` / `AGENTS.md <= 8192 B`.
  - Añadido `cli:mandate5-ai-token-economy` (`16/16` checks CLI) validando `--json` minificado libre de ANSI (`PASS <= 2 KB`, `FAIL` masivo `<= 8 KB` con `truncated: true`, `remaining > 0`) en el binario real `qa-11x audit` y `sarif_baseline.py`.
- **Ola 5 (`Pasos 17–20`) — Contratos de Imágenes Offline y Certificación E2E Cross-Repo (`harness/verify-docker-images.mjs`, `harness/ecosystem/`):**
  - Ampliado `harness/verify-docker-images.mjs` a `15` contratos de imagen: actualizado `img:base-python-uv` verificando binarios offline `squawk`, `cosign` y `zizmor` (`tools=10`), y añadido `img:base-sast-opengrep` verificando `sinfallas/base-sast-opengrep:2.2.0@sha256:25f086e7...` non-root, `39` reglas OWASP/ASVS offline bajo `/opt/opengrep-rules` y `0` falsos positivos sobre Gold-Standard `07-compliant-enterprise-11x`.
  - Ampliada la cadena cross-repo `E2E-01` y `E2E-02` de 8 etapas (`17s` offline, `9/9` Huella Cero): Etapa 1 firma offline real `cosign` v3 detached `.cosign.bundle` (`I1`) + `Squawk` PG17 Gate 7 (`exit 20` N/A y `exit 1` con SARIF `I4` sin snippets) + `.agents/.cache/mutation_summary.json` (`I8`); Etapa 2 `fleet.lock.json` de `36` imágenes (`sast-opengrep` + Hub); Etapa 3 propagación `mutation_msi_pct`/`mutation_mode` en `ci-adapters`; Etapa 5 verificación pure-Python `verify_cosign_bundle_offline` (`VERIFIED_COSIGN`) e ingesta de mutación en `qa-11x-hub v1.2.0`; Etapa 6 `qa-11x-ui v1.1.0` MCP stdio vivo (`mutationSummary` y `cosignSidecar`); E2E-02 rechazo fail-closed ante alteración Cosign y claves privadas `SEC-06`.
  - Rotación de todos los digests `sinfallas/base-python-uv:3.15` en `Makefile`, `harness/run-lab.sh`, `harness/ecosystem/run-ecosystem.sh`, `scenarios/23-ecosystem-e2e-golden/docker-compose.qa.yml` y `docs/specs/features/v020-rule-zero-and-results-v12.spec.md`.
- **Ola 4 (`Pasos 14 y 15`) — Verificación CLI Ground-Truth para Baseline SARIF Brownfield M45 y Mutación Incremental AST Graphify M46 (`harness/verify-cli.mjs`):**
  - Añadido `cli:m45-sarif-brownfield-baseline` validando supresión legítima de deuda histórica por `partialFingerprints` SARIF `2.1.0` (`PASSED`), rechazo fail-closed `QA-BASELINE-EXPIRED` por vencimiento y rechazo fail-closed `QA-BASELINE-FORBIDDEN` ante `CRITICAL` / `SEC-10` usando el binario real `qa-11x audit`.
  - Añadido `cli:m46-ast-incremental-mutation` validando alcance incremental a 1 salto de `select_tests_by_blast_radius.py --emit-mutation-targets --write-summary`, auto-escalado fail-closed a `--full` ante rutas de seguridad/RLS, ramas protegidas y ausencia de `graph.json`, preservación intacta de `_budgets.py`, artefacto dedicado `.agents/.cache/mutation_summary.json` (`mutation-summary.v1.schema.json` `"1.0"`) e inmutabilidad `I1` de la raíz de `pr-verdict-attestation.v1.schema.json` (`15/15` checks CLI en verde junto a `43/43` MCP, `10/10` reverse-specs, `12/12` benchmark-selftest y `E2E-01`/`E2E-02` offline con `Huella Cero 9/9`).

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
