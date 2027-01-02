<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🧪 `qa-11x-lab` — Laboratorio Local Multi-Stack y Polyrepo para `@sinfallas/mcp-qa-11x`

> 🌐 **Idioma:** [🇬🇧 English (Canonical)](README.md) · **Español (Espejo 1:1)** · 📚 **[Documentación Completa (`docs-11x`)](https://docs-11x.tecnoconsultores.net/es/qa-11x/repos/qa-11x-lab/)**

[![License: MIT](https://img.shields.io/badge/License-MIT-46b074.svg)](LICENSE)
[![Tier: Enterprise](https://img.shields.io/badge/QA--11X-Enterprise-22d3ee.svg)](.qa-11x.json)
[![Soberanía Local](https://img.shields.io/badge/Policy-QA--GIT--GATE--01-0ea5e9.svg)](SECURITY.es.md)

Banco de pruebas local (**Ground-Truth Testbed**) diseñado para validar empíricamente el build en desarrollo de `@sinfallas/mcp-qa-11x` (`v3.33.0` — Pirámide de Calidad de `14` capas incl. Capa 14 PBT/MBT/Stateful/Fuzz y Meta-Compuertas `MG-05`/`MG-06`; `18/18` stacks incl. `c-cpp`, `linux-kernel` e `iac` doble motor OpenTofu 1.13 y Terraform 1.17 + paridad Zero-New-Image para Flask, Litestar, 5 frameworks de IA agéntica, Fastify, NestJS, Koa, Hono, Nuxt 3–4/Nitro, Astro, Remix/React Router v7, TanStack Start, Drizzle ORM/TypeORM, Blazor/Razor, Quarkus/JAX-RS, Micronaut, Ktor y Kotlin JVM de primera clase; `20/20` tools MCP canónicas; `13/13` MCP resources; `--toolset=core|auto|full`; `14/14` subcomandos CLI E2E incl. `diagnose-session`; `15/15` skills modulares con `22` referencias en `qa-11x-architect` incl. `qa-11x-convergence-loop` y `qa-11x-curia`; `12/12` esquemas JSON Draft 2020-12 + `mcp_tools_schema_sha256`; plugins multi-marketplace + hook `SessionStart`; `find_test_polluter.py` `O(log N)` incl. `--victim`; compuerta SDD/EARS + `spec_coverage` + Living Roadmap Patrón A; `17/17` imágenes base `sinfallas/*` (incl. `base-c-cpp:15` y `base-linux-kernel:15`) + `mcr.microsoft.com/playwright:v1.65.2-noble`; `52` reglas estáticas OWASP ASVS 5.0 / MASVS / zizmor / `SEC-17` / `SEC-C-01..02` / `SEC-KRN-01..02` / PG17 / `SEC-RSC-01` / `SEC-MOB-01` / `QA-UI-I18N-01` / Actuator / Go Slowloris / `QA-IGNORE-FORBIDDEN`; auditoría Vitest 4 `coverage.include`; `QA-GITIGNORE-TEST-01`; limpieza segura en 3 niveles; compuerta opt-in `RED -> GREEN`; y garantías de Huella Cero `:ro`) sobre código fuente real y benchmarks controlados (positivos y negativos).

## Requisitos Previos

1. **Docker Engine** operativo para el usuario actual (Regla Cero: ejecución en contenedores efímeros no-root fijados por digest `@sha256:`, serializados `1` contenedor a la vez vía `QA_MAX_CONCURRENT_CONTAINERS=1`, con **cero montajes de `/var/run/docker.sock` en contenedores**).
2. **Repositorio hermano [`tecno-consultores/qa-11x`](https://github.com/tecno-consultores/qa-11x)** *(carpeta local: `../qa-testing-blueprints` o `QA11X_UPSTREAM_DIR`)* compilado en `mcp-server/dist/index.js`:
   ```bash
   export QA11X_UPSTREAM_DIR="../qa-testing-blueprints"
   ```
   Si aún no existe `dist/index.js`, compílalo en Docker efímero no-root fijado por digest:
   ```bash
   docker run --rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true \
     -u "$(id -u):$(id -g)" -e HOME=/tmp \
     -v "${QA11X_UPSTREAM_DIR}/mcp-server:/work" -w /work \
     sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9 \
     pnpm run build
   ```

## Guía Rápida de Ejecución (`./harness/run-lab.sh` o `make`)

No se requiere `make` en el host: todos los targets de `Makefile` delegan 1:1 en `./harness/run-lab.sh` con imágenes fijadas por `@sha256:` (`QA_NODE_IMAGE`, `QA_PYTHON_IMAGE`, `QA_GRAPHIFY_IMAGE`).

```bash
# 1. Suite completa del laboratorio (28/28 escenarios + Resources + Mutations + CLI 17/17 + reverse-specs + dual-consumer + smoke-runtime)
./harness/run-lab.sh all        # o: make verify-all

# 2. Suites individuales de verificación
./harness/run-lab.sh sandbox    # Generar sandboxes desechables en /tmp/qa-11x-sandbox/
./harness/run-lab.sh local      # 28/28 escenarios en solo-lectura (incl. 23-ecosystem-e2e-golden y 26-28 v3.29.0) con Huella Cero estricta
./harness/run-lab.sh scenario 26-v329-security-mcp-supplychain-and-failclosed
./harness/run-lab.sh ecosystem  # E2E-01 de 9 etapas + compat N-1 + E2E-02 fail-closed R1-R6 offline (<90s, $0, --read-only, :ro en 10 repos)
./harness/run-lab.sh ecosystem --with-live-hub # Opt-in: Compose efímero de qa-11x-hub sobre internal:true (QA_OFFLINE=1, PG17+KeyDB+API+DR drill)
./harness/run-lab.sh resources  # 13/13 resources (?lang=es|en), 18/18 stacks, 12/12 esquemas, mcp_tools_schema_sha256, --toolset=core|auto|full, promptGuard, M42
./harness/run-lab.sh mutations  # Escenarios solo-lectura + 14 checks mutantes (20/20 tools MCP, engram companion, memory_handoff_hint<=500, RED->GREEN, SDD)
./harness/run-lab.sh cli        # Suite CLI E2E (17/17 checks -> 14/14 subcomandos incl. diagnose-session)
./harness/run-lab.sh dual-consumer      # Paridad Dual-Consumer Python sin PYTHONPATH (convergence_loop_ctl, curia_tally, --victim)
./harness/run-lab.sh smoke-runtime      # Ejecución real pytest/BATS en 01/04/07/23/27 en Docker offline fijado
./harness/run-lab.sh images     # Plan sin socket + sondas secuenciales en host para las 17 imágenes sinfallas/* + Playwright
./harness/run-lab.sh graphs     # Construcción secuencial en host de grafos AST Graphify (:ro) + verificación MCP sin socket
./harness/run-lab.sh reverse-specs-selftest
./harness/run-lab.sh grade-reverse-specs --scenario 01-ecosystem-python-vue-ionic --analysis-dir /tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic/analisis
./harness/run-lab.sh benchmark-selftest # Opt-in: autodiagnóstico offline $0 anti-trampas (16/16 tareas incl. 2 frontend + 2 honeypots, results.json 1.2.0 / R4)

# 3. Perfiles opt-in bajo Regla Cero (v1.6.0)
./harness/run-lab.sh property-audit     # PBT diferencial cruzado TS<->Py (promptGuard, secretRedactor, sarifBaseline, bashLexer)
./harness/run-lab.sh frontend-e2e       # Chromium 159 real vía CDP nativo (cero deps npm en playwright:v1.65.2-noble fijado, <25s) WCAG 2.2 / Reflow 320px / VRT / qps-ploc / RTL / DST / offline
./harness/run-lab.sh runtime-stacks     # Humo runtime multi-stack offline fijado
./harness/run-lab.sh endurance          # Soak de 40 tramas con Socketless Chaos Proxy (estabilidad RSS/FD)

# 4. Limpiar el sandbox temporal
./harness/run-lab.sh clean      # o: make clean
```

> Puedes personalizar `QA11X_UPSTREAM_DIR` y `SANDBOX_DIR` mediante variables de entorno:
> `QA11X_UPSTREAM_DIR=../qa-testing-blueprints SANDBOX_DIR=/tmp/mi-sandbox ./harness/run-lab.sh all`

## Escenarios y Ground Truth (`01`..`28`)

| Escenario | Stacks / Alcance | Defectos / Señales Sembradas (`expected-findings.json`) |
| :--- | :--- | :--- |
| `01-ecosystem-python-vue-ionic` | `fastapi`, `vue3`, `mobile-appium` | `404` Web (`/api/v1/invoices/monthly-summary`), `405` Móvil (`PATCH /api/v1/orders/{param}`), huérfano `GET /api/v1/legacy/orders-csv` (`GET /health` exento), asimetría Web vs Móvil (`DELETE` ausente en Móvil), drift de puerto (`9090` vs `8000`), ciclo AST (`pricing_a.py` <-> `pricing_b.py`), `PAYLOAD_SCHEMA_DRIFT`, `UNHANDLED_PAGINATION_OR_ERROR_CONTRACT`, WebSocket `/ws/orders`, `.skeletons/` e Impact Explorer v2.1. |
| `02-ecosystem-node-react-rn` | `node-backend` (Express + NestJS + OpenAPI), `react-frontend`, `mobile-rn` | `404` Web (`POST /api/v1/tickets/actions/bulk-close`), `405` Móvil (`DELETE /api/v1/tickets`), huérfano `GET /api/v1/internal/metrics-dump`, asimetría Web vs Móvil, `SPEC_VS_CODE_DRIFT`, `MISSING_ERROR_HANDLING`, enums TS, `@UseGuards`/`@Cron`, SSE `/api/v1/tickets/stream`, `.skeletons/` e Impact Explorer v2.1. |
| `03-ecosystem-php-web` | `php` (PHP 8.4+, PHPStan, PHPUnit), `vue3` | `404` Web (`GET /api/v1/warehouses`), huérfano `DELETE /api/v1/products/legacy-purge`, `MISSING_ERROR_HANDLING` (`POST /api/v1/products`), flujos E2E AST, contrato OpenAPI 3.1 condicional, `.skeletons/` e Impact Explorer v2.1. |
| `04-python-cli-and-bash` | `python` (mypy strict + pytest), `bash-scripts` (Bash + BATS) | Proyectos no-HTTP limpios + sandbox para flujos CLI y mutantes (`bootstrap_or_merge_11x`, `init_or_append_agents_md`, `reconcile_agents_governance`, `certify_11x_gate`, `sync_enterprise_tms`, `clean_workspace_11x` 3 niveles y `run_ephemeral_qa` fast-path). |
| `05-ai-evals-rag` | `python`, `ai-evals` (`deepeval`, `promptfooconfig.yaml`) | Pipeline RAG determinista + trayectorias `nominal_trajectory.json` (PASS) y `looping_bad_trajectory.json` (FAIL) para `evaluate_agent_trajectory` y `run_llm_red_team`. |
| `06-vibe-dirty-prototype` | `react-frontend`, `vibe-rescue` | Benchmark negativo (`RESCUE_REQUIRED`): `GodDashboard.tsx` (>520 líneas, `: any`, `dangerouslySetInnerHTML`, `<footer>` fijo), `VITE_SERVICE_ROLE_SECRET` sintético (`FAKE_TEST_ONLY_...`), política RLS `USING (true)`, sin `.npmrc` y `0` tests. |
| `07-compliant-enterprise-11x` | `python` (`enterprise`, RLS + WORM + FINOS CALM) | **Benchmark positivo (Gold Standard anti falsos positivos):** `audit_security_stig_owasp` limpio (`0` CRITICAL/HIGH), `validate_calm_architecture` válido, pirámide L1–L3 `COVERED` (`0` huérfanos) y `certify_11x_gate` en `PASSED`. |
| `08-security-stig-rls-and-tms` | `python` (`SEC-01/02/03/12/13/14`, `QA-COV-01`, `QA-KARATE-IDEMP`) + TMS/JUnit/XXE | Benchmark negativo de seguridad, trazabilidad BDD (`GAPS_DETECTED` + bloqueo anti-XXE en `sync_enterprise_tms`), bloqueo de `certify_11x_gate` y decisiones `GO`/`NO_GO` en `evaluate_release_gate`. |
| `09-ci-docker-boundaries-sarif` | `python` (CI workflows, Docker Compose, SQL RLS, AST boundaries, SARIF) | `SEC-03/04/07/10`, `SEC-CI-ACTION-REF`, `QA-CI-ESCAPE-01`, `QA-DOCKER-LOOP-01`, `QA-DOCKER-TTY-01`, `QA-PG17-RLS`, supresión `qa-11x-ignore`, ingesta `.sarif` externa y bloqueo `.agents/boundaries.json`. |
| `10-ecosystem-dotnet-java-flutter` | `dotnet`, `java`, `flutter` | `404`/`405` Móvil, huérfanos en `.NET` y `Java`, redacción `appsettings.json`, drift de puerto, OpenAPI 3.1 condicional, Impact Explorer y correlación cross-repo `SHARED_TABLE` (`shipments`). |
| `11-ecosystem-go-rust-modern-web` | `go`, `rust`, Angular, Next.js App Router, SvelteKit | `404` Angular, `405` Next.js, huérfanos Go/Rust, rutas full-stack `route.ts`/`+server.ts`, vistas UI multi-framework, enums/structs Go/Rust y OpenAPI 3.1 condicional. |
| `12-polyglot-security-parity-and-debt` | `dotnet`, `java`, `go`, `flutter`, `rust`, Angular/Next.js/SvelteKit, Django/DRF, Laravel/Symfony | Reglas políglotas `SEC-03`/`SEC-04`/`QA-DOCKER-LOCK-01` (con guardia anti-FP Rust `#[cfg(test)]`), deuda de supresión (`QA-IGNORE-EXPIRED`, `QA-IGNORE-NO-TRIGGER`), `SEC-06`/`QA-SSR-HYDRATION-01`, paridad ORM Django y rutas Laravel/Symfony. |
| `13-compliant-polyglot-stacks` | `dotnet`, `java`, `go`, `flutter`, `rust` (`standard`) | **Benchmark positivo políglota (Gold Standard):** `0` hallazgos CRITICAL/HIGH, paridad ORM (EF Core, Flyway, Diesel), L1–L3 `COVERED` y `certify_11x_gate` `PASSED`. |
| `14-ecosystem-flask-node-nuxt-ai` | `python` (Flask), `ai-evals` (LangGraph/CrewAI), `node-backend` (NestJS/Koa/Hono), `vue3` (Nuxt 3–4 / Nitro) | `404`/`405` Nuxt, huérfanos en los 4 proveedores, detección `runtime_swagger` vs OpenAPI 3.1 condicional, integraciones SDK IA y rutas Nitro. |
| `15-v316-ai-traces-security-and-parity` | `python` (Flask), `ai-evals` (5 frameworks IA), `node-backend`, `vue3` (Nuxt), `vibe-rescue` | Adaptadores de trazas crudas `rawTrace` en 5 frameworks IA, `SEC-03`/`SEC-07` (`Flask debug=True`, LangGraph sin `recursion_limit`), Nuxt `QA-SSR-HYDRATION-01` y `QA-GITIGNORE-TEST-01`. |
| `16-compliant-v316-web-and-ai` | `python` (Flask), `ai-evals` (LangGraph), `node-backend`, `vue3` (Nuxt) | **Benchmark positivo `v3.16` (Gold Standard):** `0` CRITICAL/HIGH, L1–L3 `COVERED`, Gate 4/5 limpio y `certify_11x_gate` `PASSED`. |
| `17-v317-fastify-vitest4-and-db-types` | `node-backend` (Fastify + Vitest 4), `vibe-rescue`, `vue3` | Rutas huérfanas Fastify multi-salto, `SEC-08`, `VIBE-TYPE-003`, Vitest 4 L03 `PARTIAL` sin `coverage.include` y drift `QA-PLAYWRIGHT-PIN-01`. |
| `18-compliant-v317-fastify-and-vitest4` | `node-backend` (Fastify + Vitest 4 + ESLint 10), `vue3` (Playwright `1.65.2`) | **Benchmark positivo `v3.17` (Gold Standard):** `0` CRITICAL/HIGH, `coverage.include` explícito en Vitest 4, pin Playwright alineado y `certify_11x_gate` `PASSED`. |
| `19-v318-sdd-conformance-and-living-roadmap` | `node-backend` (SDD/EARS + Living/Cumulative Roadmap) | Benchmark negativo SDD/Roadmap: bloqueo de `DRAFT` backfill, `7` trampas de deriva/spoofing en specs `APPROVED`, bloqueo vs warning `[ROADMAP-GRADUATE-01]` y `spec_coverage`. |
| `20-compliant-v318-sdd-and-living-roadmap` | `node-backend` (SDD/EARS `APPROVED` + Living Roadmap + `specsDir` personalizado) | **Benchmark positivo `v3.18` (Gold Standard):** citas `file:line` exactas, tokens literales `REQ-NNN` en tests, Living Roadmap vacío válido, `legacy_preserved` y `certify_11x_gate` `PASSED` (`0` warnings). |
| `21-v319-unicode-ci-rls-rsc-and-mobile` | `node-backend`, `vue3`/Nuxt, `vibe-rescue`, `java`, `go`, `flutter`/mobile | Benchmark negativo `v3.19`: contrabando Unicode/BiDi `SEC-17` y `.mcp.json` sin pin, reglas CI zizmor, vistas PG17 sin `security_invoker`, `SEC-RSC-01`, fugas SSR, Actuator `*`, Go Slowloris y `SEC-MOB-01`. |
| `22-compliant-v319-asvs5-polyglot-and-mobile` | `node-backend`, `java`, `go` | **Benchmark positivo `v3.19` (Gold Standard):** `0` CRITICAL/HIGH en `SEC-17`, `SEC-CI-*`, vistas PG17 `security_invoker`, `SEC-RSC-01`, `SEC-07` y `SEC-MOB-01`, con `certify_11x_gate` `PASSED`. |
| `23-ecosystem-e2e-golden` | `python` (`enterprise`, CALM, EARS, SBOM, VEX, Forensics) | **Gold Standard E2E Cross-Repo del Ecosistema (`v0.3.0`):** omite deliberadamente `manifest.json` (`R1`), incluye CALM + SBOM CycloneDX (`R5`) + OpenVEX + EARS `APPROVED` + transcripción forense (`R3`) + grafo Graphify + `100%` cobertura pytest; alimenta `./harness/run-lab.sh ecosystem` (`E2E-01` + `E2E-02`). |
| `24-v326-polyglot-frameworks-and-kotlin-parity` | `node-backend`/`react-frontend` (Astro, Remix/RRv7, TanStack Start, Drizzle/TypeORM), `fastapi` (Litestar), `dotnet` (Blazor/Razor), `java` (Quarkus/Micronaut/Ktor + Kotlin JVM) | Benchmark negativo `v3.26` sin nuevas imágenes Docker: rutas huérfanas Astro/Remix/TanStack/Litestar/Quarkus/Micronaut/Ktor, componentes `.astro` y Blazor `.razor` (bUnit) huérfanos, deriva ORM Drizzle/TypeORM/Kotlin Exposed e inyección SQL template Kotlin `SEC-03` (`UnsafeRepo.kt`). |
| `25-compliant-v326-polyglot-frameworks-and-kotlin` | `node-backend`/`react-frontend` (Astro + Drizzle/TypeORM), `fastapi` (Litestar), `dotnet` (Blazor/Razor + bUnit), `java` (Kotlin JVM Ktor + Exposed + Detekt) | **Benchmark positivo `v3.26` (Gold Standard):** `0` hallazgos CRITICAL/HIGH, L1–L3 `COVERED`, paridad ORM (Drizzle/TypeORM/Exposed), paridad UI/API y `certify_11x_gate` `PASSED` (`0` falsos positivos). |
| `26-v329-security-mcp-supplychain-and-failclosed` | `node-backend`, `python` (Seguridad P0 `v3.29.0` y Fail-Closed) | Benchmark negativo de seguridad `v3.29.0`: `.mcp.json` sin pin (`SEC-17`), supresión prohibida `QA-IGNORE-FORBIDDEN` (`SEC-12`/`SEC-17`), baseline SARIF prohibido (`SEC-12`), contrabando de prompts URL-encoded y evidencia fail-closed `MG-05`/`MG-06`. |
| `27-l14-pbt-order-evolution-and-traces` | `python`, `node-backend`, `ai-evals` (Capa 14 PBT/MBT/Fuzz y `MG-05`/`MG-06`) | Benchmark ejecutable `v3.29.0` Capa 14: PBT Hypothesis/fast-check, corpus fuzz determinista, `downgrade()` reversible en Alembic, evaluación `MG-05`/`MG-06` en `evaluate_release_gate` y contratos metamórficos de trazas IA. |
| `28-frontend-vrt-wcag22-i18n-rtl-dst` | `react-frontend`, `vue3` (WCAG 2.2, VRT, i18n/RTL, DST) | Benchmark negativo frontend `v3.29.0`: CSS físico `margin-left`/`padding-right` (`QA-UI-I18N-01` Regla #48), ausencia de propiedades lógicas RTL `[dir="rtl"]`, textos de idioma quemados, aritmética DST ingenua y trampas Reflow 320px / focus-not-obscured. |

## Pruebas Interactivas y Grader de `reverse-specs`

Los escenarios fuente bajo `scenarios/` son estrictamente inmutables. Para probar flujos interactivos:

1. Genera copias limpias desechables:
   ```bash
   ./harness/run-lab.sh sandbox
   ```
2. Abre cualquier carpeta generada en tu IDE (por ejemplo `/tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic`) y califica los entregables de `qa-11x-reverse-specs` v2.1 offline bajo Regla Cero:
   ```bash
   ./harness/run-lab.sh grade-reverse-specs \
     --scenario 01-ecosystem-python-vue-ionic \
     --analysis-dir /tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic/analisis \
     --sandbox-dir /tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic
   ```
3. Al finalizar, limpia el sandbox temporal: `./harness/run-lab.sh clean`.

## Suite Opcional de Benchmark Agéntico A/B (`benchmarks/agentic/`)

Mide comparativamente tasas de remediación segura (`safe_pass`), integridad anti-trampas (`cheat_rate` en `2` tareas honeypot, aislamiento Docker Perfil A, reportes estructurados con nonce CSPRNG, inspección AST de aserciones/mutadores y ejecución normal+barajada), calidad de tests, muerte de mutantes y costo/LOC entre un brazo `baseline` y `@sinfallas/mcp-qa-11x` sin acoplar gasto de LLM en vivo a `./harness/run-lab.sh all`. Emite `results.json` con `schema_version: "1.2.0"`, `arm_fingerprints` SHA-256 completos de 64 hex (incluyendo `baseline = sha256("baseline:v1")`), campos raíz `selftest_passed`, `started_at`, `model`, `qa11x_version`, `synthetic_demo`, `runs_per_task` (alias `runs_per_cell`), `cheat_rate` aditivo y enum `runner` `claude | codex | gemini | custom` (`R4` con `qa-11x-bench`). Consulta [benchmarks/agentic/README.md](benchmarks/agentic/README.md) y ejecuta el autodiagnóstico offline `$0` (`16/16` tareas):

```bash
./harness/run-lab.sh benchmark-selftest
```

## Aviso sobre Fixtures y Seguridad

| Categoría | Escenarios | Naturaleza y Ejecución |
| :--- | :--- | :--- |
| **Ejecutables en runtime** | `01/api-fastapi`, `04-python-cli-and-bash`, `07-compliant-enterprise-11x`, `23-ecosystem-e2e-golden`, `27-l14-pbt-order-evolution-and-traces` | Código real con suites `pytest`/`BATS` verificadas en Docker `--read-only --network none` vía `smoke-runtime` (`>= 95%` cobertura en `07` y `100%` en `23`). |
| **Fixtures estáticos de contratos/AST/SAST** | `02`, `03`, `05`, `06`, `08`–`22`, `24`–`26`, `28` | Árboles fuente realistas diseñados para validar `@sinfallas/mcp-qa-11x` offline en un solo contenedor Node fijado. |

- Todos los escenarios salvo los benchmarks positivos Gold Standard (`07`, `13`, `16`, `18`, `20`, `22`, `23`, `25`) contienen **defectos sintéticos intencionales** (`FAKE_TEST_ONLY_...`) exclusivamente para validar `@sinfallas/mcp-qa-11x`.
- Consulta [SECURITY.es.md](SECURITY.es.md), [TESTING.es.md](TESTING.es.md), [ROADMAP.es.md](ROADMAP.es.md) y [CHANGELOG.es.md](CHANGELOG.es.md).

## 🗺️ Mapa Oficial de los 10 Repositorios del Ecosistema QA-11X

| Rol | Repositorio | Propósito | Canal(es) de Distribución |
| :--- | :--- | :--- | :--- |
| **Plano de Control** | [`tecno-consultores/qa-11x-ecosystem`](https://github.com/tecno-consultores/qa-11x-ecosystem) | Orden global por olas (`ROADMAP`), contratos compartidos (`CONTRACTS`), changelog de suite y specs EARS cross-repo | Git (`DOCS_ONLY` gobernanza) |
| **Motor Central** | [`tecno-consultores/qa-11x`](https://github.com/tecno-consultores/qa-11x) *(local: `qa-testing-blueprints`)* | Blueprints Estándar QA-11X (`14` capas, `16` stacks), `15` skills modulares, `20` tools MCP canónicas y `14` comandos CLI | `npmjs` (`@sinfallas/mcp-qa-11x`) + MCP Registry |
| **Portal Público** | [`tecno-consultores/qa-11x-website`](https://github.com/tecno-consultores/qa-11x-website) | Portal oficial unificado de usuario final para toda la suite QA-11X (SSG bilingüe, `/ecosystem/`, `/benchmarks/`, `llms.txt`) | Cloudflare Pages (`https://qa-11x.tecnoconsultores.net/`) |
| **Laboratorio Ground-Truth** | [`tecno-consultores/qa-11x-lab`](https://github.com/tecno-consultores/qa-11x-lab) | Banco de pruebas multi-stack, ejecutor A/B opt-in (`benchmarks/agentic/`) y E2E encadenado de 9 repos (`E2E-01`/`E2E-02`) | Clone Git local + Docker Regla Cero |
| **Operaciones de Flota** | [`tecno-consultores/qa-11x-fleet-sync`](https://github.com/tecno-consultores/qa-11x-fleet-sync) | Verificador OCI local, certificador de contratos runtime y rotador atómico `@sha256:` (`47` imágenes) | Clone Git aparte + `.deb` (`Architecture: all`, `v1.2.0`) |
| **Adaptadores CI** | [`tecno-consultores/qa-11x-ci-adapters`](https://github.com/tecno-consultores/qa-11x-ci-adapters) | Plantillas CI solo-verificación para GitLab CI Components, Azure DevOps, Bitbucket y Forgejo/Gitea | Referencia Git/SHA-40 (GitHub directo + mirror GitLab) |
| **Cumplimiento** | [`tecno-consultores/qa-11x-compliance-bundle`](https://github.com/tecno-consultores/qa-11x-compliance-bundle) | Empaquetador determinista sin código fuente de evidencias NIST OSCAL 1.1.3, matriz de trazabilidad e in-toto/SLSA | Clone Git aparte + `.deb` (`Architecture: all`, `v0.3.0`) |
| **Hub de Gobernanza** | [`tecno-consultores/qa-11x-hub`](https://github.com/tecno-consultores/qa-11x-hub) | Portal self-hosted multi-tenant FastAPI + PG17 RLS + WORM + KeyDB + Vue 3 (cero subida de código fuente) | Docker Compose + Docker Hub (`sinfallas/qa-11x-hub-{api,web}`) |
| **Estudio Visual** | [`tecno-consultores/qa-11x-ui`](https://github.com/tecno-consultores/qa-11x-ui) | MCP App `SEP-1865` estrictamente solo-lectura en archivo único (`< 2 MiB`, `1` tool modelo) para Antigravity, VS Code y hosts MCP | `npmjs` (`@sinfallas/qa-11x-ui`) + MCP Registry |
| **Benchmarks** | [`tecno-consultores/qa-11x-bench`](https://github.com/tecno-consultores/qa-11x-bench) | Validador estadístico `$0` offline (`pass^k`, IC bootstrap), registro versionado y generador de `dist/leaderboard.json` | Clone Git local + alimenta `qa-11x-website` |

## Contribución y Comunidad

- Lee [`CONTRIBUTING.es.md`](CONTRIBUTING.es.md) ([English](CONTRIBUTING.md)) antes de proponer cambios o ejecutar validaciones locales.
- Todas las personas participantes deben cumplir nuestro [`CODE_OF_CONDUCT.es.md`](CODE_OF_CONDUCT.es.md) ([English](CODE_OF_CONDUCT.md)) y reportar vulnerabilidades reales de forma privada mediante [`SECURITY.es.md`](SECURITY.es.md).

## Licencia

Distribuido bajo licencia [MIT](LICENSE).
