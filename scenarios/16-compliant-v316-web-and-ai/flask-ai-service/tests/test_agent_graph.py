from unittest.mock import MagicMock, patch

from src.agent_graph import RUN_CFG, run_agent


def test_agent_graph_config_and_invoke() -> None:
    assert RUN_CFG["recursion_limit"] == 25
    fake_compiled = MagicMock()
    fake_compiled.invoke.return_value = {"status": "ok"}
    with patch("src.agent_graph.StateGraph") as mock_sg:
        mock_sg.return_value.compile.return_value = fake_compiled
        result = run_agent({"messages": ["ping"]})
    assert result == {"status": "ok"}
    fake_compiled.invoke.assert_called_once_with(
        {"messages": ["ping"]}, config=RUN_CFG
    )
