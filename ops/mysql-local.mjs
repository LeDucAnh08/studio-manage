import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sql, sqlHash, sourceHash, schema, checkCount } from '../docs/database/generate-mysql-schema.mjs';

// Dedicated development instance. Never uses backend/.env or the MySQL80 service.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const local = path.join(root, '.workflow-tools/mysql-local');
const markerPath = path.join(local, 'instance.json');
const config = path.join(local, 'my.ini');
const log = path.join(local, 'server.log');
const data = path.join(local, 'data');
const port = 3307;
const database = 'studio_mysql';
const binaryDir = process.env.MYSQL_BIN || 'C:/Program Files/MySQL/MySQL Server 8.0/bin';
const command = process.argv[2] || 'status';
assert.ok(['init', 'start', 'stop', 'status', 'verify'].includes(command), 'Use init/start/stop/status/verify');
const client = path.join(binaryDir, 'mysql.exe');
const server = path.join(binaryDir, 'mysqld.exe');
const adminOptions = path.join(local, 'admin.cnf');
const appOptions = path.join(local, 'app.cnf');
const forward = (p) => p.replaceAll('\\', '/');
const password = () => crypto.randomBytes(30).toString('base64url');
const iniQuote = (s) => '"' + s.replaceAll('\\', '\\\\').replaceAll('"', '\\"') + '"';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const options = (user, secret) => `[client]\nhost=127.0.0.1\nport=${port}\nprotocol=TCP\nuser=${user}\npassword=${iniQuote(secret)}\nssl-mode=REQUIRED\ndefault-character-set=utf8mb4\n`;
function writePrivate(file, text) { fs.writeFileSync(file, text, { mode: 0o600 }); }
function state() {
  const value = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
  assert.equal(value.kind, 'studio-project-mysql-local');
  assert.equal(value.root, root, 'Instance belongs to another workspace');
  assert.equal(value.port, port);
  return value;
}
function save(value) { writePrivate(markerPath, JSON.stringify(value, null, 2) + '\n'); }
function query(statement, { file = adminOptions, bootstrap = false, sensitive = false } = {}) {
  const result = spawnSync(client, [`--defaults-file=${forward(file)}`, '--batch', '--skip-column-names', '--connect-timeout=3', ...(bootstrap ? ['--connect-expired-password'] : [])], { input: statement, encoding: 'utf8', windowsHide: true, maxBuffer: 4 * 1024 * 1024, timeout: 30000 });
  if (result.status !== 0) throw new Error(sensitive ? 'Credential bootstrap failed; details retained only in local files.' : (result.stderr || result.error?.message || 'MySQL command failed').trim());
  return result.stdout.trim();
}
async function listening() {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const finish = (value) => { socket.destroy(); resolve(value); };
    socket.setTimeout(700);
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.once('timeout', () => finish(false));
  });
}
function ownServer() {
  state();
  const actual = query('SELECT @@datadir;');
  assert.equal(path.resolve(actual).toLowerCase(), path.resolve(data).toLowerCase(), 'Refusing to operate on another MySQL instance');
}
async function start() {
  const value = state();
  if (!(await listening())) {
    const process = spawn(server, [`--defaults-file=${forward(config)}`], { detached: true, stdio: 'ignore', windowsHide: true, cwd: local });
    let launchError;
    process.on('error', (error) => { launchError = error; });
    process.unref();
    for (let i = 0; i < 80 && !(await listening()); i++) { if (launchError) throw launchError; await sleep(250); }
    assert.ok(await listening(), 'Server did not start; inspect .workflow-tools/mysql-local/server.log');
  }
  if (!value.secured) {
    const temporary = fs.readFileSync(log, 'utf8').match(/temporary password is generated for root@localhost: ([^\r\n]+)/)?.[1];
    assert.ok(temporary, 'Temporary root password missing; inspect local initialization state');
    const temporaryOptions = path.join(local, 'bootstrap.cnf');
    writePrivate(temporaryOptions, options('root', temporary));
    query(`ALTER USER 'root'@'localhost' IDENTIFIED BY '${value.rootPassword}';`, { file: temporaryOptions, bootstrap: true, sensitive: true });
    // Remove only this known credential file, never the data directory.
    fs.unlinkSync(temporaryOptions);
    value.secured = true;
    save(value);
  }
  ownServer();
}
async function init() {
  assert.ok(fs.existsSync(server) && fs.existsSync(client), 'MySQL binaries missing; set MYSQL_BIN to their directory');
  if (!fs.existsSync(markerPath)) {
    assert.ok(!(await listening()), `Port ${port} is occupied; refusing to initialize`);
    assert.ok(!fs.existsSync(local) || fs.readdirSync(local).length === 0, 'Refusing to overwrite an unrecognized local directory');
    assert.ok(!fs.existsSync(path.join(root, '.env.mysql.local')), 'Existing MySQL credential file needs manual reconciliation');
    fs.mkdirSync(local, { recursive: true });
    // Data, certificates, logs and credentials inherit owner-only ACLs on Windows.
    if (process.platform === 'win32') {
      const identity = spawnSync('whoami.exe', [], { encoding: 'utf8', windowsHide: true });
      assert.equal(identity.status, 0);
      const acl = spawnSync('icacls.exe', [local, '/inheritance:r', '/grant:r', `${identity.stdout.trim()}:(OI)(CI)F`], { encoding: 'utf8', windowsHide: true });
      assert.equal(acl.status, 0, 'Failed to restrict local directory ACL');
    }
    const value = { kind: 'studio-project-mysql-local', root, port, database, secured: false, schemaSqlHash: null, rootPassword: password(), appPassword: password() };
    save(value);
    writePrivate(adminOptions, options('root', value.rootPassword));
    writePrivate(appOptions, options('studio_app', value.appPassword) + `database=${database}\n`);
    writePrivate(config, `[mysqld]\nbasedir=${iniQuote(forward(path.dirname(binaryDir)))}\ndatadir=${iniQuote(forward(data))}\nport=${port}\nbind-address=127.0.0.1\nmysqlx=0\nlower_case_table_names=1\ncharacter-set-server=utf8mb4\ncollation-server=utf8mb4_0900_ai_ci\ndefault-time-zone=+00:00\ninnodb-buffer-pool-size=128M\nmax-connections=30\nlocal-infile=0\nsecure-file-priv=NULL\nskip-log-bin\nlog-error=${iniQuote(forward(log))}\npid-file=${iniQuote(forward(path.join(local, 'server.pid')))}\n`);
    const initialized = spawnSync(server, [`--defaults-file=${forward(config)}`, '--initialize'], { encoding: 'utf8', windowsHide: true, timeout: 120000 });
    assert.equal(initialized.status, 0, 'Initialization failed; inspect local server.log (contains temporary password)');
  }
  await start();
  const value = state();
  const exists = Number(query(`SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name='${database}';`));
  if (!value.schemaSqlHash) {
    assert.equal(exists, 0, 'Database already exists without completed schema marker; inspect before retrying (no automatic DROP)');
    query(`CREATE DATABASE ${database} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci; USE ${database};\n${sql}`);
    value.schemaSqlHash = sqlHash;
    value.schemaSourceHash = sourceHash;
    save(value);
  }
  assert.equal(value.schemaSqlHash, sqlHash, 'Schema changed; an explicit migration is required');
  // Escape underscore in database-level GRANT: it is otherwise a wildcard.
  query(`CREATE USER IF NOT EXISTS 'studio_app'@'127.0.0.1' IDENTIFIED BY '${value.appPassword}' REQUIRE SSL; REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'studio_app'@'127.0.0.1'; GRANT SELECT, INSERT, UPDATE, DELETE ON \`studio\\_mysql\`.* TO 'studio_app'@'127.0.0.1';`, { sensitive: true });
  const envFile = path.join(root, '.env.mysql.local');
  const environment = `# Separate MySQL preparation DB. Do not copy over backend/.env.\nMYSQL_HOST=127.0.0.1\nMYSQL_PORT=${port}\nMYSQL_DATABASE=${database}\nMYSQL_USER=studio_app\nMYSQL_PASSWORD=${value.appPassword}\nMYSQL_SSL=true\n`;
  if (!fs.existsSync(envFile)) {
    writePrivate(envFile, environment);
    if (process.platform === 'win32') {
      const identity = spawnSync('whoami.exe', [], { encoding: 'utf8', windowsHide: true }).stdout.trim();
      assert.equal(spawnSync('icacls.exe', [envFile, '/inheritance:r', '/grant:r', `${identity}:F`], { windowsHide: true }).status, 0);
    }
  } else assert.equal(fs.readFileSync(envFile, 'utf8'), environment, 'Existing credential file differs; no overwrite');
  verify();
}
function verify() {
  ownServer();
  assert.equal(state().schemaSqlHash, sqlHash, 'Applied SQL differs from current generator');
  const result = query(`SELECT VERSION(), @@port, @@bind_address, @@lower_case_table_names; SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='${database}'; SELECT COUNT(*) FROM information_schema.table_constraints WHERE constraint_schema='${database}' AND constraint_type='FOREIGN KEY'; SELECT COUNT(*) FROM information_schema.table_constraints WHERE constraint_schema='${database}' AND constraint_type='CHECK';`);
  const [version, tableCount, fkCount, actualChecks] = result.split(/\r?\n/);
  assert.equal(Number(tableCount), schema.tables.size);
  assert.equal(Number(fkCount), schema.references.length);
  assert.equal(Number(actualChecks), checkCount);
  assert.equal(query('SELECT GROUP_CONCAT(id ORDER BY id) FROM roles;', { file: appOptions }), '0,1,3,6');
  console.log(`MySQL ${version}; ${database}: ${tableCount} tables, ${fkCount} FKs, ${actualChecks} CHECKs. App login/TLS OK.`);
}
try {
  if (command === 'init') await init();
  if (command === 'start') { await start(); verify(); }
  if (command === 'verify') verify();
  if (command === 'status') {
    if (!fs.existsSync(markerPath)) console.log('Project MySQL not initialized. Run: node ops/mysql-local.mjs init');
    else if (!(await listening())) console.log(`Project MySQL stopped (127.0.0.1:${port}).`);
    else verify();
  }
  if (command === 'stop') {
    ownServer();
    query('SHUTDOWN;');
    for (let i = 0; i < 80 && await listening(); i++) await sleep(250);
    assert.ok(!(await listening()), 'MySQL shutdown still in progress');
    console.log('Project MySQL stopped. Data retained.');
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
