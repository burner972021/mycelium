# Agent notes: mistakes and corrections

## 2026-12-04: Verification silently skipped while removing 1.0.0
- **What went wrong:** the agent chained the stash, a move of `mycelium-1.0.0.vsix` and the
  verification commands with `&&`. The `.vsix`, listed earlier, no longer existed, so the
  move failed and the status checks after it never ran.
- **Fix:** ran the checks again separately. The stash had succeeded, the tree was clean,
  and the empty backup folder the command had created was removed.
- **Lesson:** keep destructive steps and their verification in separate commands.

## 2026-12-04: Assumed Copilot sign-in was required
- **What went wrong:** the first plan treated a signed-in Copilot as the only way to get
  a model, and did not check for alternatives.
- **Correction:** the user asked for it to work without Copilot. The agent then found that
  VS Code 1.122+ allows bring-your-own-key models without sign-in, and revised the plan.

## 2026-12-04: Snippet elision hollowed out parents
- **What went wrong:** the agent's first version cut every included child out of its
  parent. All unit tests passed, because none had realistic one-line children.
- **How it was found:** dumping real prompts for this repo showed interfaces and objects
  split into one-line `Property` fragments.
- **Fix:** only longer children are elided; added a test.

## 2026-12-04: Edit script assumed the lock file version
- **What went wrong:** the agent assumed `package-lock.json` said 0.9.0; it said 0.0.1.
  The script's assertion failed partway, after the other edits had been applied.
- **Fix:** checked which edits had landed, left the lock file alone and re-ran the tests.

## 2026-12-04: Assumed scans were repeatable
- **What went wrong:** the agent proposed skipping unchanged redraws without checking that
  two scans of the same files give the same graph. The first implementation still redrew.
- **How it was found:** an end-to-end run with Pylance showed changing reference counts;
  unit tests did not.
- **Fix:** deterministic file and reference order. The cause (symlinks in `tests/aliases/`
  being picked at random) was inferred, then supported by the counts becoming stable.

## 2026-12-04: Wrong expectation in a new test
- **What went wrong:** the agent expected 6 scans for a partial graph; the schedule gives 5.
- **Fix:** traced the schedule by hand, confirmed the code was right and corrected the test.

## 2026-12-04: First layout was cluttered and unreadable (user feedback)
- **What the user saw:** tiny, crowded nodes with no labels. The user notes the agent
  cannot see the graph as they can, and that it took a few prompts to get right.
- **Fix:** the agent reproduced the view with headless Chrome screenshots of real graph
  data, then tuned spacing, orientation and label size.
- **Lesson:** for UI work, render and look before calling it done.

## 2026-12-04: Fit change blew up small graphs
- **What went wrong:** the agent's fit change was checked only on a 41-node graph. With a
  few nodes the view zoomed in until they were huge.
- **How it was found:** a screenshot of the files-only loading view.
- **Fix:** capped the fit zoom.

## 2026-12-04: The prompt invited invented facts
- **What went wrong:** the agent's prompt always asked about "cycles, heavily referenced
  symbols, very large functions". The user's first real run (GPT-4o mini) reported a cycle
  that does not exist. Tests with a fake model could not catch this.
- **Fix:** ask only when the code found something; forbid it otherwise. Not yet re-checked
  with a real model.

## 2026-12-04: Invisible character in source
- **What went wrong:** the agent's `defang()` held a literal zero-width space where it
  meant the `\u200b` escape, which a reviewer could not see. A later edit failed to match.
- **Fix:** replaced it with the escape and checked `src/` and `media/` for others.

## 2026-12-04: Commits ran after a failed edit
- **What went wrong:** a script updating the handoff failed partway, and the agent had not
  chained the commit commands to it, so they ran with stale documents. This repeats the
  lesson of the first note.
- **Fix:** checked what had landed and added the rest in a follow-up commit.

## 2026-12-04: Edge request changed the parsed shape
- **What went wrong:** adding `edgeTo` made the parser return an `undefined` key, and a new
  assertion assumed the wrong order of facts. Both were caught by tests before any use.
- **Fix:** include the key only when present; corrected the assertion.

## 2026-12-04: Search ranking buried the useful result
- **What went wrong:** tests passed, but on real data seven local variables named `graph`
  ranked above the `Graph` class.
- **How it was found:** a screenshot of the results on the `tests/` graph.
- **Fix:** minor types rank after all others; added a test.

## 2026-12-04: Check queried the page too early
- **What went wrong:** a webview check read visibility in the same tick as a style change
  and failed although the feature worked.
- **Fix:** probed to confirm, then let the page settle before asserting.

## 2026-12-04: Shipped a Ctrl+F that did not work
- **What went wrong:** the agent added a `keydown` listener, checked it only in headless
  Chrome, and handed it over. In VS Code it opened the editor's find (user report). Its
  second attempt, a `focusedView` keybinding, also failed.
- **How it was fixed:** the agent drove an isolated VS Code over the DevTools protocol,
  reproduced the failure, found that keyboard focus and the context condition were both
  wrong, and verified the fix there.
- **Lesson:** behaviour that depends on VS Code must be tested in VS Code, not only in a
  browser.
