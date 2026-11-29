# codemirror-lang-gleam

[![NPM Version](https://img.shields.io/npm/v/@exercism/codemirror-lang-gleam)](https://www.npmjs.com/package/@exercism/codemirror-lang-gleam)

This package implements basic Gleam language support for the
[CodeMirror](https://codemirror.net/6/) code editor.

## Language Support + Lezer Grammar

This includes both the CodeMirror `LanguageSupport` and the `LRLanguage` grammar all bundled into a single small repository with a simple build process.

## Autocompletion

`gleam()` includes autocompletion. It offers:

- keywords, built-in types and snippets for common constructs, such as `pub fn`, `case` and `use`
- the functions, constants, types, constructors and imports declared in the file
- parameters, `let` and `use` bindings, and case clause patterns, where they are in scope
- the functions, constants, types and constructors of `gleam_stdlib` modules after `list.`, `string.` and so on, with their signatures
- module paths and names in `import` statements

## Maintainers

There is a very rough developer tool in `devtool` that can be used for testing.

```shell
npm run build-devtool
```

Run the tests with `npm test`.

`src/stdlib.js` lists the public members of each `gleam_stdlib` module. To update it, clone https://github.com/gleam-lang/stdlib at the version you want and run:

```shell
npm run generate-stdlib -- path/to/stdlib
```

## API Reference

<dl>
  <dt id="user-content-gleam">
    <code>gleam() → <a href="https://codemirror.net/6/docs/ref#language.LanguageSupport">LanguageSupport</a></code>
  </dt>
  <dd>
    <p>Gleam support.</p>
  </dd>

  <dt id="user-content-gleamlanguage">
    <code>gleamLanguage: <a href="https://codemirror.net/6/docs/ref#language.LRLanguage">LRLanguage</a></code>
  </dt>
  <dd>
    <p>A language provider based on the Lezer Gleam parser provided in this very same package.</p>
  </dd>

  <dt>
    <code>lezerParser: <a href="https://lezer.codemirror.net/docs/ref/#lezer.Parser">Lezer#Parser</a></code>
  </dt>
  <dd>
    <p>Lezer Gleam parser.</p>
  </dd>
</dl>
