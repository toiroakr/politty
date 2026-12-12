---
"politty": minor
"@politty/zod": minor
"@politty/valibot": minor
"@politty/zod-mini": minor
"@politty/loculus": minor
"@politty/standard": minor
---

Fail `generateDoc` and `assertDocMatch` when `targetCommands` is set and a target or a command under it is rendered by no file or template. Before, splitting a target into section placeholders such as `{{politty:command:config:heading}}` and `{{politty:command:config:subcommands}}` left a subcommand added later with only a row in the Commands table, and both update and check passed.

Breaking change (hence a minor bump under the pre-1.0 policy): configs that left such a command out now fail, including a target that only its subcommands' placeholders render, a target `""` whose template renders only some root sections, and a `files` entry with `noExpand`. Render each command with a whole-command placeholder for it or an ancestor, a section placeholder of its own, or a `files` entry; leave it out with `ignores` or with `politty.exclude` in every template that has a placeholder of its parent; or remove it from `targetCommands`.
