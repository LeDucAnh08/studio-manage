import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readDbml } from './read-dbml.mjs';

const source = fs.readFileSync(new URL('./studio-mysql.dbml', import.meta.url), 'utf8');
export const schema = readDbml(source);
const { tables, references, enumValues } = schema;
export const sourceHash = crypto.createHash('sha256').update(source).digest('hex');
const q = (name) => '`' + name + '`';
const list = (names) => names.map(q).join(', ');
const checks = new Map();
function check(table, expression) {
  assert.ok(tables.has(table), table);
  if (!checks.has(table)) checks.set(table, []);
  checks.get(table).push(expression);
}
function values(table, field, options) {
  check(table, `${q(field)} IN (${options.split('/').map((v) => `'${v}'`).join(', ')})`);
}

// Row constraints from mysql-design.md section 7. Cross-row workflow gates
// remain application transactions; this schema does not implement those gates.
check('roles', '`id` IN (0, 1, 3, 6)');
check('studentYearbook', '`order_id` IS NOT NULL OR `class_id` IS NOT NULL');
check('studentYearbook', '`request_id` IS NULL OR `order_id` IS NOT NULL');
check('studentYearbook', '`height_cm` > 0 AND `weight_kg` > 0');
check('costume_reservations', '`order_id` IS NOT NULL OR `schedule_id` IS NOT NULL');
check('schedules', '`order_id` IS NOT NULL OR `class_id` IS NOT NULL');
check('finance_transactions', '`payment_id` IS NULL OR `order_id` IS NOT NULL');
check('payments', "`source` <> 'manual' OR `recorded_by` IS NOT NULL");
check('payments', "`source` <> 'sepay' OR `provider_receipt_id` IS NOT NULL");
check('delivery_items', '(`album_photo_id` IS NOT NULL) <> (`uploaded_file_id` IS NOT NULL)');
for (const type of enumValues) check(`${type}_orders`, `service_type = '${type}'`);
check('albums', "service_type IN ('yearbook', 'concept')");
check('concept_participants', '`height_cm` BETWEEN 30 AND 250 AND `weight_kg` BETWEEN 1 AND 350');
check('concepts', '`price` >= 1000 AND `duration_minutes` BETWEEN 30 AND 600 AND `max_people` BETWEEN 1 AND 100 AND `retouch_quota` BETWEEN 1 AND 500 AND `extra_photo_price` >= 1 AND `costume_count` BETWEEN 0 AND 100');
check('concepts', '`deleted_at` IS NULL OR `active` = 0');
check('photographer_profiles', '`published` = 0 OR `published_content_id` IS NOT NULL');
check('photographer_profile_contents', "`state` NOT IN ('pending_review', 'approved', 'rejected') OR (`submitted_by` IS NOT NULL AND `submitted_at` IS NOT NULL)");
check('photographer_profile_contents', "`state` NOT IN ('approved', 'rejected') OR (`reviewed_by` IS NOT NULL AND `reviewed_at` IS NOT NULL)");
check('photographer_profile_contents', "`state` <> 'rejected' OR (`review_note` IS NOT NULL AND CHAR_LENGTH(TRIM(`review_note`)) > 0)");
check('quote_lines', '`costume_id` IS NULL OR `quantity` = FLOOR(`quantity`)');
check('yearbook_packages', '`deposit_percent` BETWEEN 0 AND 100');
check('quotes', '`deposit_percent` BETWEEN 0 AND 100');
check('yearbook_orders', 'JSON_TYPE(`intake_students_snapshot`) = \'ARRAY\'');
for (const field of ['crew_rating', 'album_rating', 'rating']) check('feedback', `${q(field)} BETWEEN 1 AND 5`);

const enums = {
  studentYearbook: { gender: 'male/female/other' },
  costumes: { gender: 'male/female/unisex', item_kind: 'clothing/accessory' },
  costume_inventory: { condition: 'good/repair/damaged/retired' },
  yearbook_packages: { duration: 'full_day/half_day/two_thirds_day', editing_scope: 'full/partial' },
  photographer_profile_contents: { state: 'draft/pending_review/approved/rejected/legacy_published' },
  yearbook_orders: { intake_status: 'pending/approved/rejected/cancelled', lifecycle: 'intake/quoting/awaiting_deposit/ready_to_confirm/confirmed/shooting/editing/delivered/revision_requested/accepted/completed/change_pending/cancelled', progress_status: 'not_started/shooting/editing/delivered', package_reservation_status: 'held/confirmed/expired/released' },
  concept_orders: { status: 'awaiting_deposit/confirmed/shot/completed/expired/cancelled', reservation_status: 'held/transferred/released', wardrobe_status: 'pending/prepared/returned' },
  rental_orders: { pricing_mode: 'daily/period', status: 'requested/quoting/awaiting_deposit/ready_to_confirm/confirmed/checked_out/returned/completed/cancelled/rejected/expired/payment_review', reservation_status: 'held/confirmed/expired/released' },
  quotes: { pricing_mode: 'daily/period', deposit_kind: 'advance/security' },
  order_changes: { kind: 'change/cancel/extend', status: 'requested/proposed/accepted/applied/declined' },
  order_events: { source: 'booking/workflow/concept/rental', audience: 'client/admin/photographer' },
  command_receipts: { scope: 'workflow/concept/rental/yearbook_album/concept_album/catalog' },
  schedules: { status: 'pending/confirmed/completed/cancelled' },
  schedule_crew: { role: 'lead/support' },
  order_crew: { role: 'lead/support/photographer/editor', phase: 'assigned/package_hold/resource', status: 'held/confirmed/expired/released' },
  costume_reservations: { phase: 'intake/workflow/concept/rental/schedule', status: 'temporary/held/approved/confirmed/expired/released/transferred' },
  payment_requests: { kind: 'deposit/balance/extra/revision', provider: 'sepay', mode: 'sandbox/live', status: 'pending/paid/void' },
  sepay_receipts: { mode: 'sandbox/live', direction: 'in/out', status: 'pending/applied/review/ignored' },
  payments: { kind: 'deposit/balance/refund/extra/revision', method: 'cash/bank_transfer/other', source: 'manual/sepay' },
  finance_categories: { type: 'income/expense' },
  finance_transactions: { type: 'income/expense', payment_source: 'manual/sepay' },
  revision_requests: { kind: 'yearbook/free/paid', status: 'requested/quoted/paid/processing/resolved/declined' },
  email_outbox: { kind: 'verify_email/deposit_approved/concept_update', mode: 'test/resend', status: 'pending/sending/sent/failed/delivery_unknown/skipped' },
  background_operations: { command: 'configure/sync/delivery-sync', status: 'pending/running/succeeded/failed' },
  job_runtime: { mode: 'legacy/bullmq' },
};
for (const [table, fields] of Object.entries(enums)) for (const [field, options] of Object.entries(fields)) values(table, field, options);
check('albums', "(service_type = 'yearbook' AND status IN ('draft','open','closed')) OR (service_type = 'concept' AND status IN ('draft','selecting','awaiting_extra','queued','retouching','delivered','revising','completed'))");

// MySQL permits NULL in a CHECK (unknown); optional legacy values stay nullable.
for (const [name, table] of tables) {
  for (const field of table.fields) {
    if (field.type === 'boolean') check(name, `${q(field.name)} IN (0, 1)`);
    if (/^decimal/.test(field.type) && field.name !== 'price_delta' && !['height_cm', 'weight_kg'].includes(field.name)) {
      check(name, `${q(field.name)} ${['payments', 'payment_requests', 'sepay_receipts', 'finance_transactions'].includes(name) && field.name === 'amount' || field.name === 'quantity' ? '>' : '>='} 0`);
    }
    if (field.type === 'int') {
      check(name, `${q(field.name)} ${['quantity', 'people', 'members_count', 'deposit_hold_hours', 'students_per_crew'].includes(field.name) ? '>' : '>='} 0`);
    }
  }
  const names = table.fields.map((f) => f.name);
  for (const [start, end] of [['start_at', 'end_at'], ['requested_start_at', 'requested_end_at'], ['receive_date', 'return_date'], ['requested_receive_date', 'requested_return_date']]) {
    if (names.includes(start) && names.includes(end)) check(name, `${q(end)} ${start.endsWith('_date') ? '>=' : '>'} ${q(start)}`);
  }
}

const generated = {
  photographer_profile_contents: { draft_profile_id: "CASE WHEN state = 'draft' THEN profile_id ELSE NULL END", pending_profile_id: "CASE WHEN state = 'pending_review' THEN profile_id ELSE NULL END" },
  quotes: { current_order_id: 'CASE WHEN is_current THEN order_id ELSE NULL END' },
  rental_settlements: { current_order_id: 'CASE WHEN is_current THEN order_id ELSE NULL END' },
  order_changes: { current_order_id: 'CASE WHEN is_current THEN order_id ELSE NULL END' },
  schedule_crew: { lead_schedule_id: "CASE WHEN role = 'lead' THEN schedule_id ELSE NULL END" },
  background_operations: { active_order_id: 'CASE WHEN active THEN order_id ELSE NULL END' },
};

export function generateSql() {
  const lines = ['-- Generated by generate-mysql-schema.mjs; do not edit.', `-- DBML SHA-256: ${sourceHash}`, '-- Apply to an EMPTY, explicitly selected database; no DROP, no FK bypass.', "SET NAMES utf8mb4 COLLATE utf8mb4_0900_ai_ci;", "SET SESSION time_zone = '+00:00';", "SET SESSION sql_mode = 'STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION';", ''];
  for (const [name, table] of tables) {
    const definitions = table.fields.map((f) => {
      let type = f.type === 'bigint' ? 'BIGINT UNSIGNED' : f.type === 'service_type' ? `ENUM(${enumValues.map((v) => `'${v}'`).join(',')})` : f.type.toUpperCase();
      // Exact opaque identities; natural-language fields use database collation.
      if (/^(var)?char/i.test(type) && (/(?:_id|_key|_hash|_fingerprint|_reference)$/.test(f.name) || ['username', 'reference', 'scope', 'mode', 'gateway', 'account_number', 'code', 'sha256', 'namespace', 'target_table', 'source_collection', 'source_path', 'id', 'name'].includes(f.name) && ['resource_locks', 'job_runtime', 'legacy_id_map'].includes(name) || ['username', 'reference', 'scope', 'mode', 'gateway', 'account_number', 'code', 'sha256', 'namespace'].includes(f.name))) type += ' COLLATE utf8mb4_0900_bin';
      return `  ${q(f.name)} ${type}${f.nullable ? ' NULL' : ' NOT NULL'}${f.increment ? ' AUTO_INCREMENT' : ''}${f.defaultValue !== undefined ? ' DEFAULT ' + f.defaultValue.toUpperCase().replace(/^'(.*)'$/, () => f.defaultValue) : ''}`;
    });
    for (const [column, expression] of Object.entries(generated[name] || {})) {
      definitions.push(`  ${q(column)} BIGINT UNSIGNED GENERATED ALWAYS AS (${expression}) STORED`, `  UNIQUE KEY ${q('uq_' + column)} (${q(column)})`);
    }
    const primary = table.fields.filter((f) => f.pk).map((f) => f.name);
    definitions.push(`  PRIMARY KEY (${list(primary)})`);
    let number = 0;
    for (const field of table.fields.filter((f) => f.unique && !f.pk)) definitions.push(`  UNIQUE KEY ${q('uq_' + field.name)} (${q(field.name)})`);
    for (const index of table.indexes.filter((i) => !i.primary)) definitions.push(`  ${index.unique ? 'UNIQUE ' : ''}KEY ${q('ix_' + ++number)} (${list(index.names)})`);
    for (const [i, expression] of (checks.get(name) || []).entries()) definitions.push(`  CONSTRAINT ${q('ck_' + name + '_' + (i + 1))} CHECK (${expression})`);
    lines.push(`CREATE TABLE ${q(name)} (`, definitions.join(',\n'), ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;', '');
  }
  // Create first, add FKs second to preserve cyclic portfolio pointers safely.
  for (const [i, r] of references.entries()) lines.push(`ALTER TABLE ${q(r.child)} ADD CONSTRAINT ${q('fk_' + String(i + 1).padStart(3, '0') + '_' + r.child)} FOREIGN KEY (${list(r.childKeys)}) REFERENCES ${q(r.parent)} (${list(r.parentKeys)});`);
  lines.push('', '-- Reference data only: no business/demo accounts or migration markers.', "INSERT INTO roles (id, name) VALUES (0, 'Quản trị hệ thống'), (1, 'Quản trị viên'), (3, 'Thợ ảnh'), (6, 'Khách hàng');", "INSERT INTO resource_locks (name, version, updated_at) VALUES ('studio-resources', 0, UTC_TIMESTAMP(3));", '');
  return lines.join('\n');
}

export const sql = generateSql();
export const sqlHash = crypto.createHash('sha256').update(sql).digest('hex');
export const checkCount = [...checks.values()].reduce((n, v) => n + v.length, 0);
if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const target = new URL('./mysql/001-initial-schema.sql', import.meta.url);
  if (process.argv.includes('--check')) assert.equal(fs.readFileSync(target, 'utf8'), sql, 'SQL is stale; regenerate');
  else { fs.mkdirSync(new URL('./mysql/', import.meta.url), { recursive: true }); fs.writeFileSync(target, sql); }
  console.log(`${tables.size} tables, ${references.length} FKs, ${checkCount} CHECKs; ${process.argv.includes('--check') ? 'verified' : 'generated'}.`);
}
