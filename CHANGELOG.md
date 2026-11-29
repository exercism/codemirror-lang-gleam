## 2.0.2

This release is the first published from GitHub Actions, with npm provenance.

# Changelog


## Unreleased

- Add autocompletion for keywords, snippets, names declared in the file and the members of the modules available on Exercism, from `gleam_stdlib`, `gleam_deque`, `gleam_erlang`, `gleam_otp`, `gleam_regexp`, `gleam_yielder` and `simplifile`. Completion offers `debug` from `exercism/test_runner` in place of `gleam/io.debug`.
- Parse functions, parameters, `let` and `use` bindings, types, constants, imports and case clauses, so the editor knows which names they declare.
- Highlight definitions, function calls, labels, modules and operators.
- Add indentation and folding for blocks, case expressions, type bodies, lists and parentheses.
- Highlight strings with any escape sequence, such as `\\`.
- Add tests.

## Version 2.0.1

- Fixed rollup configuration: Updated the external array in rollup.config to include the correct package references.


## Version 2.0.0

- Updated for CodeMirror v6.0.0.
- Add `const` and `opaque` to the highlighted keywords

## Version 1.0.1

- Fix a bug where keywords inside identifiers would get highlighted
- Fix a bug where string literals would not be properly highlighted
- Fix a bug where keywords would not be properly highlighted

## Version 1.0.0

- First release!
