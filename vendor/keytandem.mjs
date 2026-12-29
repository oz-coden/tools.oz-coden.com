// Generated from https://github.com/oz-coden/KeyTandem/tree/125cbd196525646dbf53be57f975fcb3a5a15e40/packages/core

// src/formats.ts
import { parseTree } from "jsonc-parser";
import { isMap, isSeq, isScalar, parseDocument, LineCounter } from "yaml";
import { Properties, PropertiesNodeType } from "properties-file/parser";
import { parseTOML, ParseError as TomlError } from "toml-eslint-parser";

// src/model.ts
function scalar(value) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value) && (!Number.isInteger(value) || Number.isSafeInteger(value)))
    return value;
  throw new Error("Unsupported scalar or unsafe number");
}
function put(map, key, value, location) {
  if (map.has(key)) throw new Error("Duplicate key at " + location);
  map.set(key, value);
}
function kind(value) {
  if (value === null) return "null";
  if (value instanceof Map) return "mapping";
  if (Array.isArray(value)) return "array";
  return typeof value;
}
function equal(a, b) {
  if (a instanceof Map && b instanceof Map) {
    return a.size === b.size && [...a].every(([k, v]) => b.has(k) && equal(v, b.get(k)));
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => equal(v, b[i]));
  }
  return Object.is(a, b);
}
function decimal(text) {
  const [mantissa, exponent = "0"] = text.replaceAll("_", "").toLowerCase().split("e");
  const [whole, fraction = ""] = mantissa.replace(/^[+-]/, "").split(".");
  const digits = (whole + fraction).replace(/^0+/, "");
  if (!digits) return "0";
  let end2 = digits.length;
  while (digits[end2 - 1] === "0") end2--;
  const significant = digits.slice(0, end2);
  return significant + "e" + (Number(exponent) - fraction.length + digits.length - significant.length);
}
function checkedScalar(value, raw) {
  const result = scalar(value);
  if (typeof result === "number" && raw && !/^[+-]?0[xob]/i.test(raw) && decimal(raw) !== decimal(String(result)))
    throw new Error("Decimal precision would be lost");
  return result;
}

// src/formats.ts
function json(text) {
  const errors = [];
  const root = parseTree(text, errors, { disallowComments: true, allowTrailingComma: false });
  function position(offset) {
    const lines = text.slice(0, offset).split(/\r\n?|\n/);
    return lines.length + ":" + (lines.at(-1).length + 1);
  }
  if (!root || errors.length) throw new Error("Invalid JSON at " + position(errors[0]?.offset ?? 0));
  function visit(n) {
    if (n.type === "array") return (n.children ?? []).map(visit);
    if (n.type !== "object")
      return checkedScalar(n.value, text.slice(n.offset, n.offset + n.length));
    const map = /* @__PURE__ */ new Map();
    for (const entry of n.children ?? []) {
      const [key, value] = entry.children;
      if (map.has(key.value)) throw new Error("Duplicate JSON key at " + position(entry.offset));
      map.set(key.value, visit(value));
    }
    return map;
  }
  return visit(root);
}
function yaml(text) {
  const lines = new LineCounter();
  const doc = parseDocument(text, { lineCounter: lines, prettyErrors: false, uniqueKeys: false });
  function position(offset) {
    const { line, col } = lines.linePos(offset);
    return line + ":" + col;
  }
  const issue = doc.errors[0] ?? doc.warnings[0];
  if (issue) throw new Error("YAML " + issue.code + " at " + position(issue.pos[0]));
  function visit(n) {
    if (n == null) return null;
    if (isScalar(n)) return checkedScalar(n.value, n.source);
    if (isSeq(n)) return n.items.map(visit);
    if (!isMap(n)) throw new Error("Unsupported YAML alias or node");
    const map = /* @__PURE__ */ new Map();
    for (const { key, value } of n.items) {
      if (!isScalar(key) || typeof key.value !== "string")
        throw new Error("Expected a YAML string key");
      put(map, key.value, visit(value), position(key.range?.[0] ?? 0));
    }
    return map;
  }
  return visit(doc.contents);
}
function properties(text) {
  let doc;
  try {
    doc = new Properties(text);
  } catch {
    throw new Error("Invalid Properties input or escape sequence");
  }
  const map = /* @__PURE__ */ new Map();
  for (const n of doc.nodes) {
    if (n.type === PropertiesNodeType.PROPERTY)
      put(map, n.key, n.value, "line " + n.startingLineNumber);
  }
  return map;
}
function toml(text) {
  let doc;
  try {
    doc = parseTOML(text, { tomlVersion: "1.1" });
  } catch (e) {
    if (e instanceof TomlError)
      throw new Error("Invalid TOML at " + e.lineNumber + ":" + (e.column + 1));
    throw new Error("Invalid TOML input");
  }
  function table(root2, path) {
    let current = root2;
    for (const key of path) {
      if (typeof key !== "string") throw new Error("TOML array tables are unsupported");
      if (!current.has(key)) current.set(key, /* @__PURE__ */ new Map());
      const next = current.get(key);
      if (!(next instanceof Map)) throw new Error("Conflicting TOML path");
      current = next;
    }
    return current;
  }
  function read(value) {
    if (value.type === "TOMLArray") return value.elements.map(read);
    if (value.type === "TOMLInlineTable") {
      const map = /* @__PURE__ */ new Map();
      for (const entry of value.body) insert(map, entry);
      return map;
    }
    if (value.value instanceof Date) throw new Error("TOML dates and times are unsupported");
    const raw = text.slice(...value.range);
    if (value.kind === "integer" && value.value === 0 && raw === "-0") return -0;
    return checkedScalar(value.value, raw);
  }
  function insert(root2, entry) {
    const path = entry.key.keys.map((k) => k.type === "TOMLBare" ? k.name : k.value);
    const key = path.pop();
    put(table(root2, path), key, read(entry.value), "line " + entry.loc.start.line);
  }
  const root = /* @__PURE__ */ new Map();
  for (const entry of doc.body[0].body) {
    if (entry.type === "TOMLKeyValue") insert(root, entry);
    else {
      const target = table(root, entry.resolvedKey);
      for (const item of entry.body) insert(target, item);
    }
  }
  return root;
}
var readers = { json, yaml, toml, properties };
function parse(text, format) {
  if (!Object.hasOwn(readers, format)) throw new Error("Unknown input format");
  const value = readers[format](text.replace(/^\uFEFF/, ""));
  if (!(value instanceof Map)) throw new Error("Expected a mapping at the document root");
  return value;
}

// src/check.ts
var presets = {
  translation: {
    missing: "error",
    extra: "info",
    type: "warn",
    changed: "off",
    empty: "warn",
    identical: "off",
    placeholders: "warn"
  },
  config: {
    missing: "error",
    extra: "info",
    type: "warn",
    changed: "info",
    empty: "off",
    identical: "off",
    placeholders: "off"
  }
};
var levels = ["error", "warn", "info", "off"];
function align(left, right) {
  const rows = [];
  function walk(a, b, path) {
    const common = [], single = [];
    for (const k of a.keys()) (b.has(k) ? common : single).push(k);
    for (const k of b.keys()) if (!a.has(k)) single.push(k);
    for (const key of common.concat(single)) {
      const x = a.get(key), y = b.get(key), next = [...path, key];
      if ((x instanceof Map || y instanceof Map) && (x === void 0 || x instanceof Map) && (y === void 0 || y instanceof Map)) {
        if (x?.size || y?.size) {
          walk(x ?? /* @__PURE__ */ new Map(), y ?? /* @__PURE__ */ new Map(), next);
          continue;
        }
      }
      rows.push({ path: next, left: x, right: y });
    }
  }
  walk(left, right, []);
  return rows;
}
function tokens(text) {
  const pattern = /\{[a-zA-Z_][a-zA-Z_0-9]*\}/g;
  if (text.includes("${") || /[{}]/.test(text.replace(pattern, ""))) return null;
  return (text.match(pattern) ?? []).sort().join("|");
}
function check(rows, rules = presets.translation, reference = "left") {
  const result = [];
  for (const row of rows) {
    let report2 = function(rule) {
      const level = rules[rule];
      if (level !== "off") result.push({ path: row.path, rule, level });
    };
    var report = report2;
    const a = row[reference], b = row[reference === "left" ? "right" : "left"];
    if (a === void 0) report2("extra");
    else if (b === void 0) report2("missing");
    else if (kind(a) !== kind(b)) report2("type");
    else {
      if (rules.changed !== "off" && !equal(a, b)) report2("changed");
      if (typeof a !== "string" || typeof b !== "string") continue;
      if (b === "") {
        report2("empty");
        continue;
      }
      if (a === b) report2("identical");
      if (rules.placeholders === "off") continue;
      const x = tokens(a), y = tokens(b);
      if (x === null || y === null)
        result.push({ path: row.path, rule: "unchecked", level: "info" });
      else if (x !== y) report2("placeholders");
    }
  }
  return result;
}

// src/edit/json.ts
import { parseTree as parseTree2 } from "jsonc-parser";

// src/edit/text.ts
function splice(text, start, end2, replacement) {
  return text.slice(0, start) + replacement + text.slice(end2);
}
function eol(text) {
  return text.match(/\r\n?|\n/)?.[0] ?? "\n";
}
function indentAt(text, offset) {
  const start = Math.max(text.lastIndexOf("\n", offset - 1), text.lastIndexOf("\r", offset - 1)) + 1;
  return text.slice(start, offset).match(/^[ \t]*/)[0];
}
function addLine(text, offset, content) {
  const nl = eol(text);
  const lead = offset > 0 && !/[\r\n]/.test(text[offset - 1]) ? nl : "";
  const tail = offset < text.length || /[\r\n]$/.test(text) ? nl : "";
  return splice(text, offset, offset, lead + content + tail);
}
function endOfLine(text, offset) {
  const match = /\r\n?|\n/g;
  match.lastIndex = offset;
  return match.exec(text) ? match.lastIndex : text.length;
}
function literal(value) {
  return Object.is(value, -0) ? "-0" : JSON.stringify(value);
}

// src/edit/json.ts
function end(n) {
  return n.offset + n.length;
}
function json2(text, path, value) {
  let node = parseTree2(text);
  for (const [i, key] of path.entries()) {
    const entries = node.children ?? [];
    const field = entries.find((p) => p.children[0].value === key);
    if (field) {
      node = field.children[1];
      continue;
    }
    const last = entries.at(-1);
    const first = entries[0];
    const inside = text.slice(node.offset + 1, end(node) - 1);
    const multiline = /[\r\n]/.test(inside);
    const base = indentAt(text, node.offset);
    const indent = first ? indentAt(text, first.offset) : base + "  ";
    const step = indent.slice(base.length) || "  ";
    const nl = eol(inside || text);
    const colon = last ? text.slice(end(last.children[0]), last.children[1].offset) : ": ";
    let encoded = literal(value);
    for (let j = path.length - 1; j > i; j--) {
      const padding = indent + step.repeat(j - i - 1);
      const child = literal(path[j]) + colon + encoded;
      encoded = multiline ? "{" + nl + padding + step + child + nl + padding + "}" : "{" + child + "}";
    }
    const gap = multiline ? nl + indent : colon === ":" ? "" : " ";
    const insert = literal(key) + colon + encoded;
    if (last) return splice(text, end(last), end(last), "," + gap + insert);
    return splice(text, node.offset + 1, node.offset + 1, (multiline ? gap : "") + insert);
  }
  return splice(text, node.offset, end(node), literal(value));
}

// src/edit/yaml.ts
import { isMap as isMap2, isScalar as isScalar2, parseDocument as parseDocument2 } from "yaml";
function encode(value, style) {
  if (typeof value !== "string") return literal(value);
  if (style === "QUOTE_SINGLE" && !/[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(value))
    return "'" + value.replaceAll("'", "''") + "'";
  if (style !== "QUOTE_DOUBLE" && /^[\p{L}_][\p{L}\p{N}._ -]*$/u.test(value)) {
    const probe = parseDocument2(value);
    if (!probe.errors.length && isScalar2(probe.contents) && probe.contents.value === value)
      return value;
  }
  return literal(value);
}
function yaml2(text, path, value) {
  let node = parseDocument2(text, { uniqueKeys: false }).contents;
  let step = "  ";
  for (const [i, key] of path.entries()) {
    if (!isMap2(node) || !node.range) throw new Error("Unsupported YAML parent");
    const child = node.get(key, true);
    if (child !== void 0) {
      if (isMap2(child) && child.range) {
        const width = indentAt(text, child.range[0]).length - indentAt(text, node.range[0]).length;
        if (width > 0) step = " ".repeat(width);
      }
      node = child;
      continue;
    }
    const [start2, end3] = node.range;
    const keys = path.slice(i).map((k) => encode(k));
    if (node.flow) {
      const body = text.slice(start2 + 1, end3 - 1);
      if (/[\r\n]/.test(body)) throw new Error("Cannot extend a multiline YAML flow mapping");
      let entry = encode(value);
      for (let j = keys.length - 1; j >= 0; j--) {
        entry = keys[j] + ": " + entry;
        if (j) entry = "{" + entry + "}";
      }
      const pos = start2 + 1 + body.trimEnd().length;
      const separator = !node.items.length ? "" : body.trimEnd().endsWith(",") ? " " : ", ";
      return splice(text, pos, pos, separator + entry);
    }
    const indent = indentAt(text, start2);
    const insert = keys.map((k, j) => indent + step.repeat(j) + k + ":").join(eol(text)) + " " + encode(value);
    return addLine(text, end3, insert);
  }
  if (!isScalar2(node) || !node.range) throw new Error("Unsupported YAML value");
  const [start, end2] = node.range;
  if (node.type === "BLOCK_LITERAL" || node.type === "BLOCK_FOLDED") {
    const block = text.slice(start, end2);
    const comment = block.split(/\r?\n/, 1)[0].match(/[ \t]+#.*$/)?.[0] ?? "";
    const last = block.match(/(?:\r?\n)+$/)?.[0] ?? "";
    return splice(text, start, end2, literal(value) + comment + last);
  }
  return splice(text, start, end2, encode(value, node.type));
}

// src/edit/toml.ts
import { parseTOML as parseTOML2 } from "toml-eslint-parser";
function encodeToml(value) {
  if (Object.is(value, -0)) return "-0.0";
  return literal(value).replaceAll("\x7F", "\\u007F");
}
function encodeTomlKey(key) {
  return /^[\w-]+$/.test(key) ? key : encodeToml(key);
}
function startsWith(path, prefix) {
  return prefix.every((key, i) => key === path[i]);
}
function toml2(text, path, value) {
  if (value === null) throw new Error("TOML has no null value");
  const doc = parseTOML2(text, { tomlVersion: "1.1" });
  let depth = 0;
  let offset = 0;
  let indent = "";
  for (const node of doc.body[0].body) {
    let entries;
    if (node.type === "TOMLTable") {
      if (!startsWith(path, node.resolvedKey) || node.resolvedKey.length <= depth) continue;
      depth = node.resolvedKey.length;
      entries = node.body;
    } else {
      if (depth > 0) continue;
      entries = [node];
    }
    offset = endOfLine(text, node.range[1]);
    const last = entries.at(-1);
    indent = last ? indentAt(text, last.range[0]) : "";
    const relative = path.slice(depth);
    for (const entry of entries) {
      const keys = entry.key.keys.map((k) => k.type === "TOMLBare" ? k.name : k.value);
      if (!startsWith(relative, keys)) continue;
      const n = entry.value;
      if (n.type !== "TOMLValue") throw new Error("Cannot edit inside a TOML inline table or array");
      let replacement = encodeToml(value);
      if (n.kind === "string" && n.style === "literal" && typeof value === "string" && !/['\x00-\x1f\x7f]/.test(value)) {
        replacement = "'" + value + "'";
      }
      if (n.kind === "float" && typeof value === "number" && Number.isInteger(value) && !Object.is(value, -0))
        replacement += ".0";
      if (n.kind === "integer" && typeof value === "number" && (!Number.isInteger(value) || Object.is(value, -0)))
        throw new Error("Expected a TOML integer");
      return splice(text, n.range[0], n.range[1], replacement);
    }
  }
  const key = path.slice(depth).map(encodeTomlKey).join(".");
  return addLine(text, offset, indent + key + " = " + encodeToml(value));
}

// src/edit/properties.ts
import { Properties as Properties2, PropertiesNodeType as PropertiesNodeType2 } from "properties-file/parser";
function escapeProperty(input, key = false) {
  let out = "";
  for (const c of input) {
    if (c === "\\" || key && " #!:=".includes(c) || !out && c === " ") out += "\\" + c;
    else if (c === "\n") out += "\\n";
    else if (c === "\r") out += "\\r";
    else if (c === "	") out += "\\t";
    else if (c === "\f") out += "\\f";
    else if (c < " ") out += "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0");
    else out += c;
  }
  return out;
}
function properties2(text, path, value) {
  if (path.length !== 1 || typeof value !== "string")
    throw new Error("Properties requires a flat key and string value");
  const key = path[0];
  for (const n of new Properties2(text).nodes) {
    if (n.type !== PropertiesNodeType2.PROPERTY || n.key !== key) continue;
    const starts = [0];
    for (const m of text.matchAll(/\r\n?|\n/g)) starts.push(m.index + m[0].length);
    const start = starts[n.startingLineNumber - 1];
    const end2 = starts[n.endingLineNumber - 1] + n.rawLines.at(-1).length;
    const separator = n.separatorLeading + (n.separatorChar ?? "") + n.separatorTrailing;
    const prefix = n.leadingWhitespace + n.escapedKey + separator;
    if (!n.rawLines[0].startsWith(prefix))
      throw new Error("Cannot edit a continued Properties key");
    return splice(text, start + prefix.length, end2, (separator ? "" : "=") + escapeProperty(value));
  }
  return addLine(text, text.length, escapeProperty(key, true) + "=" + escapeProperty(value));
}

// src/edit/index.ts
var writers = { json: json2, yaml: yaml2, toml: toml2, properties: properties2 };
function setValue(source, format, path, value) {
  if (!Array.isArray(path) || !path.length || path.some((k) => typeof k !== "string"))
    throw new Error("Expected a non-empty path of string keys");
  scalar(value);
  const invalid = /[\uD800-\uDFFF]/u;
  if (path.some((k) => invalid.test(k)) || typeof value === "string" && invalid.test(value))
    throw new Error("Invalid Unicode in edit");
  const expected = parse(source, format);
  let parent = expected;
  for (const key2 of path.slice(0, -1)) {
    if (!parent.has(key2)) parent.set(key2, /* @__PURE__ */ new Map());
    const next = parent.get(key2);
    if (!(next instanceof Map)) throw new Error("Cannot add a key under a scalar or array");
    parent = next;
  }
  const key = path.at(-1);
  const before = parent.get(key);
  if (before !== void 0) {
    if (kind(before) !== kind(value)) throw new Error("Cannot change the type of an existing value");
    if (Object.is(before, value)) return source;
  }
  parent.set(key, value);
  const bom = source.startsWith("\uFEFF") ? "\uFEFF" : "";
  const output = bom + writers[format](source.slice(bom.length), path, value);
  if (!equal(expected, parse(output, format))) throw new Error("Edit failed verification");
  return output;
}

// src/convert.ts
import { stringify } from "yaml";
function fail(path, reason) {
  throw new Error(reason + " at " + JSON.stringify(path));
}
function json3(value, indent = "") {
  if (value instanceof Map || Array.isArray(value)) {
    const child = indent + "  ";
    const [open, close, lines] = value instanceof Map ? ["{", "}", Array.from(value, ([k, v]) => literal(k) + ": " + json3(v, child))] : ["[", "]", value.map((v) => json3(v, child))];
    if (!lines.length) return open + close;
    return open + "\n" + child + lines.join(",\n" + child) + "\n" + indent + close;
  }
  return literal(value);
}
function properties3(data) {
  let output = "";
  for (const [key, value] of data) {
    if (typeof value !== "string") fail([key], "Properties requires flat string values");
    output += escapeProperty(key, true) + "=" + escapeProperty(value) + "\n";
  }
  return output;
}
function tomlInline(value, path) {
  if (value === null) fail(path, "TOML cannot represent null");
  if (value instanceof Map) {
    return "{" + Array.from(value, ([k, v]) => encodeTomlKey(k) + " = " + tomlInline(v, [...path, k])).join(
      ", "
    ) + "}";
  }
  if (Array.isArray(value))
    return "[" + value.map((v, i) => tomlInline(v, [...path, i])).join(", ") + "]";
  return encodeToml(value);
}
function toml3(data) {
  const sections = [];
  function table(map, path) {
    const lines = path.length ? ["[" + path.map(encodeTomlKey).join(".") + "]"] : [];
    for (const [key, v] of map)
      if (!(v instanceof Map)) {
        lines.push(encodeTomlKey(key) + " = " + tomlInline(v, [...path, key]));
      }
    if (lines.length) sections.push(lines.join("\n"));
    for (const [k, v] of map) if (v instanceof Map) table(v, [...path, k]);
  }
  table(data, []);
  return sections.length ? sections.join("\n\n") + "\n" : "";
}
function convert(source, from, to) {
  const data = parse(source, from);
  if (from === to) return source;
  let output;
  switch (to) {
    case "json":
      output = json3(data) + "\n";
      break;
    case "yaml":
      output = stringify(data, { lineWidth: 0, defaultStringType: "QUOTE_DOUBLE" });
      break;
    case "toml":
      output = toml3(data);
      break;
    case "properties":
      output = properties3(data);
      break;
    default:
      throw new Error("Unknown output format");
  }
  if (/[\uD800-\uDFFF]/u.test(output) || !equal(data, parse(output, to)))
    throw new Error("Conversion failed verification");
  return output;
}
export {
  align,
  check,
  checkedScalar,
  convert,
  levels,
  parse,
  presets,
  setValue
};
