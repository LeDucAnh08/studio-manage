import assert from 'node:assert/strict';

// Strict reader for the DBML subset used by this project.
export function readDbml(source) {
  const masked = source.replace(/'(?:[^'\\]|\\.)*'|\/\/[^\n]*/g, (s) => s.replace(/[^\r\n]/g, ' '));
  function bodyAt(text, start) {
    let depth = 1;
    let end = start;
    while (depth && end < text.length) {
      if (text[end] === '{') depth++;
      if (text[end] === '}') depth--;
      end++;
    }
    assert.equal(depth, 0, 'Unclosed DBML block');
    return { body: text.slice(start, end - 1), end };
  }

  const tables = new Map();
  for (const match of masked.matchAll(/^Table (\w+)\s*\{/gm)) {
    let { body } = bodyAt(masked, match.index + match[0].length);
    let rawBody = bodyAt(source, match.index + match[0].length).body;
    const indexStart = /\bindexes\s*\{/.exec(body);
    let indexBody = '';
    if (indexStart) {
      const parsed = bodyAt(body, indexStart.index + indexStart[0].length);
      indexBody = parsed.body;
      body = body.slice(0, indexStart.index) + body.slice(parsed.end);
      rawBody = rawBody.slice(0, indexStart.index) + rawBody.slice(parsed.end);
    }
    const fields = [];
    const indexes = [];
    const rawLines = rawBody.split(/\r?\n/);
    let lineNumber = -1;
    const unique = [];
    for (const line of body.split(/\r?\n/)) {
      lineNumber++;
      const field = /^\s*(\w+)\s+(\w+(?:\([^)]*\))?)(?:\s*\[([^\]]*)\])?\s*$/.exec(line);
      if (!field) {
        assert.ok(!line.trim() || /^\s*Note\s*:/.test(line), `Unparsed field: ${line.trim()}`);
        continue;
      }
      const [, name, type, settings = ''] = field;
      const pk = /\bpk\b/.test(settings);
      const isUnique = /\bunique\b/.test(settings);
      assert.ok(!fields.some((f) => f.name === name), `Duplicate ${match[1]}.${name}`);
      const rawSettings = rawLines[lineNumber].match(/\[([\s\S]*)\]/)?.[1] || '';
      const defaultValue = /(?:^|,)\s*default:\s*('(?:[^'\\]|\\.)*'|true|false|-?\d+(?:\.\d+)?)/.exec(rawSettings)?.[1];
      fields.push({ name, type, pk, increment: /\bincrement\b/.test(settings), defaultValue, nullable: !pk && !/\bnot null\b/.test(settings), unique: isUnique, fk: false });
      if (pk || isUnique) unique.push([name]);
    }
    for (const line of indexBody.split(/\r?\n/).filter((s) => s.trim())) {
      const index = /^\s*(\([^)]*\)|\w+)(?:\s*\[([^\]]*)\])?\s*$/.exec(line);
      assert.ok(index, `Unparsed index in ${match[1]}: ${line}`);
      const names = index[1].replace(/[()]/g, '').split(',').map((s) => s.trim());
      assert.ok(names.every((n) => fields.some((f) => f.name === n)), `Index references missing column in ${match[1]}`);
      indexes.push({ names, primary: /\bpk\b/.test(index[2] || ''), unique: /\bunique\b/.test(index[2] || '') });
      if (/\b(pk|unique)\b/.test(index[2] || '')) unique.push(names);
      if (/\bpk\b/.test(index[2] || '')) for (const name of names) Object.assign(fields.find((f) => f.name === name), { pk: true, nullable: false });
    }
    assert.ok(unique.length, `No key in ${match[1]}`);
    assert.ok(!tables.has(match[1]), `Duplicate table ${match[1]}`);
    tables.set(match[1], { name: match[1], fields, unique, indexes });
  }
  assert.equal(tables.size, [...masked.matchAll(/^Table /gm)].length);
  assert.equal(tables.size, Number(/Note: '(\d+) bảng/.exec(source)[1]), 'DBML table-count note is stale');

  const groups = [];
  for (const match of masked.matchAll(/^TableGroup (\w+)\s*\{/gm)) {
    const names = bodyAt(masked, match.index + match[0].length).body.match(/\w+/g) || [];
    for (const name of names) assert.ok(tables.has(name), `Missing group member ${name}`);
    groups.push({ name: match[1], names });
  }
  const members = groups.flatMap((g) => g.names);
  assert.equal(new Set(members).size, tables.size, 'Not all tables are grouped');
  assert.equal(members.length, tables.size, 'A table is grouped twice');
  const references = [];
  for (const match of masked.matchAll(/^Ref:\s*(\w+)\.(\([^)]*\)|\w+)\s*([>\-])\s*(\w+)\.(\([^)]*\)|\w+)\s*$/gm)) {
    const split = (s) => s.replace(/[()]/g, '').split(',').map((s) => s.trim());
    const [, left, leftKeys, operator, right, rightKeys] = match;
    const [child, childKeys, parent, parentKeys] = operator === '>'
      ? [left, split(leftKeys), right, split(rightKeys)]
      : [right, split(rightKeys), left, split(leftKeys)];
    assert.ok(tables.has(child) && tables.has(parent));
    assert.equal(childKeys.length, parentKeys.length);
    const fields = childKeys.map((n) => tables.get(child).fields.find((f) => f.name === n));
    for (let i = 0; i < childKeys.length; i++) {
      const target = tables.get(parent).fields.find((f) => f.name === parentKeys[i]);
      assert.ok(fields[i] && target, `Invalid FK: ${child} -> ${parent}`);
      assert.equal(fields[i].type, target.type, `FK type mismatch: ${child}.${childKeys[i]}`);
      fields[i].fk = true;
    }
    assert.ok(tables.get(parent).unique.some((key) => JSON.stringify(key) === JSON.stringify(parentKeys)), `Non-unique FK target: ${parent}`);
    const atMostOneChild = tables.get(child).unique.some((key) => key.every((k) => childKeys.includes(k)));
    if (operator === '-') assert.ok(atMostOneChild, `Non-unique 1:1 child: ${child}`);
    references.push({ child, childKeys, parent, parentKeys, parentMultiplicity: fields.some((f) => f.nullable) ? '0..1' : '1', childMultiplicity: atMostOneChild ? '0..1' : '0..*' });
  }
  assert.equal(references.length, [...masked.matchAll(/^Ref:/gm)].length, 'An FK was not parsed');
  const enumMatch = /Enum service_type\s*\{/.exec(masked);
  const enumValues = bodyAt(masked, enumMatch.index + enumMatch[0].length).body.match(/\w+/g);
  assert.deepEqual(enumValues, ['yearbook', 'concept', 'rental']);
  return { tables, groups, references, enumValues };
}
