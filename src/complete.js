import { syntaxTree } from "@codemirror/language";
import { completeFromList, ifNotIn, snippetCompletion } from "@codemirror/autocomplete";
import { modules } from "./modules.js";

const keywords = [
  "as", "assert", "case", "const", "echo", "fn", "if", "import",
  "let", "opaque", "panic", "pub", "todo", "type", "use",
].map((label) => ({ label, type: "keyword" }));

const builtinTypes = [
  "BitArray", "Bool", "Float", "Int", "List", "Nil", "Result", "String", "UtfCodepoint",
].map((label) => ({ label, type: "type" }));

const builtinValues = ["True", "False", "Nil", "Ok", "Error"].map((label) => ({ label, type: "enum" }));

export const snippets = [
  snippetCompletion("pub fn ${name}(${}) -> ${Type} {\n\t${}\n}", {
    label: "pub fn",
    detail: "definition",
    type: "keyword",
  }),
  snippetCompletion("fn ${name}(${}) -> ${Type} {\n\t${}\n}", {
    label: "fn",
    detail: "private definition",
    type: "keyword",
  }),
  snippetCompletion("fn(${}) { ${} }", {
    label: "fn",
    detail: "anonymous function",
    type: "keyword",
  }),
  snippetCompletion("let ${name} = ${}", {
    label: "let",
    detail: "binding",
    type: "keyword",
  }),
  snippetCompletion("let assert ${pattern} = ${}", {
    label: "let assert",
    detail: "binding",
    type: "keyword",
  }),
  snippetCompletion("case ${subject} {\n\t${pattern} -> ${}\n}", {
    label: "case",
    detail: "expression",
    type: "keyword",
  }),
  snippetCompletion("use ${name} <- ${}", {
    label: "use",
    detail: "expression",
    type: "keyword",
  }),
  snippetCompletion("pub type ${Name} {\n\t${Variant}\n}", {
    label: "pub type",
    detail: "custom type",
    type: "keyword",
  }),
  snippetCompletion("type ${Name} = ${}", {
    label: "type",
    detail: "alias",
    type: "keyword",
  }),
  snippetCompletion("const ${name} = ${}", {
    label: "const",
    detail: "definition",
    type: "keyword",
  }),
  snippetCompletion("import gleam/${module}", {
    label: "import",
    detail: "module",
    type: "keyword",
  }),
];

const memberTypes = { function: "function", constant: "constant", type: "type", variant: "enum" };

function memberOptions(module) {
  return modules[module].map(([label, kind, signature]) => ({
    label,
    type: memberTypes[kind],
    detail: signature || undefined,
  }));
}

// Nothing is completed inside these nodes. The ones that hold a new name
// are included, because any name offered there would be wrong.
const dontComplete = [
  "String", "Comment", "FunctionName", "VariableDefinition", "Label",
  "TypeName", "VariantName", "TypeVariable", "ModuleName", "PropertyName",
];

const ScopeNodes = new Set(["Program", "FunctionDefinition", "Block", "CaseClause"]);

// Returns each module imported in the file, keyed by the name it is used
// with (its last path segment, or its alias).
function imports(state) {
  const result = {};
  const doc = state.doc;
  for (let node = syntaxTree(state).topNode.firstChild; node; node = node.nextSibling) {
    if (node.name != "ImportStatement") continue;
    const path = node.getChild("ModulePath");
    if (!path) continue;
    const alias = node.getChild("VariableDefinition") ?? path.lastChild;
    result[doc.sliceString(alias.from, alias.to)] = doc.sliceString(path.from, path.to);
  }
  return result;
}

// Collects the names that a scope node declares and that are visible at `pos`.
function gatherScope(scope, pos, doc, add) {
  const text = (node) => doc.sliceString(node.from, node.to);
  const addAll = (node, type) => {
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.name == "VariableDefinition") add(text(child), type);
      else if (!ScopeNodes.has(child.name)) addAll(child, type);
    }
  };

  // A clause's pattern names are visible in its guard and its body.
  if (scope.name == "CaseClause") return addAll(scope, "variable");

  for (let node = scope.firstChild; node; node = node.nextSibling) {
    switch (node.name) {
      case "FunctionDefinition": {
        const name = node.getChild("FunctionName");
        if (name) add(text(name), "function", detailOf(node, doc));
        break;
      }
      case "ConstDefinition":
        addAll(node, "constant");
        break;
      case "TypeDefinition": {
        const name = node.getChild("TypeName");
        if (name) add(text(name), "type");
        for (const variant of node.getChild("TypeBody")?.getChildren("Variant") ?? []) {
          const fields = variant.getChild("VariantFields");
          add(text(variant.getChild("VariantName")), "enum", fields && text(fields));
        }
        break;
      }
      case "ImportStatement":
        gatherImport(node, doc, add);
        break;
      case "LetDeclaration":
      case "UseExpression":
        // A binding is visible after its declaration.
        if (node.to <= pos) addAll(node, "variable");
        break;
      case "ParameterList":
        addAll(node, "variable");
        break;
    }
  }
}

function detailOf(fn, doc) {
  const params = fn.getChild("ParameterList");
  if (!params) return undefined;
  const end = fn.getChild("Block")?.from ?? fn.to;
  return doc.sliceString(params.from, end).replace(/\s+/g, " ").trim();
}

function gatherImport(node, doc, add) {
  const text = (n) => doc.sliceString(n.from, n.to);
  const path = node.getChild("ModulePath");
  if (!path) return;
  const module = text(path);
  const alias = node.getChild("VariableDefinition") ?? path.lastChild;
  add(text(alias), "namespace", module);

  const members = modules[module] ?? [];
  for (const imported of node.getChildren("ImportedName")) {
    const names = ["TypeName", "VariantName", "VariableDefinition"].flatMap((name) => imported.getChildren(name));
    if (!names.length) continue;
    const original = text(names[0]);
    const local = text(names[names.length - 1]);
    if (names[0].name == "TypeName") {
      add(local, "type");
      continue;
    }
    const kind = names[0].name == "VariantName" ? "variant" : undefined;
    const member = members.find(([label, memberKind]) => label == original && (!kind || memberKind == kind));
    const type = member ? memberTypes[member[1]] : kind ? "enum" : "function";
    add(local, type, member ? member[2] || undefined : undefined);
  }
}

// Completes the names declared in the file, where they are in scope.
export function localCompletionSource(context) {
  const word = context.matchBefore(/[\w]*$/);
  if (!word || (word.from == word.to && !context.explicit)) return null;
  if (context.state.sliceDoc(word.from - 1, word.from) == ".") return null;
  const inner = syntaxTree(context.state).resolveInner(context.pos, -1);
  if (dontComplete.includes(inner.name)) return null;

  const options = [];
  const seen = new Set();
  const add = (label, type, detail) => {
    if (seen.has(label)) return;
    seen.add(label);
    options.push({ label, type, detail: detail || undefined });
  };
  for (let scope = inner; scope; scope = scope.parent) {
    if (ScopeNodes.has(scope.name)) gatherScope(scope, word.from, context.state.doc, add);
  }
  return { from: word.from, options, validFor: /^\w*$/ };
}

// Completes the members of a module after `list.` and similar, and module
// paths and names in an import. It knows the modules of the packages that
// Exercism's test runner makes available.
export function moduleCompletionSource(context) {
  const inner = syntaxTree(context.state).resolveInner(context.pos, -1);
  if (inner.name == "String" || inner.name == "Comment") return null;
  const line = context.state.doc.lineAt(context.pos);
  const before = line.text.slice(0, context.pos - line.from);

  const unqualified = /^\s*import\s+([\w/]+)\.\{[^}]*?(\w*)$/.exec(before);
  if (unqualified) {
    if (!modules[unqualified[1]]) return null;
    return {
      from: context.pos - unqualified[2].length,
      options: memberOptions(unqualified[1]),
      validFor: /^\w*$/,
    };
  }

  const path = /^\s*import\s+([\w/]*)$/.exec(before);
  if (path) {
    return {
      from: context.pos - path[1].length,
      options: Object.keys(modules).map((label) => ({ label, type: "namespace" })),
      validFor: /^[\w/]*$/,
    };
  }

  const member = /(?:^|[^\w.])([a-z_]\w*)\.(\w*)$/.exec(before);
  if (member) {
    const module = imports(context.state)[member[1]] ?? `gleam/${member[1]}`;
    if (!modules[module]) return null;
    return {
      from: context.pos - member[2].length,
      options: memberOptions(module),
      validFor: /^\w*$/,
    };
  }
  return null;
}

const notAfterDot = (source) => (context) => {
  const word = context.matchBefore(/\w*$/);
  if (word && context.state.sliceDoc(word.from - 1, word.from) == ".") return null;
  return source(context);
};

export const gleamCompletion = [
  moduleCompletionSource,
  localCompletionSource,
  notAfterDot(ifNotIn(dontComplete, completeFromList([...snippets, ...keywords, ...builtinTypes, ...builtinValues]))),
];
