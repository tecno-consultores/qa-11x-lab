from langgraph.graph import StateGraph

RUN_CFG = {"recursion_limit": 25}


def run_agent(payload: dict[str, list[str]]) -> object:
    builder = StateGraph(dict)
    graph = builder.compile()
    return graph.invoke(payload, config=RUN_CFG)
