const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { manage } = require('../manage.cjs');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'monitor-manager-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, '.yarn', 'releases'), { recursive: true });
  fs.writeFileSync(
    path.join(root, '.yarn', 'releases', 'yarn-1.22.22.cjs'),
    '',
  );
  fs.writeFileSync(path.join(root, '.env.example'), 'PORT=3000\n');
  const calls = [];
  return {
    root,
    calls,
    log() {},
    nodeVersion: '22.0.0',
    run(file, args, options) {
      calls.push({ file, args, options });
      return { status: 0 };
    },
  };
}

test('installation is locked and preserves customized environment', (t) => {
  const options = fixture(t);
  manage(['install'], options);
  assert.equal(
    fs.readFileSync(path.join(options.root, '.env'), 'utf8'),
    'PORT=3000\n',
  );
  fs.writeFileSync(path.join(options.root, '.env'), 'PORT=4000\n');
  manage(['install'], options);
  assert.equal(
    fs.readFileSync(path.join(options.root, '.env'), 'utf8'),
    'PORT=4000\n',
  );
  assert.deepEqual(options.calls[0].args.slice(1), [
    'install',
    '--frozen-lockfile',
  ]);
});

test('first start installs, waits for MongoDB, then runs the app from the repo', (t) => {
  const options = fixture(t);
  manage(['start'], options);
  assert.equal(options.calls.length, 5);
  assert.ok(options.calls[3].args.includes('--wait'));
  assert.equal(options.calls[3].args.at(-1), 'mongodb');
  assert.equal(options.calls[4].args.at(-1), 'dev');
  assert.ok(
    options.calls.every(
      (call) =>
        call.options.cwd === options.root && call.options.shell === false,
    ),
  );
});

test('subsequent starts skip installation; --all starts every Compose service', (t) => {
  const options = fixture(t);
  fs.mkdirSync(path.join(options.root, 'node_modules'));
  fs.writeFileSync(
    path.join(options.root, 'node_modules', '.yarn-integrity'),
    '{}',
  );
  fs.writeFileSync(path.join(options.root, '.env'), 'PORT=3000');
  manage(['start', '--all'], options);
  assert.equal(options.calls.length, 4);
  assert.ok(!options.calls[2].args.includes('mongodb'));
});

test('Docker failure prevents installation and application startup', (t) => {
  const options = fixture(t);
  options.run = () => ({ status: 1 });
  assert.throws(() => manage(['start'], options), /failed/);
  assert.ok(!fs.existsSync(path.join(options.root, '.env')));
});

test('stop retains volumes and never installs dependencies', (t) => {
  const options = fixture(t);
  manage(['stop'], options);
  assert.equal(options.calls.at(-1).args.at(-1), 'stop');
  assert.ok(!fs.existsSync(path.join(options.root, '.env')));
});

test('invalid arguments fail before executing external commands', (t) => {
  const options = fixture(t);
  assert.throws(() => manage(['start', '--unknown'], options), /Only start/);
  assert.throws(() => manage(['reset'], options), /Unknown command/);
  assert.throws(
    () => manage(['install'], { ...options, nodeVersion: '20.0.0' }),
    /Node.js 22/,
  );
  assert.equal(options.calls.length, 0);
});
