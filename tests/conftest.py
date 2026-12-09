import pytest


def pytest_addoption(parser):
    parser.addoption("--llm", action="store_true", help="also run the tests that call the real LLMs (uses Groq tokens)")


def pytest_collection_modifyitems(config, items):
    if config.getoption("--llm"):
        return
    skip = pytest.mark.skip(reason="calls the real LLMs: run with --llm")
    for item in items:
        if "llm" in item.keywords:
            item.add_marker(skip)
