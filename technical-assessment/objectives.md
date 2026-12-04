# technical assessment for pragnition labs

this file will document the development process of incorporating a new feature into Mycelium, as part of the technical assessment for pragnition labs; it includes the plan, the process of developing the new feature(s), and pitfalls/fixes encountered during the process.

## existing project

pure symbol graph generation with symbol references and relationship links; ability to toggle on/off different symbol displays and display mode. see more in root `README.md`

## new features planned

main objective: complement

1. AI feature to explain a node (symbol) and its relationship (the edges) to its immediate visible neighbour nodes
2. ability to search for a node (either smart search or vanilla search? or both depending on purpose)
3. tips? check if there are orphaned nodes that clog up the codebase (highlight them)
4. hotspot detection (for nodes that are more important)
5. jump to source (building off 3, delete unused nodes straight off the graph)


## notes

1. i linked copilot for the explain function; thought of using ollama but it would take too long + i figured most devs would have access to the internet anyway; could probably add it as an offline backup in the future though
2. optimised the scanning process to minimise the time taken for graph generation. starting python's language server takes an unavoidable amount of time but it's one off once it's started (about 4-5 seconds)
3. maximised the space usage for the layout of the nodes; started off as being really cluttered initially; understandable as claude can't 'see' what the graph looks like, but after a few prompts it was able to adjust the layout to be more readable and also improve the navigation
4. 