
from utils import log


def bfs(graph, start):
    visited = set()
    queue = [start]
    order = []

    while queue:
        current = queue.pop(0)

        if current in visited:
            continue

        visited.add(current)
        order.append(current)

        for neighbour in graph.neighbours(current):
            if neighbour.identifier not in visited:
                queue.append(neighbour.identifier)

    log("BFS completed")
    return order


def dfs(graph, start):
    visited = set()
    order = []

    def explore(current):
        if current in visited:
            return

        visited.add(current)
        order.append(current)

        for neighbour in graph.neighbours(current):
            explore(neighbour.identifier)

    explore(start)
    log("DFS completed")
    return order
