# 🛡️ Estrategia y Cuadro de Pruebas (TESTING.md) — `qa-11x-lab` (`v0.1.0`)

- **Tier QA-11X:** `standard` (`.qa-11x.json` v3)
- **Propósito:** Banco de pruebas multi-stack y polyrepo (**Ground-Truth Testbed**) para `@sinfallas/mcp-qa-11x` (`v3.19.0`: `15/15` stacks + paridad Zero-New-Image Flask/5 frameworks IA/Fastify/NestJS/Koa/Hono/Nuxt Nitro, `20/20` tools MCP, `13/13` resources, `--toolset=core|auto|full`, `13/13` subcomandos CLI, `13/13` skills incl. `qa-11x-spec-driven`, compuerta SDD/EARS + `spec_coverage` + Living Roadmap Patrón A, `45` reglas estáticas OWASP ASVS 5.0/MASVS/zizmor/`SEC-17`/PG17/`SEC-RSC-01`/`SEC-MOB-01`/Actuator/Go-Slowloris + `mcp_tools_catalog_sha256`, auditoría Vitest 4 `coverage.include`, `QA-PLAYWRIGHT-PIN-01` `1.65.2`, `QA-GITIGNORE-TEST-01`, skills interactivos y `13/13` imágenes `sinfallas/*` + Playwright).
- **Regla Cero:** Toda verificación corre en contenedores Docker efímeros sin root (`--rm --restart=no --network none -u $(id -u):$(id -g) -e HOME=/tmp`, serializados `QA_MAX_CONCURRENT_CONTAINERS=1`), operando únicamente sobre copias desechables en `/tmp/qa-11x-sandbox/`.

## Comandos de Verificación
- `./harness/run-lab.sh all` (o `make verify-all`): ejecuta secuencialmente `verify-local-mcp.mjs --all` (`40/40`), `verify-cli.mjs` (`13/13` checks -> `13/13` subcomandos) y `verify-reverse-specs-output.mjs --self-test`.
- `./harness/run-lab.sh local`: ejecuta escenarios `01`..`22` en modo solo-lectura con aserción estricta de Huella Cero.
- `./harness/run-lab.sh mutations`: ejecuta escenarios + `13` flujos mutantes/gobernanza (`20/20` tools MCP, `fetch_blueprint_bundle` en 7 stacks, `bootstrap_or_merge_11x` políglota + Vitest 4 `coverage.include`, limpieza segura 3 niveles, compuerta criptográfica `RED -> GREEN`, anclaje `spec_path` en `session_flight_recorder` y ciclo completo SDD/EARS + Living Roadmap).
- `./harness/run-lab.sh resources`: valida `13/13` MCP resources (`?lang=es|en`), `15/15` stacks en manifest + artefactos `v3.18`/`v3.19` (`qa-11x-spec-driven`, `verify_spec_conformance.py`, `mcp_tools_catalog_sha256`, `--graduate`/`roadmapPolicy`), READMEs bilingües políglotas, rechazo de URIs inválidas, `--toolset=core|auto|full` (incl. `v3.17` M1 `LangGraph`/`CrewAI`) y `sec:prompt-guard` (incl. contrabando Unicode `U+E0100..U+E01EF`).
- `./harness/run-lab.sh images --strict-present`: verifica offline los contratos no-root de las `13/13` imágenes base `sinfallas/*` y `mcr.microsoft.com/playwright` (`v1.65.2-noble`).
- `./harness/run-lab.sh benchmark-selftest` (o `make benchmark-selftest`): autodiagnóstico offline de la suite opt-in A/B en `benchmarks/agentic/` (aislamiento, `goodRef`/`badRef` en 8 tareas quirúrgicas incl. `s19-sdd-ears-conformance` y `s21-pg17-view-rls-and-rsc` y comparador estadístico; desacoplado de `all`).
- `./harness/run-lab.sh clean` (o `make clean`): purga `/tmp/qa-11x-sandbox/`.

## Inmutabilidad de Benchmarks
- Los directorios bajo `scenarios/01-*`..`22-*` contienen defectos o líneas base controladas (`07-*`, `13-*`, `16-*`, `18-*`, `20-*` y `22-*` son benchmarks positivos anti falsos positivos) y **no deben modificarse** salvo al actualizar intencionalmente una especificación junto con su `expected-findings.json`.
