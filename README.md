# `qa-11x-lab` — Laboratorio Local Multi-Stack y Polyrepo para `@sinfallas/mcp-qa-11x`

Banco de pruebas local (**Ground-Truth Testbed**) diseñado para validar empíricamente el build en desarrollo de `@sinfallas/mcp-qa-11x` (`v3.19.0` + Milestone 42 — `15/15` stacks + paridad Zero-New-Image para Flask, 5 frameworks de IA agéntica, Fastify, NestJS, Koa, Hono HTTP/OpenAPI y Nuxt 3–4 / Nitro, `20/20` tools MCP, `13/13` MCP resources, `--toolset=core|auto|full`, `14/14` subcomandos CLI E2E incl. `diagnose-session`, `13/13` skills modulares con `16` referencias en `qa-11x-architect`, plugins multi-marketplace + hook `SessionStart`, `find_test_polluter.py` `O(log N)`, compuerta SDD/EARS + `spec_coverage` + Living Roadmap Patrón A, `13/13` imágenes base `sinfallas/*` + `mcr.microsoft.com/playwright:v1.65.2-noble`, `45` reglas estáticas alineadas a OWASP ASVS 5.0 + MASVS + zizmor CI/CD + `SEC-17` Unicode/MCP Anti-Rug-Pull `mcp_tools_catalog_sha256` + PG17 Views `security_invoker` + `SEC-RSC-01` + `SEC-MOB-01` + Spring Actuator/Go Slowloris, auditoría Vitest 4 `coverage.include`, compuerta `QA-GITIGNORE-TEST-01`, limpieza segura en 3 niveles, compuerta opt-in `RED -> GREEN`, garantías de Huella Cero `:ro` y skills `qa-11x-architect`, `qa-11x-reverse-specs` v2.1, `qa-11x-vibe-rescue` y `qa-11x-spec-driven`) sobre código fuente real ejecutable y benchmarks controlados (positivos y negativos).

## Requisitos Previos

1. **Docker** operativo para el usuario actual (Regla Cero: ejecución efímera no-root con `sinfallas/base-node-ionic:26`, 1 contenedor a la vez).
2. **Repositorio hermano [`qa-testing-blueprints`](https://github.com/tecno-consultores/qa-testing-blueprints)** compilado en `mcp-server/dist/index.js` (por defecto se busca en `../qa-testing-blueprints` o vía `QA11X_UPSTREAM_DIR`):
   ```bash
   export QA11X_UPSTREAM_DIR="../qa-testing-blueprints"
   ```
   Si aún no existe `dist/index.js`, compílalo en Docker efímero no-root:
   ```bash
   docker run --rm --restart=no --network none \
     -u "$(id -u):$(id -g)" -e HOME=/tmp \
     -v "${QA11X_UPSTREAM_DIR}/mcp-server:/work" -w /work \
     sinfallas/base-node-ionic:26 pnpm run build
   ```

## Guía Rápida de Ejecución (`./harness/run-lab.sh` o `make`)

No se requiere `make` en el host: todos los targets delegan en `./harness/run-lab.sh`.

```bash
# 1. Suite completa del laboratorio (41/41 MCP+Resources+PromptGuard+M42+Mutations, 12/12 checks CLI -> 14/14 subcomandos, grader reverse-specs)
./harness/run-lab.sh all        # o: make verify-all

# 2. Suites individuales
./harness/run-lab.sh sandbox    # Generar sandboxes desechables en /tmp/qa-11x-sandbox/
./harness/run-lab.sh local      # 22/22 escenarios en solo-lectura con Huella Cero
./harness/run-lab.sh scenario 22-compliant-v319-asvs5-polyglot-and-mobile
./harness/run-lab.sh resources  # 13/13 resources (?lang=es|en), 15/15 stacks + v3.19/M42 manifest, --toolset=core|auto|full, promptGuard y plugins+hook SessionStart
./harness/run-lab.sh mutations  # Escenarios solo-lectura + 13 checks mutantes (20/20 tools MCP, 3-level clean, RED->GREEN, SDD/Living Roadmap)
./harness/run-lab.sh cli        # Suite CLI E2E (12/12 checks -> 14/14 subcomandos incl. diagnose-session, 13 skills+M42 refs, uninstall, --share/--badge, v3.16–v3.19)
./harness/run-lab.sh images     # Verificación offline de contratos de las 13 imágenes sinfallas/* + Playwright v1.65.2-noble
./harness/run-lab.sh graphs     # Construcción real de grafos AST Graphify (:ro) y ciclos
./harness/run-lab.sh reverse-specs-selftest
./harness/run-lab.sh grade-reverse-specs --scenario 01-ecosystem-python-vue-ionic --analysis-dir /tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic/analisis
./harness/run-lab.sh dual-consumer  # Opt-in: paridad Dual-Consumer Python sin PYTHONPATH (base-python-uv:3.15)

# 3. Limpiar el sandbox temporal
./harness/run-lab.sh clean      # o: make clean
```

> Puedes personalizar `QA11X_UPSTREAM_DIR` y `SANDBOX_DIR` mediante variables de entorno:
> `QA11X_UPSTREAM_DIR=/ruta/a/qa-testing-blueprints SANDBOX_DIR=/tmp/mi-sandbox ./harness/run-lab.sh all`

## Escenarios y Ground Truth (`01`..`22`)

| Escenario | Stacks / Alcance | Defectos / Señales Sembradas (`expected-findings.json`) |
| --- | --- | --- |
| `01-ecosystem-python-vue-ionic` | `fastapi`, `vue3`, `mobile-appium` | `404` Web (`/api/v1/invoices/monthly-summary`), `405` Móvil (`PATCH /api/v1/orders/{param}`), huérfano `GET /api/v1/legacy/orders-csv` (`GET /health` exento), asimetría Web vs Móvil (`DELETE` ausente en Móvil), drift de puerto (`9090` vs `8000`), ciclo AST (`pricing_a.py` <-> `pricing_b.py`), `PAYLOAD_SCHEMA_DRIFT` (`OrderDto` vs `OrderResponse`), `UNHANDLED_PAGINATION_OR_ERROR_CONTRACT`, enum `OrderStatus`, FKs/relaciones `Order`<->`Customer`, WebSocket `/ws/orders`, `.skeletons/` e Impact Explorer v2.1. |
| `02-ecosystem-node-react-rn` | `node-backend` (Express + NestJS + OpenAPI), `react-frontend`, `mobile-rn` | `404` Web (`POST /api/v1/tickets/actions/bulk-close`), `405` Móvil (`DELETE /api/v1/tickets`), huérfano `GET /api/v1/internal/metrics-dump` (+ `export`), asimetría Web vs Móvil (`PUT /api/v1/tickets/{param}` solo en Web), `SPEC_VS_CODE_DRIFT` OpenAPI vs código, `MISSING_ERROR_HANDLING`, enums TS, `@UseGuards`/`@Cron`, SDK `@sentry/node`, SSE `/api/v1/tickets/stream`, `.skeletons/` e Impact Explorer v2.1. |
| `03-ecosystem-php-web` | `php` (PHP 8.4+, PHPStan, PHPUnit), `vue3` | `404` Web (`GET /api/v1/warehouses`), huérfano `DELETE /api/v1/products/legacy-purge`, `MISSING_ERROR_HANDLING` (`POST /api/v1/products`), flujos E2E AST, contrato OpenAPI 3.1 condicional, `.skeletons/` e Impact Explorer v2.1. |
| `04-python-cli-and-bash` | `python` (mypy strict + pytest), `bash-scripts` (Bash + BATS) | Proyectos no-HTTP limpios + sandbox para flujos CLI y mutantes (`bootstrap_or_merge_11x`, `init_or_append_agents_md`, `reconcile_agents_governance`, `certify_11x_gate`, `sync_enterprise_tms`, `clean_workspace_11x` 3 niveles, `run_ephemeral_qa` fast-path). |
| `05-ai-evals-rag` | `python`, `ai-evals` (`deepeval`, `promptfooconfig.yaml`) | Pipeline RAG determinista + trayectorias `nominal_trajectory.json` (PASS) y `looping_bad_trajectory.json` (FAIL) para `evaluate_agent_trajectory` y `run_llm_red_team`. |
| `06-vibe-dirty-prototype` | `react-frontend`, `vibe-rescue` | Benchmark negativo (`RESCUE_REQUIRED`): `GodDashboard.tsx` (>520 líneas, `: any`, `dangerouslySetInnerHTML`, `<footer>` fijo), `VITE_SERVICE_ROLE_SECRET` sintético (`FAKE_TEST_ONLY_...`), política RLS `USING (true)`, sin `.npmrc` y `0` tests. |
| `07-compliant-enterprise-11x` | `python` (`enterprise`, RLS + WORM + FINOS CALM) | **Benchmark positivo (Gold Standard anti falsos positivos):** `audit_security_stig_owasp` limpio (`0` CRITICAL/HIGH), `validate_calm_architecture` válido, pirámide L1–L3 `COVERED` (`0` huérfanos) y `certify_11x_gate` en `PASSED`. |
| `08-security-stig-rls-and-tms` | `python` (`SEC-01/02/03/12/13/14`, `QA-COV-01`, `QA-KARATE-IDEMP`) + TMS/JUnit/XXE | Benchmark negativo de seguridad, trazabilidad BDD (`GAPS_DETECTED` + bloqueo anti-XXE en `sync_enterprise_tms`), bloqueo de `certify_11x_gate` y decisiones `GO`/`NO_GO` en `evaluate_release_gate`. |
| `09-ci-docker-boundaries-sarif` | `python` (CI workflows, Docker Compose, SQL RLS, AST boundaries, SARIF) | `SEC-03/04/07/10`, `SEC-CI-ACTION-REF`, `QA-CI-ESCAPE-01`, `QA-DOCKER-LOOP-01`, `QA-DOCKER-TTY-01`, `QA-PG17-RLS`, supresión `qa-11x-ignore`, ingesta `.sarif` externa y bloqueo `.agents/boundaries.json` en `certify_11x_gate`. |
| `10-ecosystem-dotnet-java-flutter` | `dotnet` (ASP.NET Core + EF Core), `java` (Spring Boot + JPA), `flutter` (Dart + Dio + GoRouter) | `404` Móvil (`/api/v1/customs/manifests`), `405` Móvil (`DELETE /api/v1/shipments`), huérfanos en `.NET` (`/api/v1/legacy/shipments-csv`) y `Java` (`DELETE /api/v1/warehouses/legacy-sync`), redacción `appsettings.json` (`ConnectionStrings:DefaultConnection`), drift `Fulfillment:ServicePort`, generación condicional OpenAPI 3.1 YAML (`contracts/*.openapi.yaml`), `ecosystem-impact.json`/`impact-explorer.html` y correlación cross-repo `SHARED_TABLE` (`shipments`). |
| `11-ecosystem-go-rust-modern-web` | `go` (`net/http`/chi), `rust` (Axum + Actix-web), `react-frontend`/`node-backend` (Angular + Next.js App Router + SvelteKit) | `404` Angular (`/api/v1/metrics/nonexistent-rollup`), `405` Next.js (`DELETE /api/v1/billing/invoices`), huérfanos en Go (`/api/v1/metrics/legacy-dump`) y Rust (`DELETE /api/v1/billing/legacy-audit`), rutas full-stack Next.js `route.ts` y SvelteKit `+server.ts`, vistas UI multi-framework, enums/structs Go/Rust y OpenAPI 3.1 condicional. |
| `12-polyglot-security-parity-and-debt` | `dotnet`, `java`, `go`, `flutter`, `rust`, Angular/Next.js/SvelteKit, Django/DRF, Laravel/Symfony | Reglas políglotas `SEC-03`/`SEC-04`/`QA-DOCKER-LOCK-01` (con guardia anti-falso-positivo Rust `#[cfg(test)]`), deuda de supresión `QA-IGNORE-EXPIRED` + `QA-IGNORE-NO-TRIGGER`, `SEC-06`/`QA-SSR-HYDRATION-01` y Vibe-Rescue 4 campos (`NG_APP_*`, `PUBLIC_*`), paridad ORM Django (`billing_ledgerentry`) y rutas huérfanas Laravel/Symfony (`routes/api.php`, `#[Route]`, `config/routes.yaml`). |
| `13-compliant-polyglot-stacks` | `dotnet`, `java`, `go`, `flutter`, `rust` (`standard`) | **Benchmark positivo políglota (Gold Standard anti falsos positivos):** `0` hallazgos CRITICAL/HIGH (incl. `// SAFETY:`, `#[cfg(test)]` y Dockerfiles con flags de lockfile), paridad ORM (EF Core, Flyway, Diesel), pirámide L1–L3 validada y `certify_11x_gate` `PASSED` en los 5 stacks nuevos. |
| `14-ecosystem-flask-node-nuxt-ai` | `python` (Flask), `ai-evals` (LangGraph/CrewAI), `node-backend` (NestJS/Koa/Hono HTTP/OpenAPI), `vue3` (Nuxt 3–4 / Nitro) | `404` Nuxt (`/api/v1/hono/nonexistent-manifest`), `405` Nuxt (`DELETE /api/v1/tags`), huérfanos en Flask, NestJS, Koa y Hono, detección `runtime_swagger` (`koa2-swagger-ui`, `@hono/zod-openapi`) vs generación condicional OpenAPI 3.1 (Flask/NestJS), integraciones SDK IA (`LangGraph`, `CrewAI`) y rutas Nitro (`server/api/**`, `server/routes/**`). |
| `15-v316-ai-traces-security-and-parity` | `python` (Flask), `ai-evals` (5 frameworks IA), `node-backend` (NestJS/Koa/Hono), `vue3` (Nuxt 3–4 / Nitro), `vibe-rescue` | Adaptadores de trazas crudas `rawTrace` para los 5 frameworks de IA (`LangChain`, `LangGraph`, `LlamaIndex`, `CrewAI`, `AutoGen` + passthrough `promptGuard`), SAST `SEC-03` RCE agéntico y `SEC-07` (`Flask debug=True` + LangGraph sin `recursion_limit`, con guardias anti-FP), Nuxt `QA-SSR-HYDRATION-01` + `VIBE-SEC-001` (`NUXT_PUBLIC_*`) + NestJS `VIBE-TYPE-003`, huérfanos Gate 4/5 multi-framework y compuerta `QA-GITIGNORE-TEST-01` (`zero_ignored_tests`). |
| `16-compliant-v316-web-and-ai` | `python` (Flask), `ai-evals` (LangGraph), `node-backend` (NestJS/Koa/Hono), `vue3` (Nuxt 3–4 / Nitro) | **Benchmark positivo `v3.16` (Gold Standard anti falsos positivos):** `0` hallazgos CRITICAL/HIGH (incl. `debug` condicional, `recursion_limit`, `onMounted`/`import.meta.client`, exclusión `.nuxt`, exenciones `app.vue`/`error.vue`/`layouts/*.vue` y pragma `# qa-gitignore-test-ok`), pirámide L1–L3 `COVERED` (incl. `nuxi typecheck`), Gate 4/5 y `certify_11x_gate` `PASSED`. |
| `17-v317-fastify-vitest4-and-db-types` | `node-backend` (Fastify + Vitest 4), `vibe-rescue`, `vue3` (Playwright drift) | **Benchmark negativo `v3.17`:** rutas huérfanas Fastify multi-salto (`autoPrefix`, `register(..., { prefix })`, `.route({ method, url })` con guardia anti-FP `.inject()`), `SEC-08` (`@fastify/helmet` con `contentSecurityPolicy: false`), `VIBE-TYPE-003` en rutas mutantes Fastify, degradación L03 a `PARTIAL` en Vitest 4 sin `coverage.include` y con `coverage.all: true`, y drift `QA-PLAYWRIGHT-PIN-01` (`1.52.0` vs `v1.65.2-noble`). |
| `18-compliant-v317-fastify-and-vitest4` | `node-backend` (Fastify + `@fastify/helmet`/`@fastify/swagger` + Vitest 4 + ESLint 10), `vue3` (Vitest 4 + Playwright `1.65.2`) | **Benchmark positivo `v3.17` (Gold Standard anti falsos positivos):** `0` hallazgos CRITICAL/HIGH, pirámide L1–L3 `COVERED` con evidencia explícita `Vitest 4+ coverage.include explícito verificado`, pin Playwright `1.65.2` alineado al digest multi-arquitectura, Gate 4/5 y `certify_11x_gate` `PASSED`. |
| `19-v318-sdd-conformance-and-living-roadmap` | `node-backend` (SDD/EARS + Living/Cumulative Roadmap) | **Benchmark negativo `v3.18`:** `DRAFT` (`Origin: BACKFILL_AS_BUILT`) bloqueando certificación de código, 7 trampas de deriva en spec `APPROVED` (`DELTA_PENDING`, `file:line` fuera de rango `L999`, token literal `REQ-002` ausente en test, downgrade de `[MUST]`, autocita `.spec.md` como test, `DEVIATION` sin `DELTA-APPROVED`, reutilización `RETIRED`), Living Roadmap (`roadmapPolicy: "living"`) bloqueando hito `100%` (`[ROADMAP-GRADUATE-01]`) y Cumulative Roadmap emitiendo warning no-bloqueante `[ROADMAP-GRADUATE-01]` + `spec_coverage` informativo sin penalizar `pyramid_score_pct`. |
| `20-compliant-v318-sdd-and-living-roadmap` | `node-backend` (SDD/EARS `APPROVED` + Living Roadmap vacío + `specsDir` personalizado + `legacy_preserved`) | **Benchmark positivo `v3.18` (Gold Standard anti falsos positivos):** spec `APPROVED` con citas `file:line` reales y tokens `REQ-NNN` en tests, Living Roadmap vacío válido, `specsDir: "specs/custom"` + exención `governanceDocs["ROADMAP.md"]: "legacy_preserved"`, L1–L3 `COVERED`, `0` módulos sin spec y `certify_11x_gate` `PASSED` con `0` warnings. |
| `21-v319-unicode-ci-rls-rsc-and-mobile` | `node-backend`, `vue3`/Nuxt, `vibe-rescue`, `java`, `go`, `flutter`/mobile | **Benchmark negativo `v3.19`:** `SEC-17` (Trojan Source BiDi, contrabando `U+E0100..U+E01EF` en `AGENTS.md`, `.mcp.json` con token sintético, `npx` sin pin y tool-poisoning), GitHub Actions zizmor (`SEC-CI-INJECT-01`, `SEC-CI-PR-TARGET-01`, `SEC-CI-ARTIPACKED-01` bloqueante en tier `enterprise`), vistas PG17 sin `security_invoker` (`QA-PG17-RLS` + `VIBE-RLS-002`), React Server Actions sin Zod/sesión (`SEC-RSC-01` + `VIBE-TYPE-003`), fugas SSR `ref()`/`reactive()` a nivel módulo (`QA-SSR-HYDRATION-01`), webhooks sin firma HMAC + dependencias sin lockfile/wildcard (`VIBE-SEC-001` + `VIBE-QA-005`), Spring Actuator `*` y Go Slowloris `http.ListenAndServe` (`SEC-07`), y OWASP MASVS móvil (`SEC-MOB-01`). |
| `22-compliant-v319-asvs5-polyglot-and-mobile` | `node-backend` (ASVS 5.0 + PG17 + RSC + CI), `java` (Actuator restringido + Android/iOS HTTPS), `go` (`http.Server` con `ReadHeaderTimeout`) | **Benchmark positivo `v3.19` (Gold Standard anti falsos positivos):** `0` hallazgos CRITICAL/HIGH (incl. emojis `U+FE0F`, bandera ISO Escocia válida, `.mcp.json` fijado por SHA/versión, workflow con indirección `env:` y `persist-credentials: false`, vistas `WITH (security_invoker = true)` + `MATERIALIZED VIEW`, `loginAction` pre-auth + `updateProfile` con Zod/sesión, `stripe.ts` con HMAC `timingSafeEqual` + `WebhookBadge.ts`/`peerDependencies`, Spring Actuator restringido + perfil local exento, Go `ReadHeaderTimeout` y almacenamiento móvil HTTPS/no-sensible), L1–L3 `COVERED` y `certify_11x_gate` `PASSED`. |

## Pruebas Interactivas en Antigravity y Grader de `reverse-specs`

Los escenarios fuente bajo `scenarios/` son inmutables. Para probar flujos interactivos:

1. Genera copias limpias:
   ```bash
   ./harness/run-lab.sh sandbox
   ```
2. Abre en Antigravity cualquiera de las carpetas generadas:
   - **Skill `qa-11x-reverse-specs` v2.1:** abre `/tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic` y solicita generar los 6 entregables v2.1 (`analisis/00-resumen-ecosistema.md` .. `05-inconsistencias-y-mejoras.md`). Califica automáticamente los entregables generados bajo Regla Cero con Huella Cero:
     ```bash
     ./harness/run-lab.sh grade-reverse-specs \
       --scenario 01-ecosystem-python-vue-ionic \
       --analysis-dir /tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic/analisis \
       --sandbox-dir /tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic
     ```
   - **Bootstrap / Merge (`quickstart` / `bootstrap_or_merge_11x`):** abre `/tmp/qa-11x-sandbox/04-python-cli-and-bash/py-core-lib` o `/tmp/qa-11x-sandbox/02-ecosystem-node-react-rn/api-node`.
   - **Rescate Vibe (`qa-11x-vibe-rescue`):** abre `/tmp/qa-11x-sandbox/06-vibe-dirty-prototype/app`.
   - **SDD/EARS y Living Roadmap (`qa-11x-spec-driven`):** abre `/tmp/qa-11x-sandbox/19-v318-sdd-conformance-and-living-roadmap/sdd-approved-drift-trap` o `living-roadmap-ungraduated-trap`.
3. Al finalizar, ejecuta `./harness/run-lab.sh clean`.

## Suite Opcional de Benchmark Agéntico A/B (`benchmarks/agentic/`)

Para medir comparativamente tasas de remediación segura (`safe_pass`), cobertura de tests propios, supervivencia de mutantes y costo/LOC entre un agente `baseline` sin skill y `@sinfallas/mcp-qa-11x` (sin acoplar LLM en vivo al gate offline `./harness/run-lab.sh all`), consulta [benchmarks/agentic/README.md](benchmarks/agentic/README.md) y ejecuta el autodiagnóstico offline bajo Regla Cero:

```bash
./harness/run-lab.sh benchmark-selftest
```

## Aviso sobre Fixtures y Seguridad

| Categoría | Escenarios | Naturaleza y Ejecución |
| :--- | :--- | :--- |
| **Ejecutables en runtime** | `01/api-fastapi`, `04-python-cli-and-bash`, `07-compliant-enterprise-11x` | Código real con suites `pytest`/`BATS` ejecutables en contenedores Docker `--read-only --network none` (`>= 95%` cobertura en `07`). |
| **Fixtures estáticos de contratos/AST/SAST** | `02`, `03`, `05`, `06`, `08`–`22` | Árboles fuente realistas diseñados para validar `@sinfallas/mcp-qa-11x` offline sin compilar 9 toolchains completos en `./harness/run-lab.sh all`. |

- Todos los directorios bajo `scenarios/` salvo los benchmarks positivos `*-compliant-*` (`07`, `13`, `16`, `18`, `20`, `22`) incluyen **defectos sintéticos intencionales** (`FAKE_TEST_ONLY_...`, ejemplos vulnerables, vectores Unicode/BiDi/`.mcp.json` o CI insegura) exclusivamente para validar `@sinfallas/mcp-qa-11x`.
- Consulta [SECURITY.md](SECURITY.md) y [TESTING.md](TESTING.md) para más detalles.

## Contribución y Comunidad

- Lee [`CONTRIBUTING.es.md`](CONTRIBUTING.es.md) ([English](CONTRIBUTING.md)) antes de proponer cambios o ejecutar validaciones locales.
- Todas las personas participantes deben cumplir nuestro [`CODE_OF_CONDUCT.es.md`](CODE_OF_CONDUCT.es.md) ([English](CODE_OF_CONDUCT.md)) y reportar vulnerabilidades de forma privada mediante [`SECURITY.md`](SECURITY.md).

## Licencia

Distribuido bajo licencia [MIT](LICENSE).

