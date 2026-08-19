// Minimal YAML-subset parser for Domain Pack / Knowledge Source manifests.
// Supports the exact manifest shapes used in HealthOS (nested maps, scalars, quoted strings,
// booleans, nulls, string arrays). NOT a general YAML implementation.
// Zero dependencies.

export type YamlValue = string | number | boolean | null | YamlValue[] | { [key: string]: YamlValue };

interface Frame {
  indent: number;
  map: Record<string, YamlValue>; // active map to write into
  lastKey?: string; // last `key:` with empty value, for list attachment
  list?: YamlValue[]; // when a list entry's nested map is active
}

export function parseYamlSubset(text: string): Record<string, YamlValue> {
  const root: Record<string, YamlValue> = {};
  const stack: Frame[] = [{ indent: -1, map: root }];

  for (const raw of text.split(/\r?\n/)) {
    if (raw.trim() === "" || raw.trim().startsWith("#")) continue;
    const indent = raw.match(/^\s*/)![0].replace(/\t/g, "  ").length;
    const content = raw.trim();

    if (content.startsWith("- ")) {
      while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
      const frame = stack[stack.length - 1];
      let arr: YamlValue[];
      if (frame.list) {
        arr = frame.list;
      } else {
        const key = frame.lastKey;
        if (!key) continue;
        const existing = frame.map[key];
        arr = Array.isArray(existing) ? existing : [];
        frame.map[key] = arr;
      }
      const value = parseScalar(content.slice(2).trim());
      arr.push(value);
      continue;
    }

    const colon = content.indexOf(":");
    if (colon <= 0) continue;
    const key = content.slice(0, colon).trim().replace(/^["']|["']$/g, "");
    const rest = content.slice(colon + 1).trim();

    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
    const frame = stack[stack.length - 1];

    if (rest === "") {
      const nested: Record<string, YamlValue> = {};
      frame.map[key] = nested;
      frame.lastKey = key;
      stack.push({ indent, map: nested });
    } else {
      frame.map[key] = parseScalar(rest);
      frame.lastKey = undefined;
    }
  }
  return root;
}

function parseScalar(raw: string): YamlValue {
  const v = raw.trim();
  if (v === "null" || v === "~" || v === "") return null;
  if (v === "true" || v === "false") return v === "true";
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  const m = v.match(/^"(.*)"$/s) ?? v.match(/^'(.*)'$/s);
  if (m) return m[1];
  return v;
}
