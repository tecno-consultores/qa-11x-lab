# 🔒 Política de Seguridad — `qa-11x-lab`

## Versiones Soportadas
| Versión | Soportada |
| :--- | :--- |
| `0.1.0` | ✅ Sí |

## Alcance de los Benchmarks Negativos (`scenarios/`)
Este repositorio contiene **defectos intencionales y sintéticos** en todos los escenarios bajo `scenarios/` **excepto los benchmarks positivos Gold Standard `*-compliant-*`** (incluyendo llamadas rotas, patrones `eval`/`shell=True`/políglotas/IA agéntica inseguros, workflows CI sin pin SHA-40 o con inyección de plantillas, políticas/vistas RLS permisivas, vectores sintéticos Unicode BiDi/Variation-Selectors y `.mcp.json` no fijados, supresiones expiradas, trampas `.gitignore.fixture` y marcadores `FAKE_TEST_ONLY_...`) con el único propósito de validar el comportamiento determinista de `@sinfallas/mcp-qa-11x`.

- Ningún archivo de `scenarios/` contiene credenciales reales ni código de producción de clientes.
- Los marcadores secretos usan exclusivamente prefijos sintéticos (`FAKE_TEST_ONLY_...`).

## Controles Activos en Harness
- Ejecución aislada sin privilegios y offline en Docker efímero (`Rule Zero`: `--rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true`).
- Verificación de Huella Cero (`:ro` lógico vía `git status --porcelain`) en cada ejecución solo-lectura.
- Protección `QA-GIT-GATE-01` antes de cada `git commit` local.

## Reporte de Vulnerabilidades Reales
Si encuentras una vulnerabilidad real en el propio harness (`harness/`, `Makefile`) o en `@sinfallas/mcp-qa-11x` (fuera de los defectos sintéticos intencionales bajo `scenarios/`), repórtala de forma privada a `soporte@tecnoconsultores.net` antes de abrir una incidencia pública.
