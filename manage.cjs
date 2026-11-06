#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const HELP = `Emulator Monitor local development manager

  node manage.cjs install       Install locked dependencies and create .env
  node manage.cjs start         Install if needed, start MongoDB, run API and UI
  node manage.cjs start --all   Also start Azure Service Bus and AWS emulators
  node manage.cjs stop          Stop Compose services (keep containers and data)
  node manage.cjs status        Show Compose service status
  node manage.cjs logs          Follow Compose service logs (Ctrl+C to exit)
  node manage.cjs help          Show this help

Requires Node.js 22+; start/stop/status/logs also require running Docker
with Compose v2. Uses bundled Yarn; no global Yarn installation required.
Ctrl+C stops the foreground API/UI; use stop to stop containers afterward.
--all uses the license acceptance settings in docker-compose.yml.
`;

function manage(args, options = {}) {
  const root = options.root ?? __dirname;
  const log = options.log ?? console.log;
  const run = options.run ?? spawnSync;
  const command = args[0] ?? 'help';
  if (
    ![
      'help',
      '--help',
      '-h',
      'install',
      'start',
      'stop',
      'status',
      'logs',
    ].includes(command)
  ) {
    throw new Error(`Unknown command: ${command}. Run node manage.cjs help.`);
  }
  if (
    args.length > 1 &&
    !(command === 'start' && args.length === 2 && args[1] === '--all')
  ) {
    throw new Error('Only start accepts --all. Run node manage.cjs help.');
  }
  if (['help', '--help', '-h'].includes(command)) {
    log(HELP);
    return;
  }
  const nodeVersion = options.nodeVersion ?? process.versions.node;
  if (Number(nodeVersion.split('.')[0]) < 22) {
    throw new Error(
      'Node.js 22 or newer is required. Use the version in .nvmrc.',
    );
  }

  function execute(file, argv, env = {}) {
    const result = run(file, argv, {
      cwd: root,
      stdio: 'inherit',
      shell: false,
      env: { ...process.env, ...env },
    });
    if (result.error) {
      throw new Error(
        `Could not run ${path.basename(file)}: ${result.error.message}`,
      );
    }
    if (result.status !== 0) {
      const error = new Error(
        `${path.basename(file)} ${argv[0] ?? ''} failed${result.signal ? ` (${result.signal})` : ` (exit ${result.status})`}.`,
      );
      error.exitCode = result.status || 1;
      throw error;
    }
  }

  const yarn = path.join(root, '.yarn', 'releases', 'yarn-1.22.22.cjs');
  function install() {
    if (!fs.existsSync(yarn))
      throw new Error(
        'Bundled Yarn is missing. Clone the complete repository.',
      );
    execute(process.execPath, [yarn, 'install', '--frozen-lockfile']);
    try {
      fs.copyFileSync(
        path.join(root, '.env.example'),
        path.join(root, '.env'),
        fs.constants.COPYFILE_EXCL,
      );
      log(
        'Created .env from .env.example. Existing environment files are never overwritten.',
      );
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      log('Kept existing .env.');
    }
  }

  if (command === 'install') {
    install();
    log('Installed. Run node manage.cjs start.');
    return;
  }

  execute('docker', ['compose', 'version']);
  execute('docker', ['info', '--format', '{{.ServerVersion}}']);
  const compose = [
    'compose',
    '--project-directory',
    root,
    '-f',
    path.join(root, 'docker-compose.yml'),
  ];
  if (command === 'stop') return execute('docker', [...compose, 'stop']);
  if (command === 'status')
    return execute('docker', [...compose, 'ps', '--all']);
  if (command === 'logs')
    return execute('docker', [...compose, 'logs', '--follow', '--tail', '100']);

  if (
    !fs.existsSync(path.join(root, 'node_modules', '.yarn-integrity')) ||
    !fs.existsSync(path.join(root, '.env'))
  ) {
    install();
  }
  execute('docker', [
    ...compose,
    'up',
    '-d',
    '--wait',
    '--wait-timeout',
    '180',
    ...(args.includes('--all') ? [] : ['mongodb']),
  ]);
  log('Starting API and UI in this terminal. Monitor: http://localhost:4200');
  log(
    'API defaults to http://localhost:3000/api/v1 (PORT in .env can override it).',
  );
  log(
    'Ctrl+C stops API/UI. Containers remain running; stop them with node manage.cjs stop.',
  );
  execute(process.execPath, [yarn, 'dev'], {
    NX_DAEMON: 'false',
    NX_ISOLATE_PLUGINS: 'false',
  });
}

if (require.main === module) {
  try {
    manage(process.argv.slice(2));
  } catch (error) {
    console.error(
      `\n${error.message}\nCheck the output above. Run node manage.cjs help for usage.`,
    );
    process.exitCode = error.exitCode ?? 1;
  }
}

module.exports = { manage };
