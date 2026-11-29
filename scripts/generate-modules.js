// Writes src/modules.js. It lists the public functions, constants, types and
// variants of each module that Exercism's Gleam test runner makes available,
// for completion after `list.` and similar.
//
// Usage: node scripts/generate-modules.js <gleam-test-runner checkout>/packages
//
// The packages directory of the test runner holds the gleam.toml and
// manifest.toml that every exercise uses, so the list matches the package
// versions that students get. It needs Gleam v1.19 or later.
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const packagesDir = process.argv[2];
if (!packagesDir) {
  console.error("Usage: node scripts/generate-modules.js <gleam-test-runner checkout>/packages");
  process.exit(1);
}

const gleam = (...args) => execFileSync("gleam", args, { cwd: packagesDir, encoding: "utf8" });

// Students can import the test runner's dependencies, and nothing else.
const runner = JSON.parse(gleam("export", "package-information"))["gleam.toml"];

// `gleam deps list` prints a table of each package in the manifest and its
// version, such as "gleam_stdlib    0.55.0", under a header.
const versions = Object.fromEntries(
  gleam("deps", "list")
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .filter(([name, version]) => name && /^\d/.test(version ?? "")),
);

// HexDocs has the interface of each version of a package, as
// https://gleam-stdlib.hexdocs.pm/0.55.0/package-interface.json.
async function packageInterface(name) {
  const url = `https://${name.replace(/_/g, "-")}.hexdocs.pm/${versions[name]}/package-interface.json`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json();
}

// Names type variables a, b, c and so on, in the order they appear.
function typeNamer() {
  const names = new Map();
  return (id) => {
    if (!names.has(id)) {
      const n = names.size;
      names.set(id, n < 26 ? String.fromCharCode(97 + n) : `t${n}`);
    }
    return names.get(id);
  };
}

// Writes a type as it would appear in the module's own source. Types from
// the prelude and from the module itself are unqualified.
function printType(type, module, name) {
  const print = (t) => printType(t, module, name);
  const list = (types) => types.map(print).join(", ");
  switch (type.kind) {
    case "variable":
      return name(type.id);
    case "tuple":
      return `#(${list(type.elements)})`;
    case "fn":
      return `fn(${list(type.parameters)}) -> ${print(type.return)}`;
    case "named": {
      const qualifier = type.module == "gleam" || type.module == module ? "" : `${type.module.split("/").pop()}.`;
      const args = type.parameters.length ? `(${list(type.parameters)})` : "";
      return `${qualifier}${type.name}${args}`;
    }
  }
  throw new Error(`Unknown type kind: ${type.kind}`);
}

function printFields(fields, module, name) {
  const field = ({ label, type }) => (label ? `${label}: ` : "") + printType(type, module, name);
  return `(${fields.map(field).join(", ")})`;
}

function typeParameters(count) {
  const name = typeNamer();
  return count ? `(${Array.from({ length: count }, (_, i) => name(i)).join(", ")})` : "";
}

function moduleMembers(module, iface) {
  const members = [];
  const add = (label, kind, detail) => members.push([label, kind, detail]);
  const current = ([, value]) => !value.deprecation;

  for (const [label, fn] of Object.entries(iface.functions).filter(current)) {
    const name = typeNamer();
    add(label, "function", `${printFields(fn.parameters, module, name)} -> ${printType(fn.return, module, name)}`);
  }
  for (const [label, constant] of Object.entries(iface.constants).filter(current)) {
    add(label, "constant", printType(constant.type, module, typeNamer()));
  }
  for (const [label, alias] of Object.entries(iface["type-aliases"]).filter(current)) {
    add(label, "type", typeParameters(alias.parameters));
  }
  for (const [label, type] of Object.entries(iface.types).filter(current)) {
    add(label, "type", typeParameters(type.parameters));
    for (const variant of type.constructors) {
      // A variant's fields use the type's parameters, which are numbered first.
      const name = typeNamer();
      for (let i = 0; i < type.parameters; i++) name(i);
      add(variant.name, "variant", variant.parameters.length ? printFields(variant.parameters, module, name) : "");
    }
  }
  return members.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

// Students debug with exercism/test_runner's `debug`, because the test
// runner shows what it prints next to the test's result. It comes from a
// dev dependency, so only the members listed here are offered from those.
const devDependencyMembers = { "exercism/test_runner": ["debug"] };

// These members are left out, because Exercism has its own version.
const hiddenMembers = { "gleam/io": ["debug"] };

const offered = {};
const modules = {};
async function addPackage(name, keepModule, keepMember) {
  for (const [module, iface] of Object.entries((await packageInterface(name)).modules)) {
    if (!keepModule(module)) continue;
    offered[name] = versions[name];
    modules[module] = moduleMembers(module, iface).filter(([label]) => keepMember(module, label));
  }
}
for (const name of Object.keys(runner.dependencies).sort()) {
  await addPackage(name, () => true, (module, label) => !hiddenMembers[module]?.includes(label));
}
for (const name of Object.keys(runner.dev_dependencies).sort()) {
  const listed = (module) => module in devDependencyMembers;
  await addPackage(name, listed, (module, label) => devDependencyMembers[module].includes(label));
}

const lines = [
  "// This file is generated by scripts/generate-modules.js. Don't edit it by hand.",
  "// Each entry is [name, kind, signature].",
  `export const packageVersions = ${JSON.stringify(offered, null, 2)};`,
  "",
  "export const modules = {",
];
for (const name of Object.keys(modules).sort()) {
  lines.push(`  ${JSON.stringify(name)}: [`);
  for (const member of modules[name]) lines.push(`    ${JSON.stringify(member)},`);
  lines.push("  ],");
}
lines.push("};", "");
fs.writeFileSync(new URL("../src/modules.js", import.meta.url), lines.join("\n"));

const summary = Object.entries(offered).map(([name, version]) => `${name} v${version}`);
console.log(`Wrote src/modules.js from ${summary.join(", ")}`);
