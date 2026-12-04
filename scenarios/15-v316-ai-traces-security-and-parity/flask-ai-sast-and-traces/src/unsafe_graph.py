from langgraph.graph import StateGraph

builder = StateGraph(dict)
graph = builder.compile()
result = graph.invoke({"messages": []})
