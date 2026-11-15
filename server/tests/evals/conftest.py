def pytest_configure(config):
    config.addinivalue_line("markers", "live_llm: runs the golden scenarios against a real model; set BYTAN_LIVE_EVALS=1")
