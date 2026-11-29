import { EditorState } from "@codemirror/state";
import { CompletionContext } from "@codemirror/autocomplete";
import { ensureSyntaxTree } from "@codemirror/language";
import assert from "assert";
import { gleam, gleamLanguage } from "../src/index.js";

// Returns the labels offered at the `|` in `doc`.
function complete(doc, explicit = false) {
  const pos = doc.indexOf("|");
  doc = doc.slice(0, pos) + doc.slice(pos + 1);
  let state = EditorState.create({ doc, selection: { anchor: pos }, extensions: [gleam()] });
  // EditorState.create only parses for a short time, so finish the parse first.
  ensureSyntaxTree(state, doc.length, 5000);
  state = state.update({}).state;
  const context = new CompletionContext(state, pos, explicit);
  const labels = [];
  for (const source of state.languageDataAt("autocomplete", pos, -1)) {
    const result = source(context);
    if (result) labels.push(...result.options.map((option) => option.label));
  }
  return labels;
}

describe("completion", () => {
  it("offers keywords, snippets and built-in types", () => {
    const labels = complete("pub fn main() {\n  l|\n}");
    assert.ok(labels.includes("let"));
    assert.ok(labels.includes("let assert"));
    assert.ok(labels.includes("List"));
    assert.ok(labels.includes("pub fn"));
  });

  it("offers functions and types declared in the file", () => {
    const labels = complete(
      "pub type Shape {\n  Circle(radius: Float)\n}\n\nconst pi = 3.14\n\nfn helper(x) { x }\n\npub fn main() {\n  h|\n}"
    );
    for (const name of ["Shape", "Circle", "pi", "helper", "main"]) assert.ok(labels.includes(name), name);
  });

  it("offers parameters and earlier bindings, but not later ones", () => {
    const labels = complete(
      "pub fn main(input: Int, with label: String) {\n  let first = 1\n  use second <- result.try(input)\n  f|\n  let later = 2\n}"
    );
    for (const name of ["input", "label", "first", "second"]) assert.ok(labels.includes(name), name);
    assert.ok(!labels.includes("with"));
    assert.ok(!labels.includes("later"));
  });

  it("keeps names inside their own function", () => {
    const labels = complete("fn one(a) {\n  let inner = a\n  inner\n}\n\nfn two(b) {\n  i|\n}");
    assert.ok(labels.includes("b"));
    assert.ok(!labels.includes("a"));
    assert.ok(!labels.includes("inner"));
  });

  it("offers pattern names only inside their case clause", () => {
    const doc = "fn f(x) {\n  case x {\n    [head, ..tail] -> h|\n    other -> other\n  }\n}";
    const labels = complete(doc);
    assert.ok(labels.includes("head"));
    assert.ok(labels.includes("tail"));
    assert.ok(!labels.includes("other"));
  });

  it("offers parameters of anonymous functions inside them", () => {
    const labels = complete("fn f(xs) {\n  list.map(xs, fn(item) { i| })\n}");
    assert.ok(labels.includes("item"));
    assert.ok(labels.includes("xs"));
  });

  it("offers nothing inside strings and comments", () => {
    assert.deepEqual(complete('fn f() { "le| " }'), []);
    assert.deepEqual(complete("// le|\nfn f() { 1 }"), []);
  });

  it("offers nothing where a new name is being written", () => {
    assert.deepEqual(complete("fn f() {\n  let na|\n}"), []);
  });

  it("offers standard library functions after a module name", () => {
    const labels = complete("import gleam/list\n\npub fn main() {\n  list.|\n}");
    assert.ok(labels.includes("map"));
    assert.ok(labels.includes("fold"));
    assert.ok(!labels.includes("let"));
    assert.ok(!labels.includes("main"));
  });

  it("gives the signature of each standard library function", () => {
    const pos = "import gleam/int\nfn f() { int.".length;
    const state = EditorState.create({ doc: "import gleam/int\nfn f() { int. }", extensions: [gleam()] });
    const context = new CompletionContext(state, pos, false);
    const [source] = state.languageDataAt("autocomplete", pos, -1);
    const add = source(context).options.find((option) => option.label == "add");
    assert.equal(add.detail, "(Int, Int) -> Int");
  });

  it("follows import aliases", () => {
    const labels = complete("import gleam/string as s\n\npub fn main() {\n  s.up|\n}");
    assert.ok(labels.includes("uppercase"));
  });

  it("offers variants and types of a module", () => {
    const labels = complete("import gleam/option\n\npub fn main() {\n  option.|\n}");
    assert.ok(labels.includes("Some"));
    assert.ok(labels.includes("None"));
    assert.ok(labels.includes("Option"));
  });

  it("offers nothing after the name of an unknown module or a record", () => {
    assert.deepEqual(complete("pub fn main(person) {\n  person.|\n}"), []);
  });

  it("offers the members of the other packages on Exercism", () => {
    assert.ok(complete("import simplifile\n\nfn f() {\n  simplifile.|\n}").includes("read"));
    assert.ok(complete("import gleam/erlang/process\n\nfn f() {\n  process.|\n}").includes("sleep"));
    assert.ok(complete("import gleam/deque\n\nfn f() {\n  deque.|\n}").includes("push_back"));
    assert.ok(complete("import gleam/|").includes("gleam/otp/actor"));
  });

  it("offers Exercism's debug in place of io.debug", () => {
    const io = complete("import gleam/io\n\nfn f() {\n  io.|\n}");
    assert.ok(io.includes("println"));
    assert.ok(!io.includes("debug"));
    assert.ok(complete("import ex|").includes("exercism/test_runner"));
    assert.ok(complete("import exercism/test_runner.{de|}").includes("debug"));
    assert.deepEqual(complete("import exercism/test_runner\n\nfn f() {\n  test_runner.|\n}"), ["debug"]);
  });

  it("offers module paths and names in imports", () => {
    assert.ok(complete("import gleam/|").includes("gleam/dict"));
    assert.ok(complete("import gleam/list.{fo|}").includes("fold"));
  });

  it("offers names imported unqualified", () => {
    const labels = complete("import gleam/list.{map}\nimport gleam/option.{type Option, Some}\n\nfn f() {\n  m|\n}");
    for (const name of ["map", "Option", "Some", "list", "option"]) assert.ok(labels.includes(name), name);
  });
});

describe("imported names", () => {
  it("knows which unqualified imports are types and which are variants", () => {
    const doc = "import gleam/option.{type Option as Maybe, Some}\n\nfn f() {\n  M|\n}";
    const pos = doc.indexOf("|");
    let state = EditorState.create({ doc: doc.replace("|", ""), extensions: [gleam()] });
    ensureSyntaxTree(state, doc.length, 5000);
    state = state.update({}).state;
    const context = new CompletionContext(state, pos, true);
    const options = state.languageDataAt("autocomplete", pos, -1).flatMap((source) => source(context)?.options ?? []);
    assert.equal(options.find((option) => option.label == "Maybe").type, "type");
    const some = options.find((option) => option.label == "Some");
    assert.equal(some.type, "enum");
    assert.equal(some.detail, "(a)");
  });
});

describe("language", () => {
  it("parses a whole file without errors", () => {
    const tree = gleamLanguage.parser.parse("import gleam/io\n\npub fn main() {\n  io.println(\"Hello\")\n}\n");
    let error = false;
    tree.iterate({ enter: (node) => { if (node.type.isError) error = true; } });
    assert.ok(!error);
  });
});
