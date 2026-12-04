from langchain_experimental.tools import PythonREPLTool

tool = PythonREPLTool()
shell_tool = ShellTool()
agent = create_pandas_dataframe_agent(llm, df, allow_dangerous_code=True)
crew_agent = Agent(role="dev", allow_code_execution=True)
autogen_agent = AssistantAgent(
    "coder",
    code_execution_config={"use_docker": False},
)
