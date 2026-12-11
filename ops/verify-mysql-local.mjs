import path from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const client = path.join(process.env.MYSQL_BIN || 'C:/Program Files/MySQL/MySQL Server 8.0/bin', 'mysql.exe');
const options = path.join(root, '.workflow-tools/mysql-local/app.cnf').replaceAll('\\', '/');
const token = randomUUID();
function counts() {
  const result = spawnSync(client, [`--defaults-file=${options}`, '--batch', '--skip-column-names'], { input: 'SELECT COUNT(*) FROM users; SELECT COUNT(*) FROM orders;', encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim().split(/\r?\n/);
}
const before = counts();
const fixture = `
START TRANSACTION;
INSERT INTO users (role_id,username,password_hash,created_at,updated_at) VALUES (6,'verify-${token}-customer','test-only',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)); SET @customer=LAST_INSERT_ID();
INSERT INTO users (role_id,username,password_hash,created_at,updated_at) VALUES (3,'verify-${token}-photo1','test-only',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)); SET @photo1=LAST_INSERT_ID();
INSERT INTO users (role_id,username,password_hash,created_at,updated_at) VALUES (3,'verify-${token}-photo2','test-only',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)); SET @photo2=LAST_INSERT_ID();
INSERT INTO classYearbook (class_name,contact_name,contact_phone,contact_address,created_at,updated_at) VALUES ('Verify1','Test','0900000000','Test',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)); SET @class1=LAST_INSERT_ID();
INSERT INTO classYearbook (class_name,contact_name,contact_phone,contact_address,created_at,updated_at) VALUES ('Verify2','Test','0900000000','Test',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)); SET @class2=LAST_INSERT_ID();
INSERT INTO yearbook_packages (name,price_per_member,created_at,updated_at) VALUES ('Verify',100000,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)); SET @package=LAST_INSERT_ID();
INSERT INTO orders (service_type,client_id,created_at,updated_at) VALUES ('yearbook',@customer,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)); SET @order1=LAST_INSERT_ID();
INSERT INTO orders (service_type,client_id,created_at,updated_at) VALUES ('yearbook',@customer,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)); SET @order2=LAST_INSERT_ID();
INSERT INTO yearbook_orders (order_id,package_id,class_id,package_snapshot,intake_students_snapshot,members_count,requested_start_at,requested_end_at,location,intake_status) VALUES (@order1,@package,@class1,JSON_OBJECT(),JSON_ARRAY(),1,'2026-12-20 02:00:00','2026-12-20 04:00:00','Test','pending');
INSERT INTO yearbook_orders (order_id,package_id,class_id,package_snapshot,intake_students_snapshot,members_count,requested_start_at,requested_end_at,location,intake_status) VALUES (@order2,@package,@class2,JSON_OBJECT(),JSON_ARRAY(),1,'2026-12-21 02:00:00','2026-12-21 04:00:00','Test','pending');
INSERT INTO payment_requests (order_id,kind,reference,amount,status,created_at) VALUES (@order1,'deposit','verify-${token}-pay1',100,'pending',UTC_TIMESTAMP(3)); SET @request1=LAST_INSERT_ID();
INSERT INTO payment_requests (order_id,kind,reference,amount,status,created_at) VALUES (@order2,'deposit','verify-${token}-pay2',100,'pending',UTC_TIMESTAMP(3)); SET @request2=LAST_INSERT_ID();
INSERT INTO photographer_profiles (photographer_id,created_at,updated_at) VALUES (@photo1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)); SET @profile1=LAST_INSERT_ID();
INSERT INTO photographer_profiles (photographer_id,created_at,updated_at) VALUES (@photo2,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)); SET @profile2=LAST_INSERT_ID();
INSERT INTO photographer_profile_contents (profile_id,revision,state,content,updated_at) VALUES (@profile1,0,'legacy_published',JSON_OBJECT(),UTC_TIMESTAMP(3)); SET @public1=LAST_INSERT_ID();
UPDATE photographer_profiles SET published=1,published_content_id=@public1 WHERE id=@profile1;
INSERT INTO photographer_profile_contents (profile_id,revision,state,content,updated_at) VALUES (@profile2,0,'legacy_published',JSON_OBJECT(),UTC_TIMESTAMP(3)); SET @public2=LAST_INSERT_ID();
INSERT INTO costumes (name,gender,item_kind,created_at,updated_at) VALUES ('Verify','unisex','clothing',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)); SET @costume=LAST_INSERT_ID();
`;
function run(statement, expectedCode, name, withFixture = true) {
  const result = spawnSync(client, [`--defaults-file=${options}`, '--batch', '--skip-column-names'], {
    input: `${withFixture ? fixture : ''}\n${statement}\nROLLBACK;`, encoding: 'utf8', windowsHide: true, timeout: 15000,
  });
  const error = /ERROR (\d+)/.exec(result.stderr)?.[1];
  // MySQL hides detailed parent-key errors (1452) as 1216 for a DML-only user.
  if (expectedCode) { assert.notEqual(result.status, 0, name); assert.ok((expectedCode === 1452 ? [1216, 1452] : [expectedCode]).includes(Number(error)), `${name}: ${result.stderr}`); }
  else assert.equal(result.status, 0, `${name}: ${result.stderr || result.error?.message}`);
  console.log('PASS ' + name);
}
run("INSERT INTO roles VALUES (2,'Retired');", 3819, 'retired role rejected', false);
run("INSERT INTO users (role_id,username,password_hash,created_at,updated_at) VALUES (99,'verify-invalid-role','test',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3));", 1452, 'unknown role FK rejected', false);
run("INSERT INTO studentYearbook (position,name) VALUES (0,'Test');", 3819, 'student requires order or class');
run("INSERT INTO studentYearbook (order_id,class_id,position,name) VALUES (@order1,@class2,0,'Test');", 1452, 'student cannot cross classes');
run("INSERT INTO studentYearbook (order_id,position,name) VALUES (@order1,0,'Test'),(@order1,0,'Test');", 1062, 'duplicate roster position rejected');
run("INSERT INTO studentYearbook (order_id,position,name) VALUES (@order1,0,'Same name'),(@order1,1,'Same name'); INSERT INTO studentYearbook (class_id,position,name) VALUES (@class1,0,'Legacy');", null, 'pre-class roster, repeated names and class-only legacy allowed');
run("INSERT INTO rental_orders (order_id,status) VALUES (@order1,'requested');", 1452, 'order subtype must match parent service');
run("INSERT INTO costume_inventory (costume_id,size,`condition`,quantity) VALUES (@costume,'M','good',-1);", 3819, 'negative inventory rejected');
run("INSERT INTO costume_reservations (costume_id,size,quantity,receive_date,return_date,phase,status) VALUES (@costume,'M',1,'2026-12-20','2026-12-21','rental','held');", 3819, 'reservation requires parent');
run("INSERT INTO payment_requests (order_id,kind,reference,amount,status,created_at) VALUES (@order1,'deposit','verify-zero',0,'pending',UTC_TIMESTAMP(3));", 3819, 'zero payment request rejected');
run(`INSERT INTO payment_requests (order_id,kind,reference,amount,status,created_at) VALUES (@order1,'deposit','verify-${token}-pay1',100,'pending',UTC_TIMESTAMP(3));`, 1062, 'payment reference unique');
run("INSERT INTO payments (order_id,request_id,kind,amount,received_at) VALUES (@order1,@request2,'deposit',100,UTC_TIMESTAMP(3));", 1452, 'payment cannot use another order request');
run("INSERT INTO payments (order_id,kind,amount,source,received_at) VALUES (@order1,'deposit',100,'manual',UTC_TIMESTAMP(3));", 3819, 'manual payment requires actor');
run("INSERT INTO payments (order_id,kind,amount,source,received_at) VALUES (@order1,'deposit',100,'sepay',UTC_TIMESTAMP(3));", 3819, 'SePay payment requires receipt');
const receipt = (transaction, bank, order = '@order1') => `INSERT INTO sepay_receipts (mode,provider_transaction_id,bank_reference,gateway,account_number,content,amount,direction,transaction_at,order_id,status,payload_hash,created_at,updated_at) VALUES ('sandbox','verify-${token}-${transaction}',${bank ? `'verify-${token}-${bank}'` : 'NULL'},'TEST','000','test',100,'in',UTC_TIMESTAMP(3),${order},'pending','test',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3));`;
run(receipt('tx1', 'bank1') + receipt('tx1', 'bank2'), 1062, 'provider transaction cannot be credited twice');
run(receipt('tx1', 'bank1') + receipt('tx2', 'bank1'), 1062, 'bank reference prevents alternate webhook identity');
run(receipt('tx1', null) + receipt('tx2', null), null, 'missing legacy bank references remain NULL');
run(receipt('tx1', 'bank1', '@order2') + "SET @receipt=LAST_INSERT_ID(); INSERT INTO payments (order_id,kind,amount,source,provider_receipt_id,received_at) VALUES (@order1,'deposit',100,'sepay',@receipt,UTC_TIMESTAMP(3));", 1452, 'receipt must belong to payment order');
run("INSERT INTO deliveries (order_id,version,delivered_at) VALUES (@order1,1,UTC_TIMESTAMP(3)); SET @delivery=LAST_INSERT_ID(); INSERT INTO delivery_items (delivery_id,position) VALUES (@delivery,0);", 3819, 'delivery item requires exactly one source');
run("INSERT INTO photographer_profile_contents (profile_id,revision,state,content,updated_at) VALUES (@profile1,1,'draft',JSON_OBJECT(),UTC_TIMESTAMP(3)),(@profile1,2,'draft',JSON_OBJECT(),UTC_TIMESTAMP(3));", 1062, 'one portfolio draft');
run("INSERT INTO photographer_profile_contents (profile_id,revision,state,content,submitted_by,submitted_at,updated_at) VALUES (@profile1,1,'pending_review',JSON_OBJECT(),@photo1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)),(@profile1,2,'pending_review',JSON_OBJECT(),@photo1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3));", 1062, 'one pending portfolio');
run("INSERT INTO photographer_profile_contents (profile_id,revision,state,content,updated_at) VALUES (@profile1,1,'approved',JSON_OBJECT(),UTC_TIMESTAMP(3));", 3819, 'portfolio approval requires metadata');
run("UPDATE photographer_profiles SET published_content_id=@public2 WHERE id=@profile1;", 1452, 'public pointer must belong to profile');
run("INSERT INTO photographer_profile_contents (profile_id,revision,state,content,submitted_by,submitted_at,reviewed_by,reviewed_at,updated_at) VALUES (@profile1,1,'rejected',JSON_OBJECT(),@photo1,UTC_TIMESTAMP(3),@customer,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3));", 3819, 'portfolio rejection requires reason');
run("INSERT INTO photographer_profile_contents (profile_id,revision,state,content,submitted_by,submitted_at,reviewed_by,reviewed_at,updated_at) VALUES (@profile1,1,'approved',JSON_OBJECT(),@photo1,UTC_TIMESTAMP(3),@customer,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)),(@profile1,2,'approved',JSON_OBJECT(),@photo1,UTC_TIMESTAMP(3),@customer,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)); INSERT INTO photographer_profile_contents (profile_id,revision,state,content,submitted_by,submitted_at,updated_at) VALUES (@profile1,3,'pending_review',JSON_OBJECT(),@photo1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)); SELECT published_content_id=@public1 FROM photographer_profiles WHERE id=@profile1;", null, 'multiple approved revisions and pending preserve legacy public pointer');
run("INSERT INTO quotes (order_id,is_current,deposit_required) VALUES (@order1,0,100),(@order1,0,100),(@order1,1,100);", null, 'quote history retains multiple inactive rows');
run("INSERT INTO quotes (order_id,is_current,deposit_required) VALUES (@order1,1,100),(@order1,1,100);", 1062, 'one current quote');
run('CREATE TABLE forbidden_verify (id INT);', 1142, 'app user cannot create tables', false);
const result = spawnSync(client, [`--defaults-file=${options}`, '--batch', '--skip-column-names'], { input: "SELECT COUNT(*) FROM users; SELECT COUNT(*) FROM orders; SHOW STATUS LIKE 'Ssl_cipher';", encoding: 'utf8', windowsHide: true });
assert.equal(result.status, 0, result.stderr);
const [users, orders, cipher] = result.stdout.trim().split(/\r?\n/);
assert.deepEqual([users, orders], before); assert.ok(cipher.split('\t')[1]);
console.log('PASS all fixtures rolled back; user/order counts unchanged; TLS active.');
