// Writes src/modules.js. It lists the public functions, constants, types and
// variants of each module that Exercism's Gleam test runner makes available,
// for completion after `list.` and similar.
//
// Usage: node scripts/generate-modules.js <gleam-test-runner checkout>/packages
//
// The packages directory of the test runner holds the gleam.toml and
// manifest.toml that every exercise uses, so the list matches the package
// versions that students get.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const packagesDir = process.argv[2];
if (!packagesDir) {
  console.error("Usage: node scripts/generate-modules.js <gleam-test-runner checkout>/packages");
  process.exit(1);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "codemirror-lang-gleam-"));

// Gleam's output is shown only if the command fails, because building the
// packages prints many warnings.
function gleam(cwd, ...args) {
  try {
    execFileSync("gleam", args, { cwd, stdio: "pipe" });
  } catch (error) {
    process.stderr.write(error.stderr);
    throw error;
  }
}

function exportJson(cwd, what) {
  const out = path.join(tmp, `${path.basename(cwd)}-${what}.json`);
  gleam(cwd, "export", what, "--out", out);
  return JSON.parse(fs.readFileSync(out, "utf8"));
}

function gleamFiles(dir, root = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return gleamFiles(file, root);
    return entry.name.endsWith(".gleam") ? [path.relative(root, file).replace(/\.gleam$/, "")] : [];
  });
}

// Download the test runner's packages, at the versions in its manifest.
const runnerDir = path.join(tmp, "runner");
fs.mkdirSync(path.join(runnerDir, "src"), { recursive: true });
for (const file of ["gleam.toml", "manifest.toml"]) {
  fs.copyFileSync(path.join(packagesDir, file), path.join(runnerDir, file));
}
gleam(runnerDir, "deps", "download");
const runner = exportJson(runnerDir, "package-information")["gleam.toml"];
const downloaded = path.join(runnerDir, "build", "packages");

// `gleam export package-interface` describes only the project it runs in,
// so all the packages' modules go into one project, which is then exported.
// A Hex package also holds the Erlang compiled from each Gleam module, as
// `gleam@list.erl` for `gleam/list.gleam`. The script removes these files,
// because the build stops if it finds them next to the Gleam modules.
const allDir = path.join(tmp, "all");
fs.mkdirSync(path.join(allDir, "src"), { recursive: true });
fs.writeFileSync(path.join(allDir, "gleam.toml"), 'name = "all"\nversion = "1.0.0"\n');

const packages = {};
for (const entry of fs.readdirSync(downloaded, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const dir = path.join(downloaded, entry.name);
  const info = exportJson(dir, "package-information")["gleam.toml"];
  const modules = gleamFiles(path.join(dir, "src"));
  packages[info.name] = { info, modules };

  fs.cpSync(path.join(dir, "src"), path.join(allDir, "src"), { recursive: true });
  for (const module of modules) {
    fs.rmSync(path.join(allDir, "src", `${module.replace(/\//g, "@")}.erl`), { force: true });
  }
}
for (const file of fs.readdirSync(path.join(allDir, "src"))) {
  if (file.endsWith(".app.src")) fs.rmSync(path.join(allDir, "src", file));
}
const modulesInterface = exportJson(allDir, "package-interface").modules;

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

// A package's gleam.toml can list its internal modules. If it doesn't,
// they are the ones under `<package>/internal/`.
function isInternal(module, info) {
  const patterns = info.internal_modules ?? [`${info.name}/internal/*`];
  return patterns.some((pattern) => {
    const regexp = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
    return new RegExp(`^${regexp}$`).test(module);
  });
}

// Students debug with exercism/test_runner's `debug`, because the test
// runner shows what it prints next to the test's result. It comes from a
// dev dependency, so only the members listed here are offered from those.
const devDependencyMembers = { "exercism/test_runner": ["debug"] };

// These members are left out, because Exercism has its own version.
const hiddenMembers = { "gleam/io": ["debug"] };

const versions = {};
const modules = {};
for (const name of Object.keys(runner.dependencies).sort()) {
  const { info, modules: names } = packages[name];
  versions[name] = info.version;
  for (const module of names) {
    if (isInternal(module, info)) continue;
    const hidden = hiddenMembers[module] ?? [];
    modules[module] = moduleMembers(module, modulesInterface[module]).filter(([label]) => !hidden.includes(label));
  }
}
for (const name of Object.keys(runner["dev-dependencies"]).sort()) {
  const { info, modules: names } = packages[name];
  for (const module of names.filter((module) => devDependencyMembers[module])) {
    versions[name] = info.version;
    const offered = devDependencyMembers[module];
    modules[module] = moduleMembers(module, modulesInterface[module]).filter(([label]) => offered.includes(label));
  }
}

const lines = [
  "// This file is generated by scripts/generate-modules.js. Don't edit it by hand.",
  "// Each entry is [name, kind, signature].",
  `export const packageVersions = ${JSON.stringify(versions, null, 2)};`,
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
fs.rmSync(tmp, { recursive: true });

const summary = Object.entries(versions).map(([name, version]) => `${name} v${version}`);
console.log(`Wrote src/modules.js from ${summary.join(", ")}`);
