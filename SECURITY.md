# 🔒 Política de Seguridad — `qa-11x-lab`

## Versiones Soportadas
| Versión | Soportada |
| :--- | :--- |
| `0.1.0` | ✅ Sí |

## Alcance de los Benchmarks Negativos (`scenarios/`)
Este repositorio contiene **defectos intencionales y sintéticos** en `scenarios/01-*`..`06-*` y `08-*`..`12-*` (llamadas rotas, patrones `eval`/`shell=True`/políglotas inseguros, workflows CI sin pin SHA-40, políticas RLS permisivas, supresiones expiradas y marcadores `FAKE_TEST_ONLY_...`; `07-*` y `13-*` son benchmarks positivos) con el único propósito de validar el comportamiento de `@sinfallas/mcp-qa-11x`.

- Ningún archivo de `scenarios/` contiene credenciales reales ni código de producción de clientes.
- Los marcadores secretos usan exclusivamente prefijos sintéticos (`FAKE_TEST_ONLY_...`).

## Controles Activos en Harness
- Ejecución aislada sin privilegios y offline en Docker efímero (`Rule Zero`: `--rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true`).
- Verificación de Huella Cero (`:ro` lógico vía `git status --porcelain`) en cada ejecución solo-lectura.
- Protección `QA-GIT-GATE-01` antes de cada `git commit` local.

## Reporte de Vulnerabilidades Reales
Si encuentras una vulnerabilidad real en el propio harness (`harness/`, `Makefile`) o en `@sinfallas/mcp-qa-11x` (fuera de los defectos sintéticos intencionales bajo `scenarios/`), repórtala de forma privada a `soporte@tecnoconsultores.net` antes de abrir una incidencia pública.
