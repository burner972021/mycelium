# Mycelium 🍄

Mycelium is a VS Code extension that provides a live graph view of symbols and their relationships in your code. It automatically extracts nodes and edges from your open files and displays them in an interactive, DAG-style graph. 

What separates Mycelium from VS code's built-in outline viewer is its ability to scan and display symbols from all files in your workspace/folder.


## Features 🌿

- Real-time symbol graph in the sidebar
- Workspace-wide scanning: every source file becomes a node with its symbols beneath it
- Interactive, zoomable DAG layout
- Heuristic project view
- Colour-coded nodes, labels, and edges by symbol type, with a legend
- Theme-aware (dynamic) graph colouring
- Export the graph as a PNG image
- Refresh / Fit / Export controls in the view toolbar (and command palette)


## Usage 🚀

Open the **Mycelium** view from the activity bar. With a folder open, the graph
scans every source file in the workspace and groups each file's symbols beneath
a file node; it rescans on save and when you switch editors. (With no folder
open, it shows the symbols of the active file.) Use the toolbar to **Refresh**
(rescan), **Fit** (recentre), or **Export PNG**. The same commands are
available from the command palette (`Mycelium: …`).


## To-do ✅

- Edge inference between symbols (calls / references), not just containment
- Filtering by symbol type
- Configurable scan limit / include & exclude globs (currently caps at 200 files)


## Release Notes 📖

Ver. 0.0. Still under development! Come back soon ^^

## Changelog 📝

Latest changes documented below. For detailed view, see [CHANGELOG.MD](CHANGELOG.md).