<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🗺️ Hoja de Ruta Viva Maestra (`ROADMAP.es.md`) — `qa-11x-lab`

> 🌐 **Idioma:** [🇬🇧 English (Canonical)](ROADMAP.md) · **Español (Espejo 1:1)**

**Proyecto:** `qa-11x-lab` (`tecno-consultores/qa-11x-lab`)  
**Plano de Control del Ecosistema:** [`tecno-consultores/qa-11x-ecosystem`](https://github.com/tecno-consultores/qa-11x-ecosystem)  
**Arquitectura:** Banco de Pruebas Local Multi-Stack y Polyrepo (`22` escenarios base + `benchmarks/agentic/` + E2E Cross-Repo del Ecosistema) ejecutado estrictamente en Docker efímero no-root fijado por digest (`QA_MAX_CONCURRENT_CONTAINERS=1`, cero `/var/run/docker.sock`, `$0` offline por defecto, soberanía `100%` local bajo `QA-GIT-GATE-01`)

> **POLÍTICA DE HOJA DE RUTA VIVA (Patrón A — Estándar QA-11X):**
> 1. Este archivo registra **únicamente hitos activos (`🚧 En Progreso`) y planificados (`⏳ Pendiente`)** para que mantenedores y agentes IA vean siempre las prioridades vigentes sin ruido histórico de tokens.
> 2. Al alcanzar el `100%` en un hito, resume los entregables orientados al usuario bajo `## [Unreleased]` en [`CHANGELOG.md`](CHANGELOG.md) y gradúalo fuera de `ROADMAP.{md,es.md}`.
> 3. **Historial Entregado (`v0.1.0` + Escenarios `01`–`22` + Paridad Milestone 42):** Preservado permanentemente en [`CHANGELOG.md`](CHANGELOG.md), [`TESTING.md`](TESTING.md) y `git log`.

---

## 📊 Hitos Activos y Planificados

| Hito | Alcance y Versión Objetivo | Prioridad · Ola · Dependencias | Estado | Progreso |
| :--- | :--- | :--- | :---: | :---: |
| **Hito 1** | `v0.2.0` — Endurecimiento Rule Zero (Cero `docker.sock` y Pines `@sha256:`), Contrato `results.json` v1.2.0 y Alineación de Gobernanza | Alta · Ola 1 · Ninguna (desbloquea `qa-11x-bench` v0.2.0 y E2E Ola 3) | ⏳ Pendiente | `0%` |
| **Hito 2** | `v0.3.0` — Escenario Dedicado `23-ecosystem-e2e-golden` y Harness Cross-Repo `E2E-01` / `E2E-02` (`< 90s` Offline) | Alta · Ola 3 · Ola 1 (`qa-testing-blueprints`, `qa-11x-fleet-sync`, Hito 1) + Ola 2 (5 satélites v0.2.0) + Ola 3 (`qa-11x-website`) | ⏳ Pendiente | `0%` |
| **Hito 3** | `v1.0.0` — Congelación de Certificación del Ecosistema de 9 Repos y Paridad de Contratos | Media · Ola 3 · Hito 2 + congelación `v1.0.0` de los 6 satélites y `qa-testing-blueprints` | ⏳ Pendiente | `0%` |

---

## ⏳ Hito 1: `v0.2.0` — Endurecimiento Rule Zero (Cero `docker.sock` y Pines `@sha256:`), Contrato `results.json` v1.2.0 y Alineación de Gobernanza

- [ ] Eliminar `run_docker_node_with_sock` y todo montaje de `/var/run/docker.sock` en contenedores dentro de `harness/run-lab.sh`, reestructurando `graphs` e `images` como invocaciones Docker efímeras secuenciales orquestadas desde Bash en host (`--rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true`, `QA_MAX_CONCURRENT_CONTAINERS=1`).
- [ ] Fijar por digest inmutable `@sha256:` las imágenes por defecto en `Makefile` y `harness/run-lab.sh` (`sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9` y `sinfallas/base-python-uv:3.15@sha256:af07117bff4fe45e86f38e474ad16b45c8fd7e20b07952d1ec6d9d8a85b78653`) alineadas con `fleet.lock.json` `1.0` de `qa-11x-fleet-sync`.
- [ ] Actualizar `benchmarks/agentic/run.mjs` y `benchmarks/agentic/isolation.mjs` para emitir `results.json` con `schema_version: "1.2.0"`, `arm_fingerprints` SHA-256 completos de 64 hex (retirando `'baseline-none'` y el truncado a 16 hex), campos raíz `selftest_passed`, `started_at`, `model`, `qa11x_version`, `synthetic_demo` y `runs_per_task` (conservando `runs_per_cell` como alias retrocompatible), más el enum congelado `runner` `claude | codex | custom` (regresión R4 con `qa-11x-bench`).
- [ ] Redactar especificación EARS `APPROVED` (`docs/specs/features/v020-rule-zero-and-results-v12.spec.md`), subir `.qa-11x.json` a `tier: "enterprise"` (`"governanceDocs": { "ROADMAP.md": "enabled" }`, `"roadmapPolicy": "living"`), crear los espejos de gobernanza en español faltantes (`README.es.md`, `CHANGELOG.es.md`, `TESTING.es.md`, `SECURITY.es.md`), sincronizar el bloque unificado de `10` repositorios (`tecno-consultores/*`) y verificar `0` regresiones en `./harness/run-lab.sh benchmark-selftest` (`12/12` tareas quirúrgicas) y `./harness/run-lab.sh all`.

**Criterios de Salida:** Cero ocurrencias de `/var/run/docker.sock` en `harness/run-lab.sh`; `100%` de imágenes por defecto fijadas por `@sha256:`; `./harness/run-lab.sh all` y `./harness/run-lab.sh benchmark-selftest` terminan con código `0` offline (`$0` de gasto API); el archivo `results.json` `1.2.0` generado pasa la validación de `qa-11x-bench` sin adaptadores.

## ⏳ Hito 2: `v0.3.0` — Escenario Dedicado `23-ecosystem-e2e-golden` y Harness Cross-Repo `E2E-01` / `E2E-02` (`< 90s` Offline)

- [ ] Redactar especificación EARS `APPROVED` (`docs/specs/features/v030-ecosystem-e2e-chain.spec.md`, vinculada con `qa-11x-ecosystem/CONTRACTS.es.md`) antes de implementar.
- [ ] Crear el escenario inmutable de solo lectura `scenarios/23-ecosystem-e2e-golden/` (preservando intacto `scenarios/07-compliant-enterprise-11x/`) con `.qa-11x.json` v3 (omitiendo deliberadamente `manifest.json` para ejercitar `manifest_sha256: null`), `architecture/service.calm.json`, `docs/specs/features/golden.spec.md` (`APPROVED` EARS + matriz de conformidad), `sbom.cyclonedx.json`, `.openvex.json`, transcripción sintética de sesión (que genera `.agents/.cache/forensics/case.json`) y `graphify-out/graph.json`.
- [ ] Implementar `./harness/run-lab.sh ecosystem` orquestado desde host y el target `make verify-ecosystem` en `Makefile` ejecutando **E2E-01 (`golden-chain-offline`)** a través de los 8 eslabones secuenciales (`qa-11x` -> `qa-11x-fleet-sync` -> `qa-11x-ci-adapters` -> `qa-11x-compliance-bundle` -> `qa-11x-hub` dry-run/dominio -> `qa-11x-ui` MCP stdio vivo `:ro` -> `qa-11x-bench` -> `qa-11x-website` `sync-leaderboard.mjs --from-bench` + build SSG offline) sobre `/tmp/qa-11x-sandbox/ecosystem/<run>/bus/` en `< 90s` (`--network none`, `QA_MAX_CONCURRENT_CONTAINERS=1`, cero `docker.sock`).
- [ ] Implementar **E2E-02 (`adversarial-chain-fail-closed`)** inyectando las 6 regresiones v0.1.0 (R1–R6) y mutantes adversarios en el bus de artefactos (atestación alterada, SARIF con `snippet`/secreto `SEC-06` y supresión `status: "rejected"`, `fleet.lock.json` sin certificar/con deriva, `bundle-manifest.json` con bit-flip, fingerprint truncado de 16 hex y `declared_metrics` falsificados en `results.json`) exigiendo rechazo cerrado (`rc != 0`) y Huella Cero en los 9 repositorios origen montados `:ro`.
- [ ] Incorporar la bandera estrictamente opt-in `--with-live-hub` que levanta Compose efímero de `qa-11x-hub` sobre una red `internal: true` (`QA_OFFLINE=1`, PostgreSQL 17 `NOBYPASSRLS` + KeyDB + API) para validar paridad HTTP viva `POST /api/v1/ingest/*` y `/api/v1/dashboard/summary` manteniendo `make verify-ecosystem` por defecto en un solo contenedor y `< 90s`.

**Criterios de Salida:** `make verify-ecosystem` ejecuta `E2E-01` + `E2E-02` en `< 90s` offline con `0` `docker.sock`, `$0` de gasto API, `6/6` aserciones de regresión R1–R6 en verde y `git status --porcelain` / hash SHA-256 de árbol intacto en los 9 repositorios `:ro`; `--with-live-hub` termina en `0` sobre `internal: true`.

## ⏳ Hito 3: `v1.0.0` — Congelación de Certificación del Ecosistema de 9 Repos y Paridad de Contratos

- [ ] Ampliar `harness/verify-cli.mjs` y `harness/verify-resources-and-toolsets.mjs` para validar los contratos M43/M44 de `qa-testing-blueprints` (`.agents/schemas/*.schema.json`, `diagnose-session` `schema_version: "1.0.0"`, `partialFingerprints` deterministas en SARIF 2.1.0 y `qa-11x doctor --fleet-lock` opt-in) verificando exactamente `20/20` tools MCP canónicas (`mcp_tools_catalog_sha256`).
- [ ] Certificar extremo a extremo el ecosistema completo de 9 repositorios QA-11X (`qa-testing-blueprints`, los 6 satélites en `v1.0.0`, `qa-11x-website` y `qa-11x-lab`) mediante `./harness/run-lab.sh all`, `./harness/run-lab.sh benchmark-selftest`, `./harness/run-lab.sh ecosystem` y `./harness/run-lab.sh clean` bajo estricta soberanía local (`QA-GIT-GATE-01`).

**Criterios de Salida:** `100%` en verde en `verify-all`, `benchmark-selftest`, `verify-ecosystem` y `--with-live-hub` con limpieza íntegra de `/tmp/qa-11x-sandbox/` y cero dependencias de ejecución en el host.

---

## 🧪 Diseño del Laboratorio

### Estándar de Laboratorios Embebidos en Satélites (6/6 — Cero Repos `-lab` Separados)

- **Cero proliferación:** Cada uno de los 6 repositorios satélite (`qa-11x-fleet-sync`, `qa-11x-ci-adapters`, `qa-11x-compliance-bundle`, `qa-11x-hub`, `qa-11x-ui`, `qa-11x-bench`) aloja su laboratorio embebido en `tests/lab/` (`fixtures/{virgin,nominal,degraded}/`, `mutants/`, `verify_lab.{py,mjs}`) en lugar de crear 6 repositorios `*-lab` separados.
- **Contrato offline rápido (`< 60s`):** Cada satélite expone `make qa-lab` ejecutado estrictamente offline (`--rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true`, `QA_MAX_CONCURRENT_CONTAINERS=1`) sobre fixtures de solo lectura copiados a `/tmp`, verificando comportamiento trimodal (Virgen / Nominal / Degradado), mutantes negativos del dominio y Huella Cero.
- **Perfiles pesados separados:** Las verificaciones de accesibilidad en navegador viven en `make qa-lab-e2e` (`qa-11x-ui`, `qa-11x-bench` sustituyendo `ipc: host` por `shm_size: "1gb"`), y el aislamiento multi-servicio con base de datos vive en `make qa-lab-live` (Compose de `qa-11x-hub` con `internal: true` y `QA_OFFLINE=1` para PostgreSQL 17 `NOBYPASSRLS` RLS y WORM).

### Harness E2E Cross-Repo (`scenarios/23-ecosystem-e2e-golden` y `run-lab.sh ecosystem`)

- **Rule Zero orquestado desde host:** `./harness/run-lab.sh ecosystem` ejecuta pasos secuenciales de un solo contenedor desde Bash en host (jamás montando `/var/run/docker.sock` dentro de ningún contenedor), montando los 9 repositorios hermanos en `:ro` e intercambiando artefactos únicamente a través de `/tmp/qa-11x-sandbox/ecosystem/<run>/bus/`.
- **E2E-01 (`golden-chain-offline`, 8 pasos, `< 90s`):** (1) CLI `qa-11x` + `generate_pr_verdict.py` + `diagnose-session` sobre copia sandbox de `23-ecosystem-e2e-golden` -> (2) `qa-11x-fleet-sync` `export-lock` -> (3) `qa-11x-ci-adapters` `sarif_to_ci.py` + `validate_adapters.py` -> (4) `qa-11x-compliance-bundle` doble `build --repo :ro` determinista + `verify` (`0` líneas de código fuente) -> (5) `qa-11x-hub` `hub_ingest_client.py --dry-run` + validadores de dominio (más `--with-live-hub` opt-in) -> (6) `qa-11x-ui` MCP stdio vivo `open_qa11x_studio` + loaders `app_*` en `:ro` -> (7) `qa-11x-bench` `validate` + `ingest` + `build-site` (`$0`) -> (8) `qa-11x-website` `sync-leaderboard.mjs --from-bench` + build SSG offline verificando `index_sha256`, `0 v-html` y `0 <form>`.
- **E2E-02 (`adversarial-chain-fail-closed`):** Inyecta atestaciones alteradas, payloads SARIF con `snippet`/secretos `SEC-06`, supresiones `status: "rejected"`, `fleet.lock.json` sin certificar o con deriva, `bundle-manifest.json` corrupto y métricas `results.json` falsificadas, exigiendo `rc != 0` en cada eslabón y `0` mutaciones en los 9 repositorios `:ro`.
- **Suite Agéntica A/B Opt-In:** Las corridas LLM en vivo de [`benchmarks/agentic/README.md`](benchmarks/agentic/README.md) permanecen estrictamente opt-in; las compuertas por defecto del laboratorio ejecutan `benchmark-selftest` (`12/12` tareas) offline con `$0` de gasto API.

---

## 🔗 Contratos de Integración y No-Regresión

| Contrato / Artefacto | Dueño | Consumidores | `schema_version` | Compatibilidad y Aserción E2E |
| :--- | :--- | :--- | :---: | :--- |
| `runs/*/results.json` | `qa-11x-lab` | `qa-11x-bench` | `"1.2.0"` | `arm_fingerprints` 64-hex, raíz `selftest_passed`, `started_at`, `runs_per_task` (alias `runs_per_cell`), `runner` `claude\|codex\|custom`. |
| `pr_verdict_attestation.json` | `qa-testing-blueprints` | `hub`, `compliance-bundle`, `ui`, `ci-adapters` | `1` (int) | JSON canónico v1 congelado + HMAC; `manifest_sha256: str\|null` verificado en repos consumidores sin `manifest.json`. |
| `*.sarif` (`.agents/{artifacts,.cache/sarif}`) | `qa-testing-blueprints` | `ci-adapters`, `compliance-bundle`, `hub`, `ui` | `"2.1.0"` | Precedencia unificada de 4 niveles, `partialFingerprints` deterministas, ignorar `status: "rejected"`, `--strip-snippets` + compuerta `SEC-06`. |
| `diagnose-session` (`case.json` / `--json`) | `qa-testing-blueprints` | `qa-11x-ui` | `"1.0.0"` | Envoltorio aditivo `{schema_version, redact, report}` leído desde `.agents/.cache/forensics/case.json` y `.agents/artifacts/`. |
| `dist/fleet.lock.json` | `qa-11x-fleet-sync` | `hub`, `compliance-bundle`, `ci-adapters`, `core` (`doctor`) | `"1.0"` | El esquema de `fleet-sync` es la fuente única de verdad; conserva `certified: true` tras `rotate --apply`. |
| `ci_gate_result.json` | `qa-11x-ci-adapters` | `compliance-bundle`, `hub`, `ui` | `"1.0.0"` | JSON escapado válidamente por stdlib Python (cero `printf` crudo). |
| `bundle-manifest.json` / `oscal-assessment-results.json` / `provenance.intoto.jsonl` | `qa-11x-compliance-bundle` | `hub` (solo manifest), auditores | `1` / `1.1.3` / in-toto v1 | Determinista bit a bit (`mtime=0`), OSCAL `1.1.3` con `back-matter`, cero código fuente. |
| `results/index.json` -> `dist/leaderboard.json` | `qa-11x-bench` | `qa-11x-website` | `"1.0.0"` | Consumo offline en tiempo de compilación verificado por `index_sha256`, `pass^k` insesgado y cero fetch en runtime. |

**Matriz Obligatoria de No-Regresión v0.1.0 (`R1`–`R6`, verificada en `E2E-01` y `E2E-02`):**

- **R1 (`manifest_sha256: null`):** Los repos consumidores sin `manifest.json` producen `pr_verdict_attestation.json` aceptado por `qa-11x-hub` (`0` errores HTTP 422).
- **R2 (`fleet.lock.json` post-`rotate`):** `qa-11x-fleet-sync` preserva `certified: true` tras `rotate --apply` y `qa-11x-hub` ingesta directamente el archivo real.
- **R3 (`diagnose-session` `{report}`):** `qa-11x-ui` por MCP stdio vivo lee `.agents/.cache/forensics/case.json` (`schema_version: "1.0.0"`) en solo lectura y valida `attestation_sha256` y `_meta.ui.csp`.
- **R4 (`results.json` `1.2.0` 64-hex):** `qa-11x-bench` ingesta directamente la salida real de `qa-11x-lab`; `E2E-02` rechaza fingerprints truncados a 16 hex y `declared_metrics` falsificados.
- **R5 (`sbom.cyclonedx.json` + `calm.json`):** `qa-11x-compliance-bundle` descubre tanto `sbom.cyclonedx.json` como `*.cdx.json`, emite OSCAL `1.1.3` válido con `back-matter` y embebe `0` líneas de código fuente.
- **R6 (Perfil SARIF 2.1.0 unificado + `SEC-06`):** Los 4 consumidores clasifican `CRITICAL|HIGH|MEDIUM|LOW` de forma idéntica, jamás ocultan supresiones `status: "rejected"` y bloquean fuga de `snippet`/secretos (`SEC-06`).

---

## 🚫 Fuera de Alcance / Decisiones de No-Hacer

- **Cero repositorios `*-lab` separados:** Los laboratorios satélite permanecen embebidos en `tests/lab/` dentro de cada repositorio; `qa-11x-lab` mantiene los escenarios base (`01`–`22`), los benchmarks agénticos opt-in y el E2E cross-repo (`23-*`).
- **Cero `/var/run/docker.sock` dentro de contenedores:** Estrictamente prohibido por Rule Zero (VETO #2); toda orquestación multi-contenedor se ejecuta secuencialmente desde Bash en host.
- **Cero llamadas LLM pagas obligatorias:** Todas las suites por defecto (`all`, `benchmark-selftest`, `ecosystem`) corren `100%` offline con `$0` de gasto API.
- **Cero mutación de `scenarios/01`–`22`:** Los escenarios base de Ground Truth son inmutables; el E2E del ecosistema usa el escenario dedicado `scenarios/23-ecosystem-e2e-golden/`.
- **Cero tools MCP canónicas nuevas ni imágenes Docker dedicadas para CI/lab:** El núcleo se mantiene bloqueado en `20` tools canónicas (`mcp_tools_catalog_sha256`), y todos los pasos reutilizan las imágenes `sinfallas/*` y Playwright ya fijadas por `@sha256:`.
- **Cero auto-`git push` ni automatización de despliegues remotos:** La soberanía local (`QA-GIT-GATE-01`) rige sin excepciones en `qa-11x-lab` y en todos los eslabones del E2E.
- **Extensiones estadísticas y drivers pospuestos post-v1.0:** El driver CLI nativo `gemini` en `benchmarks/agentic/run.mjs` (usar `--runner custom` + `model` mientras tanto), bootstrap `B=10000` PCG32, ajustes Holm-Bonferroni/McNemar y exportadores Inspect/JSONL quedan fuera de alcance para `v0.2.0`–`v1.0.0`.
