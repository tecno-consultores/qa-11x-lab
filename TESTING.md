# 🛡️ Estrategia y Cuadro de Pruebas (TESTING.md) — `qa-11x-lab` (`v0.1.0`)

- **Tier QA-11X:** `standard` (`.qa-11x.json` v3)
- **Propósito:** Banco de pruebas multi-stack y polyrepo (**Ground-Truth Testbed**) para `@sinfallas/mcp-qa-11x` (`v3.16.0`: `15/15` stacks + paridad Zero-New-Image Flask/5 frameworks IA/NestJS/Koa/Hono/Nuxt Nitro, `20/20` tools MCP, `13/13` resources, `--toolset=core|auto|full`, `13/13` subcomandos CLI, `39` reglas estáticas, `QA-GITIGNORE-TEST-01`, skills interactivos y `13/13` imágenes `sinfallas/*`).
- **Regla Cero:** Toda verificación corre en contenedores Docker efímeros sin root (`--rm --restart=no --network none -u $(id -u):$(id -g) -e HOME=/tmp`, serializados `QA_MAX_CONCURRENT_CONTAINERS=1`), operando únicamente sobre copias desechables en `/tmp/qa-11x-sandbox/`.

## Comandos de Verificación
- `./harness/run-lab.sh all` (o `make verify-all`): ejecuta secuencialmente `verify-local-mcp.mjs --all` (`33/33`), `verify-cli.mjs` (`10/10` checks -> `13/13` subcomandos) y `verify-reverse-specs-output.mjs --self-test`.
- `./harness/run-lab.sh local`: ejecuta escenarios `01`..`16` en modo solo-lectura con aserción estricta de Huella Cero.
- `./harness/run-lab.sh mutations`: ejecuta escenarios + `12` flujos mutantes/gobernanza (`20/20` tools MCP, `fetch_blueprint_bundle` en 7 stacks, `bootstrap_or_merge_11x` políglota, limpieza segura 3 niveles y compuerta criptográfica `RED -> GREEN`).
- `./harness/run-lab.sh resources`: valida `13/13` MCP resources (`?lang=es|en`), `15/15` stacks en manifest, READMEs bilingües políglotas, rechazo de URIs inválidas, `--toolset=core|auto|full` y `sec:prompt-guard`.
- `./harness/run-lab.sh images --strict-present`: verifica offline los contratos no-root de las `13/13` imágenes base `sinfallas/*`.
- `./harness/run-lab.sh benchmark-selftest` (o `make benchmark-selftest`): autodiagnóstico offline de la suite opt-in A/B en `benchmarks/agentic/` (aislamiento, `goodRef`/`badRef` en 6 tareas quirúrgicas y comparador estadístico; desacoplado de `all`).
- `./harness/run-lab.sh clean` (o `make clean`): purga `/tmp/qa-11x-sandbox/`.

## Inmutabilidad de Benchmarks
- Los directorios bajo `scenarios/01-*`..`16-*` contienen defectos o líneas base controladas (`07-*`, `13-*` y `16-*` son benchmarks positivos anti falsos positivos) y **no deben modificarse** salvo al actualizar intencionalmente una especificación junto con su `expected-findings.json`.
