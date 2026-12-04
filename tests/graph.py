
class WeightedGraph:
    class Edge:
        def __init__(self, target, weight):
            self.target = target
            self.weight = weight

    def __init__(self):
        self.adjacency = {}

    def add_vertex(self, vertex):
        if vertex not in self.adjacency:
            self.adjacency[vertex] = []

    def add_edge(self, source, target, weight=1):
        self.add_vertex(source)
        self.add_vertex(target)

        edge = self.Edge(target, weight)
        self.adjacency[source].append(edge)

    def get_edges(self, vertex):
        return self.adjacency.get(vertex, [])

    def total_weight(self):
        return sum(
            edge.weight
            for edges in self.adjacency.values()
            for edge in edges
        )
