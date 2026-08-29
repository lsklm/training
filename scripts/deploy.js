import { spawnSync } from 'node:child_process'

const repoUrl = process.env.DEPLOY_REPO ?? 'git@github.com:lsklm/training.git'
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

  const remoteCommands = [
    'set -euo pipefail',
    remotePathAssignment(serverPath),
    `REPO_URL=${shellQuote(repoUrl)}`,
    `BRANCH=${shellQuote(branch)}`,
    'if [ ! -d "$APP_DIR/.git" ]; then',
    '  mkdir -p "$APP_DIR"',
    '  git clone --branch "$BRANCH" "$REPO_URL" "$APP_DIR"',
    'fi',
    'cd "$APP_DIR"',
    'git fetch origin "$BRANCH"',
    'git reset --hard "origin/$BRANCH"',
    'npm ci',
    'npm run build',
    restartCommand,
  ].filter(Boolean)

  run('ssh', [serverHost, `bash -lc ${shellQuote(remoteCommands.join('\n'))}`])
}

try {
  deploy()
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Deploy failed.')
  process.exit(1)
}
