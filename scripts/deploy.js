import { spawnSync } from 'node:child_process'

const remoteName = process.env.DEPLOY_REMOTE ?? 'origin'
const serverHost = process.env.DEPLOY_HOST ?? 'kuvaja'
const serverPath =
  process.env.DEPLOY_PATH ?? '$HOME/domeenid/www.kuvaja.ee/training'
const restartCommand = process.env.DEPLOY_RESTART_COMMAND ?? ''
const allowDirty = process.env.DEPLOY_ALLOW_DIRTY === 'true'
const skipPush = process.env.DEPLOY_SKIP_PUSH === 'true'

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    stdio: options.capture ? 'pipe' : 'inherit',
  })

  if (result.status !== 0) {
    throw new Error(
      options.errorMessage ?? `${command} ${args.join(' ')} failed.`,
    )
  }

  return result.stdout?.trim() ?? ''
}

const runBinary = (command, args, options = {}) => {
  const result = spawnSync(command, args, {
    stdio: options.capture ? 'pipe' : 'inherit',
    maxBuffer: 1024 * 1024 * 100,
  })

  if (result.status !== 0) {
    throw new Error(
      options.errorMessage ?? `${command} ${args.join(' ')} failed.`,
    )
  }

  return result.stdout
}

const runWithInput = (command, args, input, options = {}) => {
  const result = spawnSync(command, args, {
    input,
    stdio: ['pipe', 'inherit', 'inherit'],
    maxBuffer: 1024 * 1024 * 100,
  })

  if (result.status !== 0) {
    throw new Error(
      options.errorMessage ?? `${command} ${args.join(' ')} failed.`,
    )
  }
}

const shellQuote = (value) => `'${value.replaceAll("'", "'\\''")}'`

const remotePathAssignment = (path) =>
  path.startsWith('$HOME/')
    ? `APP_DIR="$HOME/${path.slice('$HOME/'.length)}"`
    : `APP_DIR=${shellQuote(path)}`

const ensureCleanWorktree = () => {
  if (allowDirty) {
    return
  }

  const status = run('git', ['status', '--porcelain'], { capture: true })

  if (status) {
    throw new Error(
      'Working tree has uncommitted changes. Commit or stash them before deploy, or set DEPLOY_ALLOW_DIRTY=true.',
    )
  }
}

const getBranch = () =>
  process.env.DEPLOY_BRANCH ??
  run('git', ['branch', '--show-current'], {
    capture: true,
    errorMessage: 'Could not determine current Git branch.',
  })

const deploy = () => {
  ensureCleanWorktree()

  const branch = getBranch()

  if (!branch) {
    throw new Error('Deploy branch is empty. Set DEPLOY_BRANCH explicitly.')
  }

  run('npm', ['run', 'build'])

  if (!skipPush) {
    run('git', ['push', remoteName, branch])
  }

  const archive = runBinary('git', ['archive', '--format=tar', 'HEAD'], {
    capture: true,
    errorMessage: 'Could not create deployment archive.',
  })

  const remoteCommands = [
    'set -euo pipefail',
    remotePathAssignment(serverPath),
    'RELEASE_DIR="$APP_DIR/.deploy/release"',
    'mkdir -p "$RELEASE_DIR"',
    'rm -rf "$RELEASE_DIR"',
    'mkdir -p "$RELEASE_DIR"',
    'tar -xf - -C "$RELEASE_DIR"',
    'mkdir -p "$APP_DIR"',
    'cd "$APP_DIR"',
    'find . -mindepth 1 -maxdepth 1 ! -name ".env" ! -name "data" ! -name "node_modules" ! -name ".deploy" -exec rm -rf {} +',
    'cp -R "$RELEASE_DIR"/. "$APP_DIR"/',
    'npm ci',
    'npm run build',
    'rm -rf "$RELEASE_DIR"',
    restartCommand,
  ].filter(Boolean)

  runWithInput(
    'ssh',
    [serverHost, `bash -lc ${shellQuote(remoteCommands.join('\n'))}`],
    archive,
  )
}

try {
  deploy()
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Deploy failed.')
  process.exit(1)
}
