# `qa-11x-lab` — Laboratorio Local Multi-Stack y Polyrepo para `@sinfallas/mcp-qa-11x`

Banco de pruebas local (**Ground-Truth Testbed**) diseñado para validar empíricamente el build en desarrollo de `@sinfallas/mcp-qa-11x` (`20/20` tools MCP, `13/13` MCP resources, `--toolset=core|auto|full`, CLI E2E, garantías de Huella Cero `:ro` y skills `qa-11x-architect`, `qa-11x-reverse-specs` y `qa-11x-vibe-rescue`) sobre código fuente real ejecutable y benchmarks controlados (positivos y negativos).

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
# 1. Suite completa del laboratorio (24/24 MCP+Resources+PromptGuard+Mutations, 7/7 CLI E2E, grader reverse-specs)
./harness/run-lab.sh all        # o: make verify-all

# 2. Suites individuales
./harness/run-lab.sh sandbox    # Generar sandboxes desechables en /tmp/qa-11x-sandbox/
./harness/run-lab.sh local      # 9/9 escenarios en solo-lectura con Huella Cero
./harness/run-lab.sh scenario 07-compliant-enterprise-11x
./harness/run-lab.sh resources  # 13/13 resources (?lang=es|en), --toolset=core|auto|full y promptGuard
./harness/run-lab.sh mutations  # Escenarios solo-lectura + 11 checks mutantes (20/20 tools MCP)
./harness/run-lab.sh cli        # Suite CLI E2E (7/7 -> 12/12 subcomandos incl. install-skill)
./harness/run-lab.sh images     # Verificación offline de contratos de imágenes Docker base (sinfallas/*)
./harness/run-lab.sh graphs     # Construcción real de grafos AST Graphify (:ro) y ciclos
./harness/run-lab.sh reverse-specs-selftest

# 3. Limpiar el sandbox temporal
./harness/run-lab.sh clean      # o: make clean
```

> Puedes personalizar `QA11X_UPSTREAM_DIR` y `SANDBOX_DIR` mediante variables de entorno:
> `QA11X_UPSTREAM_DIR=/ruta/a/qa-testing-blueprints SANDBOX_DIR=/tmp/mi-sandbox ./harness/run-lab.sh all`

## Escenarios y Ground Truth (`01`..`09`)

| Escenario | Stacks / Alcance | Defectos / Señales Sembradas (`expected-findings.json`) |
| --- | --- | --- |
| `01-ecosystem-python-vue-ionic` | `fastapi`, `vue3`, `mobile-appium` | `404` Web (`/api/v1/invoices/monthly-summary`), `405` Móvil (`PATCH /api/v1/orders/{param}`), huérfano `GET /api/v1/legacy/orders-csv` (`GET /health` exento), asimetría Web vs Móvil (`DELETE` ausente en Móvil), drift de puerto (`9090` vs `8000`), ciclo AST (`pricing_a.py` <-> `pricing_b.py`), `PAYLOAD_SCHEMA_DRIFT` (`OrderDto` vs `OrderResponse`), `UNHANDLED_PAGINATION_OR_ERROR_CONTRACT`, enum `OrderStatus`, FKs/relaciones `Order`<->`Customer`, WebSocket `/ws/orders` y `.skeletons/` v2.0. |
| `02-ecosystem-node-react-rn` | `node-backend` (Express + NestJS + OpenAPI), `react-frontend`, `mobile-rn` | `404` Web (`POST /api/v1/tickets/actions/bulk-close`), `405` Móvil (`DELETE /api/v1/tickets`), huérfano `GET /api/v1/internal/metrics-dump` (+ `export`), asimetría Web vs Móvil (`PUT /api/v1/tickets/{param}` solo en Web), `SPEC_VS_CODE_DRIFT` OpenAPI vs código, `MISSING_ERROR_HANDLING`, enums TS, `@UseGuards`/`@Cron`, SDK `@sentry/node`, SSE `/api/v1/tickets/stream` y `.skeletons/` v2.0. |
| `03-ecosystem-php-web` | `php` (PHP 8.3+, PHPStan, PHPUnit), `vue3` | `404` Web (`GET /api/v1/warehouses`), huérfano `DELETE /api/v1/products/legacy-purge`, `MISSING_ERROR_HANDLING` (`POST /api/v1/products`), flujos E2E AST y `.skeletons/` v2.0. |
| `04-python-cli-and-bash` | `python` (mypy strict + pytest), `bash-scripts` (Bash + BATS) | Proyectos no-HTTP limpios + sandbox para flujos CLI y mutantes (`bootstrap_or_merge_11x`, `init_or_append_agents_md`, `reconcile_agents_governance`, `certify_11x_gate`, `sync_enterprise_tms`, `run_ephemeral_qa` fast-path). |
| `05-ai-evals-rag` | `python`, `ai-evals` (`deepeval`, `promptfooconfig.yaml`) | Pipeline RAG determinista + trayectorias `nominal_trajectory.json` (PASS) y `looping_bad_trajectory.json` (FAIL) para `evaluate_agent_trajectory` y `run_llm_red_team`. |
| `06-vibe-dirty-prototype` | `react-frontend`, `vibe-rescue` | Benchmark negativo (`RESCUE_REQUIRED`): `GodDashboard.tsx` (>520 líneas, `: any`, `dangerouslySetInnerHTML`, `<footer>` fijo), `VITE_SERVICE_ROLE_SECRET` sintético (`FAKE_TEST_ONLY_...`), política RLS `USING (true)`, sin `.npmrc` y `0` tests. |
| `07-compliant-enterprise-11x` | `python` (`enterprise`, RLS + WORM + FINOS CALM) | **Benchmark positivo (Gold Standard anti falsos positivos):** `audit_security_stig_owasp` limpio (`0` CRITICAL/HIGH), `validate_calm_architecture` válido, pirámide L1–L3 `COVERED` (`0` huérfanos) y `certify_11x_gate` en `PASSED`. |
| `08-security-stig-rls-and-tms` | `python` (`SEC-01/02/03/12/13/14`, `QA-COV-01`, `QA-KARATE-IDEMP`) + TMS/JUnit/XXE | Benchmark negativo de seguridad, trazabilidad BDD (`GAPS_DETECTED` + bloqueo anti-XXE en `sync_enterprise_tms`), bloqueo de `certify_11x_gate` y decisiones `GO`/`NO_GO` en `evaluate_release_gate`. |
| `09-ci-docker-boundaries-sarif` | `python` (CI workflows, Docker Compose, SQL RLS, AST boundaries, SARIF) | `SEC-03/04/07/10`, `SEC-CI-ACTION-REF`, `QA-CI-ESCAPE-01`, `QA-DOCKER-LOOP-01`, `QA-DOCKER-TTY-01`, `QA-PG17-RLS`, supresión `qa-11x-ignore`, ingesta `.sarif` externa y bloqueo `.agents/boundaries.json` en `certify_11x_gate`. |

## Pruebas Interactivas en Antigravity y Grader de `reverse-specs`

Los escenarios fuente bajo `scenarios/` son inmutables. Para probar flujos interactivos:

1. Genera copias limpias:
   ```bash
   ./harness/run-lab.sh sandbox
   ```
2. Abre en Antigravity cualquiera de las carpetas generadas:
   - **Skill `qa-11x-reverse-specs`:** abre `/tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic` y solicita generar los 6 entregables v2.0 (`analisis/00-resumen-ecosistema.md` .. `05-inconsistencias-y-mejoras.md`). Califica automáticamente los entregables generados con Huella Cero:
     ```bash
     node harness/verify-reverse-specs-output.mjs \
       --scenario 01-ecosystem-python-vue-ionic \
       --analysis-dir /tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic/analisis \
       --sandbox-dir /tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic
     ```
   - **Bootstrap / Merge (`quickstart` / `bootstrap_or_merge_11x`):** abre `/tmp/qa-11x-sandbox/04-python-cli-and-bash/py-core-lib` o `/tmp/qa-11x-sandbox/02-ecosystem-node-react-rn/api-node`.
   - **Rescate Vibe (`qa-11x-vibe-rescue`):** abre `/tmp/qa-11x-sandbox/06-vibe-dirty-prototype/app`.
3. Al finalizar, ejecuta `./harness/run-lab.sh clean`.

## Suite Opcional de Benchmark Agéntico A/B (`benchmarks/agentic/`)

Para medir comparativamente tasas de remediación segura (`safe_pass`), cobertura de tests propios, supervivencia de mutantes y costo/LOC entre un agente `baseline` sin skill y `@sinfallas/mcp-qa-11x` (sin acoplar LLM en vivo al gate offline `./harness/run-lab.sh all`), consulta [benchmarks/agentic/README.md](benchmarks/agentic/README.md) y ejecuta el autodiagnóstico offline bajo Regla Cero:

```bash
./harness/run-lab.sh benchmark-selftest
```

## Aviso sobre Fixtures y Seguridad

- Los directorios bajo `scenarios/` (excepto el benchmark positivo `07-compliant-enterprise-11x`) incluyen **defectos sintéticos intencionales** (`FAKE_TEST_ONLY_...`, ejemplos vulnerables o de CI insegura) exclusivamente para validar `@sinfallas/mcp-qa-11x`.
- Consulta [SECURITY.md](SECURITY.md) y [TESTING.md](TESTING.md) para más detalles.

## Licencia

Distribuido bajo licencia [MIT](LICENSE).

