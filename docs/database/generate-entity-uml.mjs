import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

// This reader intentionally handles the DBML constructs used by this project.
// Fail on unparsed declarations instead of silently omitting an entity or FK.
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const output = path.join(here, 'uml');
const source = fs.readFileSync(path.join(here, 'studio-mysql.dbml'), 'utf8');
const masked = source.replace(/'(?:[^'\\]|\\.)*'|\/\/[^\n]*/g, (s) => s.replace(/[^\r\n]/g, ' '));
const excludedGroup = 'he_thong_va_chuyen_doi';
const labels = {
  tai_khoan_va_lop: ['01-accounts-classes', 'Tài khoản, lớp và học sinh', '#24435B'],
  danh_muc_va_ho_so_tho: ['02-catalog-portfolio', 'Danh mục và portfolio thợ', '#16605D'],
  don_hang: ['03-orders', 'Đơn hàng và các yêu cầu', '#51466B'],
  lich_va_tai_nguyen: ['04-schedules-resources', 'Lịch chụp và tài nguyên', '#52613A'],
  thanh_toan_va_tai_chinh: ['05-payments-finance', 'Thanh toán và tài chính', '#77502F'],
  album_va_ban_giao: ['06-albums-delivery', 'Album, bàn giao và chỉnh sửa', '#3C526F'],
};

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
  const indexStart = /\bindexes\s*\{/.exec(body);
  let indexBody = '';
  if (indexStart) {
    const parsed = bodyAt(body, indexStart.index + indexStart[0].length);
    indexBody = parsed.body;
    body = body.slice(0, indexStart.index) + body.slice(parsed.end);
  }
  const fields = [];
  const unique = [];
  for (const line of body.split(/\r?\n/)) {
    const field = /^\s*(\w+)\s+(\w+(?:\([^)]*\))?)(?:\s*\[([^\]]*)\])?\s*$/.exec(line);
    if (!field) {
      assert.ok(!line.trim() || /^\s*Note\s*:/.test(line), `Unparsed field: ${line.trim()}`);
      continue;
    }
    const [, name, type, settings = ''] = field;
    const pk = /\bpk\b/.test(settings);
    const isUnique = /\bunique\b/.test(settings);
    assert.ok(!fields.some((f) => f.name === name), `Duplicate ${match[1]}.${name}`);
    fields.push({ name, type, pk, nullable: !pk && !/\bnot null\b/.test(settings), unique: isUnique, fk: false });
    if (pk || isUnique) unique.push([name]);
  }
  for (const line of indexBody.split(/\r?\n/).filter((s) => s.trim())) {
    const index = /^\s*(\([^)]*\)|\w+)(?:\s*\[([^\]]*)\])?\s*$/.exec(line);
    assert.ok(index, `Unparsed index in ${match[1]}: ${line}`);
    const names = index[1].replace(/[()]/g, '').split(',').map((s) => s.trim());
    assert.ok(names.every((n) => fields.some((f) => f.name === n)), `Index references missing column in ${match[1]}`);
    if (/\b(pk|unique)\b/.test(index[2] || '')) unique.push(names);
    if (/\bpk\b/.test(index[2] || '')) for (const name of names) Object.assign(fields.find((f) => f.name === name), { pk: true, nullable: false });
  }
  assert.ok(unique.length, `No key in ${match[1]}`);
  assert.ok(!tables.has(match[1]), `Duplicate table ${match[1]}`);
  tables.set(match[1], { name: match[1], fields, unique });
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
const excluded = new Set(groups.find((g) => g.name === excludedGroup).names);
const included = new Set([...tables.keys()].filter((name) => !excluded.has(name)));
const visibleGroups = groups.filter((g) => g.name !== excludedGroup);
for (const group of visibleGroups) assert.ok(labels[group.name], `Missing group label: ${group.name}`);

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
const visibleReferences = references.filter((r) => included.has(r.child) && included.has(r.parent));
const enumMatch = /Enum service_type\s*\{/.exec(masked);
const enumValues = bodyAt(masked, enumMatch.index + enumMatch[0].length).body.match(/\w+/g);
assert.deepEqual(enumValues, ['yearbook', 'concept', 'rental']);
const groupFor = new Map(visibleGroups.flatMap((g) => g.names.map((n) => [n, g.name])));
const sha = crypto.createHash('sha256').update(source).digest('hex');

const overviewNames = new Set(['roles', 'users', 'orders', 'yearbook_orders', 'concept_orders', 'rental_orders', 'classYearbook', 'studentYearbook', 'yearbook_packages', 'concepts', 'costumes', 'costume_inventory', 'costume_reservations', 'schedules', 'order_crew', 'payment_requests', 'payments', 'sepay_receipts', 'albums', 'deliveries', 'photographer_profiles', 'photographer_profile_contents']);
assert.ok([...overviewNames].every((name) => included.has(name)));
const overviewFields = ['id', 'order_id', 'role_id', 'user_id', 'client_id', 'class_id', 'concept_id', 'costume_id', 'photographer_id', 'profile_id', 'published_content_id', 'request_id', 'service_type', 'status', 'state', 'name', 'username', 'title', 'price', 'price_per_member', 'amount', 'size', 'shirt_size', 'pants_size', 'quantity', 'start_at', 'end_at', 'version', 'revision'];
const seenPairs = new Set();
const overviewRefs = visibleReferences.filter((r) => {
  if (!overviewNames.has(r.child) || !overviewNames.has(r.parent)) return false;
  if (r.childKeys.some((k) => /(?:_by|actor_id)$/.test(k) || k === 'published_content_id')) return false;
  const pair = `${r.child}:${r.parent}`;
  if (seenPairs.has(pair)) return false;
  seenPairs.add(pair);
  return true;
});

const diagrams = [
  { id: 'studio-entities-overview', title: 'Tổng quan các thực thể chính', core: overviewNames, names: overviewNames, refs: overviewRefs, compact: true },
  ...visibleGroups.map((group) => {
    const core = new Set(group.names);
    const refs = visibleReferences.filter((r) => core.has(r.child));
    const names = new Set([...core, ...refs.map((r) => r.parent)]);
    return { id: labels[group.name][0], title: labels[group.name][1], core, names, refs, compact: false };
  }),
  { id: 'studio-entities', title: 'Toàn bộ lớp thực thể trong phạm vi UML', core: included, names: included, refs: visibleReferences, compact: false },
];
const moduleReferences = diagrams.slice(1, -1).flatMap((d) => d.refs);
assert.equal(moduleReferences.length, visibleReferences.length, 'Each FK must occur in exactly one detailed group');
assert.ok(diagrams.every((d) => [...d.names].every((n) => !excluded.has(n))), 'Excluded entity appears in UML');

function selectedFields(name, diagram) {
  const fields = tables.get(name).fields;
  if (!diagram.core.has(name)) {
    const used = diagram.refs.filter((r) => r.parent === name).flatMap((r) => r.parentKeys);
    return fields.filter((f) => f.pk || used.includes(f.name));
  }
  return diagram.compact ? fields.filter((f) => f.pk || overviewFields.includes(f.name)).slice(0, 8) : fields;
}
function attribute(field) {
  const tags = [field.pk && 'PK', field.fk && 'FK', field.unique && 'UK'].filter(Boolean);
  return `+ ${field.name} : ${field.type}${field.nullable ? ' [0..1]' : ''}${tags.length ? ` {${tags.join(', ')}}` : ''}`;
}
function keyRows(name, diagram) {
  if (diagram.compact || !diagram.core.has(name)) return [];
  return tables.get(name).unique.filter((keys) => keys.length > 1).map((keys) => `UK(${keys.join(', ')})`);
}
function plantUml(diagram) {
  const lines = ['@startuml', "' Generated from studio-mysql.dbml. Do not edit generated files.", `' Source SHA-256: ${sha}`, 'hide methods', 'hide circle', 'skinparam classAttributeIconSize 0', 'skinparam shadowing false', 'skinparam linetype polyline', 'skinparam defaultFontName Arial', 'skinparam classBackgroundColor #FFFFFF', 'skinparam classBorderColor #718096', 'skinparam ArrowColor #718096', diagram.compact ? 'top to bottom direction' : 'left to right direction', `title ${diagram.title}`, ''];
  if ([...diagram.names].some((name) => selectedFields(name, diagram).some((f) => f.type === 'service_type'))) {
    lines.push('enum "service_type" as E_service_type {', ...enumValues.map((v) => `  ${v}`), '}', '');
  }
  for (const name of diagram.names) {
    const core = diagram.core.has(name);
    lines.push(`class "${name}" as C_${name} <<${core ? 'entity' : 'reference'}>> {`);
    lines.push(...selectedFields(name, diagram).map((f) => `  ${attribute(f)}`));
    const keys = keyRows(name, diagram);
    if (keys.length) lines.push('  .. Khóa duy nhất ghép ..', ...keys.map((key) => `  UK : ${key.slice(3, -1).replaceAll(', ', ' + ')}`));
    lines.push('}', '');
  }
  for (const r of diagram.refs) lines.push(`C_${r.parent} "${r.parentMultiplicity}" -- "${r.childMultiplicity}" C_${r.child} : ${r.childKeys.join(' + ')}`);
  lines.push('', 'legend bottom left', `  ${diagram.core.size} lớp chính; ${diagram.refs.length} liên kết trong hình.`, '  PK: khóa chính; FK: khóa ngoại; UK: khóa duy nhất.', '  [0..1] cạnh thuộc tính: có thể NULL. Bội số cạnh đường nối: số đối tượng liên kết.', '  <<reference>>: chỉ lặp khóa của lớp ở nhóm khác để đọc quan hệ.', '  Liên kết là association; không suy ra kế thừa hoặc xóa cascade từ FK.', 'endlegend', '@enduml', '');
  return lines.join('\n');
}

const html = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const quote = (s) => JSON.stringify(s);
function dot(diagram) {
  const lines = ['digraph UML {', `graph [rankdir=${diagram.compact ? 'TB' : 'LR'}, bgcolor="white", pad="0.45", nodesep="0.50", ranksep="1.0", splines=polyline, outputorder=edgesfirst, fontname="Arial", fontsize=21, labelloc=t, labeljust=l];`, `label=${quote(diagram.title + '\n' + diagram.core.size + ' lớp chính · ' + diagram.refs.length + ' liên kết · MySQL đề xuất · 30/11/2026')};`, 'node [shape=plain, fontname="Arial", margin=0];', 'edge [dir=none, color="#8593A3", penwidth=1, fontname="Arial", fontsize=9, fontcolor="#405064", labeldistance=1.5, labelangle=25, labelfontsize=10];'];
  for (const name of diagram.names) {
    const core = diagram.core.has(name);
    const color = core ? labels[groupFor.get(name)][2] : '#E8EDF2';
    const textColor = core ? 'white' : '#405064';
    const fields = selectedFields(name, diagram);
    const rows = [
      `<TR><TD BGCOLOR="${color}" ALIGN="CENTER"><FONT FACE="Arial" COLOR="${textColor}" POINT-SIZE="10">«${core ? 'entity' : 'reference'}»</FONT><BR/><FONT FACE="Arial" COLOR="${textColor}" POINT-SIZE="14"><B>${html(name)}</B></FONT></TD></TR>`,
      ...fields.map((f) => `<TR><TD ALIGN="LEFT" CELLPADDING="4"><FONT FACE="Arial" POINT-SIZE="11">${html(attribute(f))}</FONT></TD></TR>`),
      ...keyRows(name, diagram).map((key) => `<TR><TD ALIGN="LEFT" BGCOLOR="#F1F5F9"><FONT FACE="Arial" POINT-SIZE="10">${html(key)}</FONT></TD></TR>`),
    ];
    if (diagram.compact && fields.length < tables.get(name).fields.length) rows.push('<TR><TD ALIGN="LEFT"><FONT FACE="Arial" POINT-SIZE="10" COLOR="#64748B"><I>… thuộc tính khác: xem bản chi tiết</I></FONT></TD></TR>');
    lines.push(`${quote(name)} [id=${quote('entity_' + name)}, label=<<TABLE BORDER="1" CELLBORDER="0" CELLSPACING="0" CELLPADDING="8" COLOR="#8494A5" BGCOLOR="${core ? '#FFFFFF' : '#FAFBFC'}">${rows.join('')}</TABLE>>];`);
  }
  for (const r of diagram.refs) {
    const label = r.childKeys.join(' +\n');
    lines.push(`${quote(r.child)} -> ${quote(r.parent)} [taillabel=${quote(r.childMultiplicity)}, headlabel=${quote(r.parentMultiplicity)}, label=${quote(label)}];`);
  }
  lines.push('}', '');
  return lines.join('\n');
}

const manifest = {
  schemaSource: '../studio-mysql.dbml', schemaSha256: sha, schemaTableCount: tables.size,
  umlEntityCount: included.size, umlAssociationCount: visibleReferences.length,
  excludedGroup, excludedEntities: [...excluded], sourceAssociationCount: references.length,
  diagrams: diagrams.map((d) => ({ id: d.id, title: d.title, coreEntities: [...d.core], referenceEntities: [...d.names].filter((n) => !d.core.has(n)), associations: d.refs.length, compact: d.compact })),
};
const manifestText = JSON.stringify(manifest, null, 2) + '\n';

if (process.argv.includes('--check')) {
  for (const diagram of diagrams) {
    const generated = plantUml(diagram);
    assert.equal([...generated.matchAll(/^class /gm)].length, diagram.names.size);
    assert.equal([...generated.matchAll(/^C_.* -- /gm)].length, diagram.refs.length);
    for (const name of excluded) assert.ok(!generated.includes(`C_${name}`), `Excluded ${name}`);
  }
  const saved = path.join(output, 'manifest.json');
  if (fs.existsSync(saved)) assert.equal(fs.readFileSync(saved, 'utf8'), manifestText, 'Generated UML is stale; regenerate');
  console.log(`PASS: ${tables.size} DB tables, ${included.size} UML entity classes, ${visibleReferences.length} associations, ${visibleGroups.length} groups. Excluded group absent; FK types/keys/multiplicities validated.`);
  process.exit(0);
}

fs.mkdirSync(output, { recursive: true });
for (const diagram of diagrams) {
  fs.writeFileSync(path.join(output, diagram.id + '.puml'), plantUml(diagram));
  fs.writeFileSync(path.join(output, diagram.id + '.dot'), dot(diagram));
}
fs.writeFileSync(path.join(output, 'manifest.json'), manifestText);
console.log(`Sources generated: ${included.size} entities, ${visibleReferences.length} associations; ${excluded.size} infrastructure entities excluded.`);
if (process.argv.includes('--sources-only')) process.exit(0);

const require = createRequire(import.meta.url);
const vizPath = require.resolve('@viz-js/viz', { paths: [path.join(root, '.workflow-tools/uml-viz')] });
const { instance } = await import(pathToFileURL(vizPath).href);
const viz = await instance();
const sharp = require('sharp');
const rendered = [];
for (const diagram of diagrams) {
  const result = viz.render(fs.readFileSync(path.join(output, diagram.id + '.dot'), 'utf8'), { format: 'svg', engine: 'dot' });
  assert.equal(result.status, 'success', JSON.stringify(result.errors));
  let svg = result.output;
  // A scalable UML drawing, with explicit fallback fonts for Vietnamese text.
  svg = svg.replace('<svg ', '<svg role="img" aria-label="' + html(diagram.title) + '" ');
  fs.writeFileSync(path.join(output, diagram.id + '.svg'), svg);
  if (diagram.id !== 'studio-entities') {
    await sharp(Buffer.from(svg), { density: 72, limitInputPixels: false })
      .resize({ width: 5600, height: 5600, fit: 'inside', withoutEnlargement: true })
      .png().toFile(path.join(output, diagram.id + '.png'));
  }
  rendered.push({ id: diagram.id, title: diagram.title, core: [...diagram.core], svg: svg.slice(svg.indexOf('<svg')) });
  console.log(`Rendered ${diagram.id}: ${diagram.core.size} entities / ${diagram.refs.length} associations.`);
}

const embedded = JSON.stringify(rendered).replaceAll('<', '\\u003c');
const options = rendered.map((d) => `<option value="${d.id}">${html(d.title)}</option>`).join('');
const classOptions = [...included].sort().map((name) => `<option value="${name}">`).join('');
const viewer = `<!doctype html>
<html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>UML lớp thực thể MySQL — Yume Studio</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#223247;background:#f4f6f8;font:15px/1.5 "Segoe UI",Arial,sans-serif}header{padding:22px 28px 16px;background:#fff;border-bottom:1px solid #dbe2ea}h1{font-size:24px;margin:0 0 6px}p{margin:4px 0;color:#526173}.tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:16px}select,input,button,.download{font:inherit;border:1px solid #c2ceda;border-radius:5px;background:#fff;color:#233950;padding:8px 10px}select{max-width:420px}button,.download{cursor:pointer}button:hover,.download:hover{background:#edf3f7}input{width:240px}a{color:#235c8b;text-decoration:none}a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #3a8cbf;outline-offset:2px}#status{font-size:13px;margin-top:10px}#viewport{height:calc(100vh - 236px);min-height:420px;margin:16px;background:#fff;border:1px solid #dbe2ea;overflow:hidden;touch-action:none;cursor:grab}#viewport:active{cursor:grabbing}#viewport svg{width:100%;height:100%;display:block}.node.focused>polygon,.node.focused path{stroke:#d35c20!important;stroke-width:3px!important}footer{padding:0 24px 24px;font-size:13px;color:#526173}.legend{display:flex;gap:18px;flex-wrap:wrap}kbd{background:#edf1f5;border:1px solid #d0d8e0;border-radius:3px;padding:1px 5px}@media print{header .tools,#status,footer{display:none}#viewport{border:0;margin:0;height:85vh}body{background:#fff}}
</style>
<header><h1>UML lớp thực thể MySQL</h1><p>${included.size} lớp thực thể · ${visibleReferences.length} quan hệ · ${visibleGroups.length} nhóm · 30/11/2026</p><p>Thuộc tính và liên kết sinh từ thiết kế DBML. Tổng quan lược bớt thuộc tính; các nhóm và bản toàn bộ giữ đầy đủ.</p>
<div class="tools"><select id="diagram" aria-label="Chọn sơ đồ">${options}</select><input id="search" list="classes" placeholder="Tìm lớp, ví dụ studentYearbook" aria-label="Tên lớp cần tìm"><datalist id="classes">${classOptions}</datalist><button id="find">Tìm lớp</button><button id="minus" aria-label="Thu nhỏ">−</button><button id="plus" aria-label="Phóng to">+</button><button id="fit">Vừa khung</button><a class="download" id="svg" download>SVG</a><a class="download" id="puml" download>PlantUML</a></div>
<p id="status" role="status"></p></header><main id="viewport" aria-label="Sơ đồ UML, kéo để di chuyển và cuộn để thu phóng" tabindex="0"></main>
<footer><div class="legend"><span><b>PK</b> khóa chính</span><span><b>FK</b> khóa ngoại</span><span><b>UK</b> khóa duy nhất</span><span><b>0..1</b> không hoặc một</span><span><b>0..*</b> không hoặc nhiều</span><span><b>«reference»</b> lớp thuộc nhóm khác</span></div><p>Kéo để di chuyển, cuộn để phóng to/thu nhỏ. Nhóm he_thong_va_chuyen_doi được loại khỏi UML theo yêu cầu; DBML nguồn vẫn có ${tables.size} bảng.</p><p>Association biểu diễn FK; các CHECK/transaction vẫn cần đối chiếu thiết kế. Đây là sơ đồ thiết kế, chưa phải database đã triển khai.</p></footer>
<script id="data" type="application/json">${embedded}</script><script>
const diagrams=JSON.parse(document.getElementById('data').textContent),viewport=document.getElementById('viewport'),select=document.getElementById('diagram'),status=document.getElementById('status');let svg,initial,box,drag;
function apply(){svg.setAttribute('viewBox',[box.x,box.y,box.w,box.h].join(' '))}
function fit(){box={...initial};apply()}
function load(id){const d=diagrams.find(d=>d.id===id);select.value=id;viewport.innerHTML=d.svg;svg=viewport.querySelector('svg');const b=svg.viewBox.baseVal;initial={x:b.x,y:b.y,w:b.width,h:b.height};fit();document.getElementById('svg').href=id+'.svg';document.getElementById('puml').href=id+'.puml';status.textContent=d.title+' · '+d.core.length+' lớp chính. Các lớp màu nhạt là tham chiếu sang nhóm khác.'}
function zoom(factor){const w=box.w*factor,h=box.h*factor;if(w<90||w>initial.w*4)return;box={x:box.x+(box.w-w)/2,y:box.y+(box.h-h)/2,w,h};apply()}
select.onchange=()=>load(select.value);document.getElementById('fit').onclick=fit;document.getElementById('plus').onclick=()=>zoom(.8);document.getElementById('minus').onclick=()=>zoom(1.25);
viewport.addEventListener('wheel',event=>{event.preventDefault();zoom(event.deltaY>0?1.12:1/1.12)},{passive:false});viewport.onpointerdown=event=>{if(event.button!==0)return;viewport.setPointerCapture(event.pointerId);drag={x:event.clientX,y:event.clientY,box:{...box},scale:svg.getScreenCTM().a}};viewport.onpointermove=event=>{if(!drag)return;box={...drag.box,x:drag.box.x-(event.clientX-drag.x)/drag.scale,y:drag.box.y-(event.clientY-drag.y)/drag.scale};apply()};viewport.onpointerup=viewport.onpointercancel=()=>drag=null;viewport.onkeydown=event=>{if(event.key==='+')zoom(.8);if(event.key==='-')zoom(1.25);if(event.key==='0')fit()};
function find(){const name=document.getElementById('search').value.trim();let d=diagrams.find(d=>d.id===select.value);if(!d.core.includes(name)){d=diagrams.find(d=>d.id!=='studio-entities-overview'&&d.id!=='studio-entities'&&d.core.includes(name));if(d)load(d.id)}const node=svg.querySelector('[id="entity_'+CSS.escape(name)+'"]');if(!node){status.textContent='Không có lớp này trong phạm vi UML.';return}svg.querySelectorAll('.focused').forEach(n=>n.classList.remove('focused'));node.classList.add('focused');const b=node.getBBox(),matrix=svg.getCTM().inverse().multiply(node.getCTM()),a=new DOMPoint(b.x,b.y).matrixTransform(matrix),z=new DOMPoint(b.x+b.width,b.y+b.height).matrixTransform(matrix);box={x:a.x-70,y:a.y-60,w:z.x-a.x+140,h:z.y-a.y+120};apply();status.textContent='Đang xem lớp '+name+'; chọn Vừa khung để quay lại toàn sơ đồ.'}
document.getElementById('find').onclick=find;document.getElementById('search').onkeydown=event=>{if(event.key==='Enter')find()};load(diagrams[0].id);
</script></html>`;
fs.writeFileSync(path.join(output, 'index.html'), viewer);
console.log(`Offline viewer generated: ${path.join(output, 'index.html')}`);
