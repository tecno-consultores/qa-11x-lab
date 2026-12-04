from langgraph.graph import StateGraph

builder = StateGraph(dict)
graph = builder.compile()
result = graph.invoke(
    {"messages": list()},
    config={"recursion_limit": 25},
)
RUN_CFG = {"recursion_limit": 20}
result2 = graph.stream({"messages": []}, config=RUN_CFG)
