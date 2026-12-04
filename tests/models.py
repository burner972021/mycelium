
class BaseNode:
    def __init__(self, identifier):
        self.identifier = identifier
        self.edges = []

    def connect(self, other):
        self.edges.append(other)

    def degree(self):
        return len(self.edges)


class Node(BaseNode):
    def __init__(self, identifier, label=None):
        super().__init__(identifier)
        self.label = label or str(identifier)

    def __repr__(self):
        return f"Node({self.identifier})"


class Graph:
    def __init__(self):
        self.nodes = {}

    def add_node(self, node):
        self.nodes[node.identifier] = node

    def add_edge(self, source, target):
        self.nodes[source].connect(self.nodes[target])

    def get_node(self, identifier):
        return self.nodes.get(identifier)

    def neighbours(self, identifier):
        node = self.get_node(identifier)
        return node.edges if node else []
