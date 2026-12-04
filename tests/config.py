
MAX_NODES = 100
DEFAULT_START = 0
DEBUG = True


def get_config():
    return {
        "max_nodes": MAX_NODES,
        "start": DEFAULT_START,
        "debug": DEBUG,
    }


def update_limit(new_limit):
    global MAX_NODES
    MAX_NODES = new_limit
