# 🛡️ Estrategia y Cuadro de Pruebas (TESTING.md) — `qa-11x-lab` (`v0.1.0`)

- **Tier QA-11X:** `standard` (`.qa-11x.json` v3)
- **Propósito:** Banco de pruebas multi-stack y polyrepo (**Ground-Truth Testbed**) para `@sinfallas/mcp-qa-11x` (`20/20` tools MCP, `13/13` resources, `--toolset=core|auto|full`, `12/12` CLI, skills interactivos e imágenes `sinfallas/*`).
- **Regla Cero:** Toda verificación corre en contenedores Docker efímeros sin root (`--rm --restart=no --network none -u $(id -u):$(id -g) -e HOME=/tmp`, serializados `QA_MAX_CONCURRENT_CONTAINERS=1`), operando únicamente sobre copias desechables en `/tmp/qa-11x-sandbox/`.

## Comandos de Verificación
- `./harness/run-lab.sh all` (o `make verify-all`): ejecuta secuencialmente `verify-local-mcp.mjs --all` (`24/24`), `verify-cli.mjs` (`7/7`) y `verify-reverse-specs-output.mjs --self-test`.
- `./harness/run-lab.sh local`: ejecuta escenarios `01`..`09` en modo solo-lectura con aserción estricta de Huella Cero.
- `./harness/run-lab.sh mutations`: ejecuta escenarios + `11` flujos mutantes/gobernanza (`20/20` tools MCP).
- `./harness/run-lab.sh resources`: valida `13/13` MCP resources (`?lang=es|en`), rechazo de URIs inválidas, `--toolset=core|auto|full` y `sec:prompt-guard`.
- `./harness/run-lab.sh images`: verifica offline los contratos de las imágenes base `sinfallas/*`.
- `./harness/run-lab.sh benchmark-selftest` (o `make benchmark-selftest`): autodiagnóstico offline de la suite opt-in A/B en `benchmarks/agentic/` (aislamiento, `goodRef`/`badRef` en 6 tareas quirúrgicas y comparador estadístico; desacoplado de `all`).
- `./harness/run-lab.sh clean` (o `make clean`): purga `/tmp/qa-11x-sandbox/`.

## Inmutabilidad de Benchmarks
- Los directorios bajo `scenarios/01-*`..`09-*` contienen defectos o líneas base controladas y **no deben modificarse** salvo al actualizar intencionalmente una especificación junto con su `expected-findings.json`.
