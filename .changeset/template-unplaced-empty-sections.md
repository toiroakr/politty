---
"politty": minor
"@politty/zod": minor
"@politty/valibot": minor
"@politty/zod-mini": minor
"@politty/loculus": minor
"@politty/standard": minor
---

Count a section placeholder such as `{{politty:command:config:set:examples}}` as placing its command only when the section expands to something. Before, a placeholder for a section the command does not have (no examples, no options, or options that are all global) expanded to nothing yet still satisfied the `targetCommands` check, so the command stayed a row in the Commands table with no section and `generateDoc` and `assertDocMatch` passed.

Breaking change (hence a minor bump under the pre-1.0 policy): configs whose only placement of a command is such an empty section now fail. Render the command with a placeholder for a section it has, or leave it out with `ignores` or `politty.exclude`.

When the unplaced-command error names a command that one template excludes while another template that places its parent does not, it now names both, e.g. `"config set" (excluded in a.md, but still placed by b.md; add politty.exclude there)`.
