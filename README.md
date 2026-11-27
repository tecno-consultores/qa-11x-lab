# `qa-11x-lab` — Laboratorio Local Multi-Stack y Polyrepo para `@sinfallas/mcp-qa-11x`

Banco de pruebas local (**Ground-Truth Testbed**) diseñado para validar empíricamente el build en desarrollo de `@sinfallas/mcp-qa-11x` (sus tools MCP, arnés `stdio`, garantías de Huella Cero `:ro` y skills `qa-11x-architect`, `qa-11x-reverse-specs` y `qa-11x-vibe-rescue`) sobre código fuente real ejecutable y defectos controlados.

## Requisitos Previos

1. **Docker** operativo para el usuario actual (Regla Cero: ejecución efímera no-root con `sinfallas/base-node-ionic:26`, 1 contenedor a la vez).
2. **Repositorio fuente local de `qa-testing-blueprints`** compilado en `mcp-server/dist/index.js`:
   ```bash
   export QA11X_UPSTREAM_DIR="/home/sinfallas/Dropbox/git/tecno-consultores/qa-testing-blueprints"
   ```
   Si aún no existe `dist/index.js`, compílalo en Docker efímero no-root:
   ```bash
   docker run --rm --restart=no --network none \
     -u "$(id -u):$(id -g)" -e HOME=/tmp \
     -v "${QA11X_UPSTREAM_DIR}/mcp-server:/work" -w /work \
     sinfallas/base-node-ionic:26 pnpm run build
   ```

## Guía Rápida de Ejecución

```bash
# 1. Generar sandboxes desechables en /tmp/qa-11x-sandbox/ con .git independiente por subproyecto
make sandbox

# 2. Ejecutar la suite E2E completa por stdio real contra el MCP local (offline, Docker no-root)
make verify-local

# 3. Verificar un único escenario específico
make verify-scenario SCENARIO=01-ecosystem-python-vue-ionic

# 4. (Opcional) Ejecutar con construcción real de grafos AST Graphify (:ro) y detección de ciclos
make verify-local-graphs

# 5. Limpiar el sandbox temporal
make clean
```

> Puedes personalizar `QA11X_UPSTREAM_DIR` y `SANDBOX_DIR` pasando variables a `make`:
> `make verify-local QA11X_UPSTREAM_DIR=/ruta/a/qa-testing-blueprints SANDBOX_DIR=/tmp/mi-sandbox`

## Escenarios y Ground Truth

| Escenario | Stacks Cubiertos | Defectos / Señales Sembradas (`expected-findings.json`) |
| --- | --- | --- |
| `01-ecosystem-python-vue-ionic` | `fastapi`, `vue3`, `mobile-appium` | `404` Web (`/api/v1/invoices/monthly-summary`), `405` Móvil (`PATCH /api/v1/orders/{param}`), huérfano `GET /api/v1/legacy/orders-csv` (`GET /health` exento), asimetría Web vs Móvil (`DELETE` ausente en Móvil), drift de puerto (`9090` vs `8000`) y ciclo AST (`pricing_a.py` <-> `pricing_b.py`). |
| `02-ecosystem-node-react-rn` | `node-backend` (Express + NestJS + OpenAPI), `react-frontend`, `mobile-rn` | `404` Web (`POST /api/v1/tickets/actions/bulk-close`), `405` Móvil (`DELETE /api/v1/tickets`), huérfano `GET /api/v1/internal/metrics-dump`, asimetría Web vs Móvil (`PUT /api/v1/tickets/{param}` solo en Web). |
| `03-ecosystem-php-web` | `php` (PHP 8.3+, PHPStan, PHPUnit), `vue3` | `404` Web (`GET /api/v1/warehouses`), huérfano `DELETE /api/v1/products/legacy-purge`. |
| `04-python-cli-and-bash` | `python` (mypy strict + pytest), `bash-scripts` (Bash + BATS) | Proyectos no-HTTP limpios para validar detección de stacks y banderas estrictas. |
| `05-ai-evals-rag` | `python`, `ai-evals` (`deepeval`, `promptfooconfig.yaml`) | Pipeline RAG determinista + trayectorias `nominal_trajectory.json` (PASS) y `looping_bad_trajectory.json` (FAIL) para `evaluate_agent_trajectory`. |
| `06-vibe-dirty-prototype` | `react-frontend`, `vibe-rescue` | Benchmark negativo (`RESCUE_REQUIRED`): `GodDashboard.tsx` (>520 líneas, `: any`, `dangerouslySetInnerHTML`, `<footer>` fijo), `VITE_SERVICE_ROLE_SECRET` sintético (`FAKE_TEST_ONLY_...`), política RLS `USING (true)`, sin `.npmrc` y `0` tests. |

## Pruebas Interactivas en Antigravity (sin tocar `scenarios/`)

Los escenarios fuente bajo `scenarios/` son inmutables. Para probar flujos interactivos:

1. Genera copias limpias:
   ```bash
   make sandbox
   ```
2. Abre en Antigravity cualquiera de las carpetas generadas:
   - **Skill `qa-11x-reverse-specs`:** abre `/tmp/qa-11x-sandbox/01-ecosystem-python-vue-ionic` y solicita generar `analisis/00-resumen-ecosistema.md`, `analisis/01-specs-*.md`, `analisis/02-integracion-y-contratos.md` y `analisis/03-inconsistencias-y-mejoras.md`. Comprueba Huella Cero con `git -C api-fastapi status --porcelain` (debe estar vacío).
   - **Bootstrap / Merge (`quickstart` / `bootstrap_or_merge_11x`):** abre `/tmp/qa-11x-sandbox/04-python-cli-and-bash/py-core-lib` o `/tmp/qa-11x-sandbox/02-ecosystem-node-react-rn/api-node` para validar la inyección quirúrgica sobre un clon desechable.
   - **Rescate Vibe (`qa-11x-vibe-rescue`):** abre `/tmp/qa-11x-sandbox/06-vibe-dirty-prototype/app` para probar remediación controlada.
3. Al finalizar, ejecuta `make clean`.
