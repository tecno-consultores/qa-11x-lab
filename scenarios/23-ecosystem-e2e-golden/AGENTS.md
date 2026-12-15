# SPDX-License-Identifier: MIT
# AI Agent Directives — ecosystem-e2e-golden

Project `ecosystem-e2e-golden` enforces Standard QA-11X (`tier: enterprise`, stack: `python`).
Run all verification in non-root ephemeral Docker (`QA_MAX_CONCURRENT_CONTAINERS=1`, `--network none`).
Stop strictly at local `git commit` (`QA-GIT-GATE-01`).
