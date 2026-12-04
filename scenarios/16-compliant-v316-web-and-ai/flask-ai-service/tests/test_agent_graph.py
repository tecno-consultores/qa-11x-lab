from src.agent_graph import RUN_CFG


def test_agent_graph_config() -> None:
    assert RUN_CFG["recursion_limit"] == 25
