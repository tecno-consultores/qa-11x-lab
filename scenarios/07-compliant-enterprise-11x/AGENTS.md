# Compliant Enterprise 11X Reference Project

<!-- QA_11X_MCP_CONNECTOR_START -->
## QA-11X Enterprise Governance Connector (`@sinfallas/mcp-qa-11x`)

- **Tier:** `enterprise` (`.qa-11x.json` schema v3)
- **Rule Zero:** Run all test/lint/typecheck suites in ephemeral non-root Docker (`QA_MAX_CONCURRENT_CONTAINERS=1`).
- **AST-First:** Query `graphify-out/graph.json` via `inspect_ast_blast_radius` before edits.
<!-- QA_11X_MCP_CONNECTOR_END -->
