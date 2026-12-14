<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🤝 Contribuir a `qa-11x-lab`

> 🌐 **Idioma:** [🇺🇸 English (Canonical)](CONTRIBUTING.md) · **Español (Espejo 1:1)**

Gracias por contribuir a **`qa-11x-lab`** (`tecno-consultores/qa-11x-lab`), el banco de pruebas local multi-stack Ground-Truth y harness E2E cross-repo para `@sinfallas/mcp-qa-11x` y el ecosistema QA-11X.

---

## 1. Invariantes del Repositorio y Directivas para Agentes IA

- **Nunca Mutes `scenarios/` Durante Experimentos:** Los directorios bajo `scenarios/` contienen fixtures controlados Ground-Truth (tanto defectos sembrados intencionalmente como benchmarks positivos `*-compliant-*`). Ejecuta siempre los experimentos mutantes sobre copias desechables mediante `./harness/run-lab.sh sandbox`.
- **Build Local Upstream y Solo Secretos Sintéticos:** Todas las verificaciones del harness deben apuntar al build local (`QA11X_UPSTREAM_DIR`, por defecto `../qa-testing-blueprints`), nunca a `npx @sinfallas/mcp-qa-11x@latest`. Los secretos sembrados bajo `scenarios/` deben usar estrictamente marcadores sintéticos `FAKE_TEST_ONLY_...` (`SEC-06`).
- **Modo Ejecutable de Scripts (`QA-GIT-MODE-01`):** Mantén `harness/run-lab.sh` y los scripts de escenarios conformes ejecutables (`+x` en disco y `100755` en Git).
- **Agentes IA de Programación:** Los agentes autónomos deben seguir [AGENTS.md](AGENTS.md) y coordinar los contratos cross-repo de benchmarks (`results.json`) y escenarios E2E con `tecno-consultores/qa-11x-ecosystem`.

## 2. Cómo Proponer Cambios

1. **Especificación Antes del Código (SDD / EARS):** Las incorporaciones no triviales de harness o escenarios requieren una especificación EARS aprobada (`docs/specs/features/<slug>.spec.md`, `Status: APPROVED`) antes de implementarse; las suites E2E cross-repo se coordinan con `qa-11x-ecosystem/docs/specs/ecosystem/`.
2. **Co-evolución de Ground Truth y Harness (`QA-TEST-SYNC-01`):** Al actualizar cualquier fixture de escenario, actualiza conjuntamente su `expected-findings.json` y el verificador correspondiente bajo `harness/` para mantener cero falsos positivos en los benchmarks Gold-Standard.
3. **Paridad Documental:** Mantén sincronizados [README.md](README.md), [CHANGELOG.md](CHANGELOG.md), [ROADMAP.es.md](ROADMAP.es.md) y [TESTING.md](TESTING.md) sin enlaces relativos rotos ni rutas absolutas de host (`SEC-06`).
4. **Soberanía Local (`QA-GIT-GATE-01`):** Usa Conventional Commits (`feat(harness): ...`, `fix(scenarios): ...`, `docs(lab): ...`). Limpia sandboxes transitorios (`./harness/run-lab.sh clean`) antes de commitear localmente; nunca añadas flujos de auto-push.

## 3. Validación Offline Obligatoria (Rule Zero)

Ejecuta todos los verificadores dentro de Docker efímero no-root (`--rm --restart=no --network none --cap-drop=ALL`, serializado `QA_MAX_CONCURRENT_CONTAINERS=1`), tal como se documenta en [TESTING.md](TESTING.md):

```bash
./harness/run-lab.sh all
./harness/run-lab.sh clean
```

## 4. Código de Conducta y Seguridad

- Todas las personas participantes deben cumplir nuestro [Código de Conducta](CODE_OF_CONDUCT.es.md).
- Reporta vulnerabilidades de forma privada siguiendo [SECURITY.md](SECURITY.md) en lugar de abrir issues públicos.
