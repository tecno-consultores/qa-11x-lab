# Changelog

Todos los cambios notables de **qa-11x-lab** se documentan en este archivo (formato Keep a Changelog / SemVer).

## [Unreleased]

### Añadido
- Escenario `10-ecosystem-dotnet-java-flutter` (`.NET` ASP.NET Core/EF Core + `Java` Spring Boot/JPA + `Flutter/Dart` Dio/GoRouter): valida contratos HTTP `404`/`405`, huérfanos, redacción de `appsettings.json`, generación condicional de contratos OpenAPI 3.1 YAML (`contracts/*.openapi.yaml`), `ecosystem-impact.json`/`impact-explorer.html` y correlación cross-repo `SHARED_TABLE` (`shipments`).
- Escenario `11-ecosystem-go-rust-modern-web` (`Go` `net/http`/chi + `Rust` Axum/Actix-web + `Angular` + `Next.js App Router` + `SvelteKit`): valida rutas full-stack `route.ts`/`+server.ts`, vistas UI multi-framework, modelos/enums Go/Rust, `404`/`405`, huérfanos y OpenAPI 3.1 condicional.
- Escenario `12-polyglot-security-parity-and-debt`: cubre reglas estáticas políglotas (`SEC-03`/`SEC-04`/`QA-DOCKER-LOCK-01` en `.NET`, `Java`, `Go`, `Flutter`, `Rust`), guardia anti-falso-positivo Rust `#[cfg(test)]`, deuda de supresión (`QA-IGNORE-EXPIRED`, `QA-IGNORE-NO-TRIGGER`), `SEC-06`/`QA-SSR-HYDRATION-01` y Vibe-Rescue de 4 campos en Angular/Next.js/SvelteKit (`NG_APP_*`, `PUBLIC_*`), paridad ORM Django/DRF y paridad de rutas Laravel/Symfony.
- Escenario `13-compliant-polyglot-stacks`: benchmark positivo (Gold Standard anti falsos positivos) para los 5 nuevos stacks políglotas (`dotnet`, `java`, `go`, `flutter`, `rust`), validando `0` hallazgos CRITICAL/HIGH, paridad ORM, pirámide L1–L3 y `certify_11x_gate` `PASSED`.
- Cobertura de las `13/13` imágenes certificadas `sinfallas/*` en `harness/verify-docker-images.mjs` (añadiendo `base-python-poetry:3.15`, `base-dotnet:11`, `base-java:25`, `base-go:1.27`, `base-flutter:3.50`, `base-rust:stable` y actualizando `karatelabs:2.1.4`).
- Cobertura CLI `13/13` en `harness/verify-cli.mjs` (subcomando `uninstall` proyecto+global, scorecards `--share`/`--badge`, `--lang en` y `audit`/`certify` políglota).
- Cobertura de `15/15` stacks y READMEs bilingües políglotas en `harness/verify-resources-and-toolsets.mjs`, más compuerta criptográfica opt-in `RED -> GREEN` (`mut:red-green-tdd-gate`), `fetch_blueprint_bundle` (7 stacks), `bootstrap_or_merge_11x` (Go+Rust) y limpieza segura en 3 niveles (`preserved_reports` + `include_reports`) en `harness/verify-mutations.mjs`.
- Adopción inicial de gobernanza QA-11X (tier `standard`, `.qa-11x.json` v3), licencia `MIT`, `TESTING.md` y `SECURITY.md`.
- Rutas por defecto portables (`../qa-testing-blueprints`) en `Makefile`, `harness/run-lab.sh`, verifiers y documentación para publicación pública.
- Escenario `09-ci-docker-boundaries-sarif` (`SEC-03/04/07/10`, `SEC-CI-ACTION-REF`, `QA-CI-ESCAPE-01`, `QA-DOCKER-LOOP-01`, `QA-DOCKER-TTY-01`, `QA-PG17-RLS`, supresiones `qa-11x-ignore`, ingesta SARIF externa y bloqueo `.agents/boundaries.json`).
- Suite CLI E2E `harness/verify-cli.mjs` (`12/12` subcomandos), check `sec:prompt-guard`, verificador offline de imágenes Docker base `harness/verify-docker-images.mjs` y grader determinista `harness/verify-reverse-specs-output.mjs`.
- Benchmarks `07-compliant-enterprise-11x` (Gold Standard positivo anti falsos positivos) y `08-security-stig-rls-and-tms`.
- Suite opcional (opt-in) de benchmark agéntico A/B en `benchmarks/agentic/` (`isolation.mjs`, `tasks.mjs`, `evaluator.mjs`, `compare.mjs`, `run.mjs`) derivada de escenarios `06`, `08` y `09`, con `--selftest` obligatorio offline (`./harness/run-lab.sh benchmark-selftest`), mini-mutación sobre tests generados y comparador estadístico con prueba de signos.

### Cambiado
- Endurecidas las expectativas empíricas tras los fixes de `@sinfallas/mcp-qa-11x`: `scenarios/13-compliant-polyglot-stacks/expected-findings.json` exige ahora `max_orphan_source_files: 0` y `required_covered_layers: [1, 2, 3]` también en `java-service` y `go-service`, y `scenarios/12-polyglot-security-parity-and-debt/modern-web-ssr-vibe/src/app/banner.component.ts` usa el receptor idiomático de Angular `this.sanitizer.bypassSecurityTrustHtml(rawHtml)` para cubrir la regresión `SEC-06`.
- Cobertura empírica del harness ampliada de `7/20` a `20/20` tools MCP, `13/13` resources (`?lang=es|en`) y `--toolset=core|auto|full`.
- Enriquecimiento v2.0 de los ecosistemas `01`, `02` y `03` (`PAYLOAD_SCHEMA_DRIFT`, `SPEC_VS_CODE_DRIFT`, `UNHANDLED_PAGINATION_OR_ERROR_CONTRACT`, relaciones ORM, enums, realtime y `.skeletons/`).

## [0.1.0] - 2026-11-27

### Añadido
- Línea base inicial de `qa-11x-lab` con escenarios `01`..`06`, generador de sandboxes desechables y verificador `stdio` en Docker efímero no-root.
