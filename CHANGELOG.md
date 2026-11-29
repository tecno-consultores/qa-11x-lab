# Changelog

Todos los cambios notables de **qa-11x-lab** se documentan en este archivo (formato Keep a Changelog / SemVer).

## [Unreleased]

### Añadido
- Adopción inicial de gobernanza QA-11X (tier `standard`, `.qa-11x.json` v3), licencia `MIT`, `TESTING.md` y `SECURITY.md`.
- Rutas por defecto portables (`../qa-testing-blueprints`) en `Makefile`, `harness/run-lab.sh`, verifiers y documentación para publicación pública.
- Escenario `09-ci-docker-boundaries-sarif` (`SEC-03/04/07/10`, `SEC-CI-ACTION-REF`, `QA-CI-ESCAPE-01`, `QA-DOCKER-LOOP-01`, `QA-DOCKER-TTY-01`, `QA-PG17-RLS`, supresiones `qa-11x-ignore`, ingesta SARIF externa y bloqueo `.agents/boundaries.json`).
- Suite CLI E2E `harness/verify-cli.mjs` (`12/12` subcomandos), check `sec:prompt-guard`, verificador offline de imágenes Docker base `harness/verify-docker-images.mjs` y grader determinista `harness/verify-reverse-specs-output.mjs`.
- Benchmarks `07-compliant-enterprise-11x` (Gold Standard positivo anti falsos positivos) y `08-security-stig-rls-and-tms`.
- Suite opcional (opt-in) de benchmark agéntico A/B en `benchmarks/agentic/` (`isolation.mjs`, `tasks.mjs`, `evaluator.mjs`, `compare.mjs`, `run.mjs`) derivada de escenarios `06`, `08` y `09`, con `--selftest` obligatorio offline (`./harness/run-lab.sh benchmark-selftest`), mini-mutación sobre tests generados y comparador estadístico con prueba de signos.

### Cambiado
- Cobertura empírica del harness ampliada de `7/20` a `20/20` tools MCP, `13/13` resources (`?lang=es|en`) y `--toolset=core|auto|full`.
- Enriquecimiento v2.0 de los ecosistemas `01`, `02` y `03` (`PAYLOAD_SCHEMA_DRIFT`, `SPEC_VS_CODE_DRIFT`, `UNHANDLED_PAGINATION_OR_ERROR_CONTRACT`, relaciones ORM, enums, realtime y `.skeletons/`).

## [0.1.0] - 2026-11-27

### Añadido
- Línea base inicial de `qa-11x-lab` con escenarios `01`..`06`, generador de sandboxes desechables y verificador `stdio` en Docker efímero no-root.
