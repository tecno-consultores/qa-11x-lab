<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🔒 Política de Seguridad (`SECURITY.es.md`) — `qa-11x-lab`

> 🌐 **Idioma:** [🇬🇧 English (Canonical)](SECURITY.md) · **Español (Espejo 1:1)**

## Versiones Soportadas

| Versión | Soportada |
| :--- | :---: |
| `0.2.0` (`Unreleased`) | ✅ Sí |
| `0.1.0` | ✅ Sí |

## Alcance de los Benchmarks Negativos (`scenarios/`)

Este repositorio contiene **defectos intencionales y sintéticos** en todos los escenarios bajo `scenarios/` **excepto los benchmarks positivos Gold Standard (`*-compliant-*`)** — incluyendo llamadas rotas, patrones `eval`/`shell=True`/políglotas/IA agéntica inseguros, workflows CI sin pin SHA-40 o con inyección de plantillas, políticas/vistas RLS permisivas, vectores sintéticos Unicode BiDi/Variation-Selectors y `.mcp.json` no fijados, supresiones expiradas, trampas `.gitignore.fixture` y marcadores sintéticos `FAKE_TEST_ONLY_...` — con el único propósito de validar el comportamiento determinista de `@sinfallas/mcp-qa-11x`.

- Ningún archivo de `scenarios/` contiene credenciales reales ni código de producción de clientes.
- Los marcadores secretos usan exclusivamente el prefijo sintético `FAKE_TEST_ONLY_...` (`SEC-06`).

## Controles Activos en el Harness

- **Regla Cero y Cero `docker.sock`:** Cada verificador, compilación AST de Graphify, sonda de contrato de imagen y autodiagnóstico agéntico corre dentro de contenedores Docker efímeros no-root fijados por digest inmutable `@sha256:` (`--rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true`, `QA_MAX_CONCURRENT_CONTAINERS=1`), orquestados secuencialmente desde Bash en host con **cero montajes de `/var/run/docker.sock` en contenedores**.
- **Huella Cero y Contención de Rutas (`SEC-PATH-01`):** Los escenarios fuente (`01`..`22`) permanecen inmutables; las suites solo-lectura verifican `git status --porcelain` limpio en cada subproyecto y las rutas del sandbox se confinan mediante `harness/_sandbox-path-guard.sh`.
- **Integridad Ejecutable y Soberanía Local (`QA-GIT-MODE-01`, `QA-GIT-GATE-01`):** Todos los scripts con shebang preservan el modo `100755` / `+x`, y toda certificación concluye en `git commit` local sin `git push` automático.

## Reporte de Vulnerabilidades Reales

Si encuentras una vulnerabilidad real en el propio harness (`harness/`, `benchmarks/agentic/`, `Makefile`) o en `@sinfallas/mcp-qa-11x` (fuera de los defectos sintéticos intencionales bajo `scenarios/`), repórtala de forma privada a `soporte@tecnoconsultores.net` o mediante GitHub Security Advisories en `tecno-consultores/qa-11x-lab` antes de abrir una incidencia pública.
