<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🛡️ Estrategia y Cuadro de Pruebas (`TESTING.es.md`) — `qa-11x-lab` (`v0.2.0`)

> 🌐 **Idioma:** [🇬🇧 English (Canonical)](TESTING.md) · **Español (Espejo 1:1)**

- **Tier QA-11X:** `enterprise` (`.qa-11x.json` v3, `roadmapPolicy: "living"`, FINOS CALM `architecture/qa-11x-lab.calm.json`)
- **Propósito:** Banco de pruebas multi-stack y polyrepo (**Ground-Truth Testbed**) para `@sinfallas/mcp-qa-11x` (`15/15` stacks + paridad Zero-New-Image Flask/5 frameworks IA/Fastify/NestJS/Koa/Hono/Nuxt Nitro, `20/20` tools MCP canónicas, `13/13` resources, `--toolset=core|auto|full`, `14/14` subcomandos CLI incl. `diagnose-session`, `13/13` skills modulares incl. `qa-11x-spec-driven` y `16` refs en `qa-11x-architect`, plugins multi-marketplace + hook `SessionStart`, `find_test_polluter.py` `O(log N)`, conformidad SDD/EARS + `spec_coverage` + Living Roadmap Patrón A, `45` reglas estáticas OWASP ASVS 5.0/MASVS/zizmor/`SEC-17`/PG17/`SEC-RSC-01`/`SEC-MOB-01`/Actuator/Go-Slowloris + `mcp_tools_catalog_sha256`, auditoría Vitest 4 `coverage.include`, `QA-PLAYWRIGHT-PIN-01` `1.65.2`, `QA-GITIGNORE-TEST-01`, y `13/13` imágenes `sinfallas/*` + Playwright).
- **Regla Cero y Cero `docker.sock`:** Toda verificación corre en contenedores Docker efímeros no-root offline fijados por digest `@sha256:` (`--rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true -u $(id -u):$(id -g) -e HOME=/tmp`, serializados `QA_MAX_CONCURRENT_CONTAINERS=1`, `0` montajes de `/var/run/docker.sock`), operando únicamente sobre copias desechables en `/tmp/qa-11x-sandbox/`.

## Comandos de Verificación

- `./harness/run-lab.sh all` (o `make verify-all`): ejecuta secuencialmente `verify-local-mcp.mjs --all` (`41/41`, incluyendo preflight de gobernanza `REQ-001`, `REQ-002`, `REQ-004`, `REQ-005`, `REQ-006`), `verify-cli.mjs` (`12/12` checks -> `14/14` subcomandos incl. `diagnose-session`) y `verify-reverse-specs-output.mjs --self-test` (`10/10` mutantes negativos).
- `./harness/run-lab.sh local`: ejecuta escenarios `01`..`22` en modo solo-lectura con aserción estricta de Huella Cero (`git status --porcelain` limpio).
- `./harness/run-lab.sh graphs [--scenario <name>]` (o `make verify-local-graphs`): Bash en host precalcula secuencialmente cachés AST Graphify por subproyecto (`QA_GRAPHIFY_IMAGE` `:ro` -> `analisis/.graphs/<slug>/`) y luego ejecuta `verify-local-mcp.mjs --with-graphs --precomputed-graphs` sin socket verificando estado `REUSED_CACHED` y hallazgos estructurales/ciclos AST.
- `./harness/run-lab.sh mutations`: ejecuta escenarios solo-lectura más `13` flujos mutantes/gobernanza (`20/20` tools MCP, `fetch_blueprint_bundle` en `7` stacks, `bootstrap_or_merge_11x` políglota + Vitest 4 `coverage.include`, limpieza segura en 3 niveles, compuerta criptográfica `RED -> GREEN`, anclaje `spec_path` en `session_flight_recorder` y ciclo SDD/EARS + Living Roadmap).
- `./harness/run-lab.sh resources`: valida `13/13` MCP resources (`?lang=es|en`), `15/15` stacks en manifest + artefactos M42, READMEs bilingües políglotas, rechazo de URIs inválidas, `--toolset=core|auto|full`, `sec:prompt-guard` (incl. contrabando Unicode `U+E0100..U+E01EF`) y `m42:plugins-and-session-hook`.
- `./harness/run-lab.sh images [--strict-present]` (o `make verify-images STRICT_PRESENT=1`): `verify-docker-images.mjs --emit-plan` sin socket + ejecución secuencial en host de `docker image inspect` y contenedores sonda `--read-only` verificando `defaultUser` no-root en `13/13` imágenes `sinfallas/*` (`allowRootImageDefault` exclusivo en `img:playwright`), rechazando PASS vacuo con `0` imágenes en `--verify-results`.
- `./harness/run-lab.sh reverse-specs-selftest` / `grade-reverse-specs --scenario <name> --analysis-dir <dir>`: ejecuta el grader determinista (`10/10` mutantes negativos) y califica entregables `qa-11x-reverse-specs` dentro de Docker efímero.
- `./harness/run-lab.sh dual-consumer` (o `make verify-dual-consumer`): smoke opt-in de paridad Dual-Consumer Python en `QA_PYTHON_IMAGE` fijado (`--network none`, sin `PYTHONPATH`) sobre los validadores `.agents/scripts/`.
- `./harness/run-lab.sh benchmark-selftest` (o `make benchmark-selftest`): autodiagnóstico offline `$0` de `benchmarks/agentic/` (`12/12` tareas quirúrgicas: `8` core + `4` extended; contrabalanceo `--seed` AB/BA; `NO_PASSING_TESTS -> 0`; `pass^k`; IC 95% bootstrap; contrato `results.json` `"1.2.0"` con `arm_fingerprints` 64-hex y enum congelado `claude|codex|custom` bajo guardia de regresión `R4`).
- `./harness/run-lab.sh clean` (o `make clean`): purga de forma segura `/tmp/qa-11x-sandbox/`.

## Verificación de Gobernanza y Arquitectura

- **Arquitectura FINOS CALM:** Validada mediante `validate_calm_architecture` sobre `architecture/qa-11x-lab.calm.json` y verificada en `harness/verify-local-mcp.mjs` (`runGovernancePreflight`).
- **Conformidad SDD/EARS y Hoja de Ruta Viva:** Validada dentro de `QA_PYTHON_IMAGE` fijado (`--network none`) mediante `verify_spec_conformance.py` (`docs/specs/features/v020-rule-zero-and-results-v12.spec.md`) y `verify_roadmap_consistency.py --workspace . --require-living-roadmap`.

## Inmutabilidad y Alcance de Benchmarks

- **Ejecutables en runtime vs. fixtures estáticos:** `01/api-fastapi`, `04-python-cli-and-bash` y `07-compliant-enterprise-11x` (validado en `sinfallas/base-python-uv:3.15` fijado `--read-only --network none` con `pytest --cov=src --cov-fail-under=95`, `ruff C901 <= 5` y `mypy --strict`) son ejecutables en runtime; los demás subproyectos son fixtures estáticos de contratos/SAST/AST para mantener `./harness/run-lab.sh all` determinista en 1 sola imagen Node fijada.
- Los directorios bajo `scenarios/01-*`..`22-*` (`07-*`, `13-*`, `16-*`, `18-*`, `20-*` y `22-*` son benchmarks positivos Gold Standard anti falsos positivos) son **inmutables** y no deben modificarse salvo al actualizar intencionalmente una especificación junto con su `expected-findings.json`.
