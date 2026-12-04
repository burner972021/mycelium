
from models import Graph


def log(message):
    print(f"[Mycelium Test] {message}")


def validate(graph):
    if not isinstance(graph, Graph):
        return False

    return len(graph.nodes) > 0


def clamp(value, lower, upper):
    return max(lower, min(value, upper))


def format_node(identifier):
    return f"Node<{identifier}>"


def debug_graph(graph):
    log(f"Graph contains {len(graph.nodes)} nodes")

    for identifier in graph.nodes:
        log(format_node(identifier))
