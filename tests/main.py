
from models import Node, Graph
from algorithms import bfs, dfs
from utils import log, validate
from config import MAX_NODES


def create_sample_graph():
    """Create a small test graph."""
    graph = Graph()

    for i in range(5):
        graph.add_node(Node(i))

    graph.add_edge(0, 1)
    graph.add_edge(0, 2)
    graph.add_edge(1, 3)
    graph.add_edge(2, 4)

    return graph


def run_analysis(graph):
    def report(results, algorithm):
        log(f"{algorithm}: {results}")

    if validate(graph):
        report(bfs(graph, 0), "BFS")
        report(dfs(graph, 0), "DFS")


def main():
    graph = create_sample_graph()

    if len(graph.nodes) <= MAX_NODES:
        run_analysis(graph)


if __name__ == "__main__":
    main()
