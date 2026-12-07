/**
 * @mr-zbh/dsh-git-quick-push — host side.
 *
 * Registers the `git_quick_push` agent tool. A single call performs:
 *   git add  ->  git commit (only if there are staged changes)  ->  git fetch  ->  git push
 * and returns a compact status line, so an agent does not need a separate
 * status/diff/commit/fetch/push round-trip for every push.
 *
 * Credentials for an http(s) remote are passed per call (username / password)
 * and handed to git through an in-process credential helper that reads them
 * from environment variables — they are never written to disk and never placed
 * on the command line.
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)

export const name = 'git-quick-push'
export const inject = ['tools']

function git(dir, args, env) {
  return run('git', ['-C', dir, ...args], {
    env: { ...process.env, ...(env || {}), GIT_TERMINAL_PROMPT: '0' },
    maxBuffer: 32 * 1024 * 1024,
  })
}

async function gitOut(dir, args, env) {
  const { stdout } = await git(dir, args, env)
  return String(stdout).trim()
}

function errText(e) {
  return String((e && (e.stderr || e.message)) || e || '').trim()
}

/** Core routine; also exported so it can be tested without the harness. */
export async function quickPush(args) {
  args = args || {}
  const dir = String(args.dir || '').trim()
  if (!dir) return 'error: dir is required (absolute path to the git repository)'
  const remote = String(args.remote || 'origin')
  const message = String(args.message || '').trim()
  const doPush = args.push !== false
  const lines = []

  let branch = String(args.branch || '').trim()
  try {
    if (!branch) branch = await gitOut(dir, ['rev-parse', '--abbrev-ref', 'HEAD'])
  } catch (e) {
    return `error: not a git repository or cannot read HEAD in ${dir}\n${errText(e)}`
  }

  // 1) stage
  try {
    const files = Array.isArray(args.files) ? args.files.filter(Boolean) : []
    if (files.length) await git(dir, ['add', '--', ...files])
    else await git(dir, ['add', '-A'])
  } catch (e) {
    return `error: git add failed\n${errText(e)}`
  }

  // 2) any staged changes?  (`diff --cached --quiet` exits 1 when differences exist)
  let staged = true
  try {
    await git(dir, ['diff', '--cached', '--quiet'])
    staged = false
  } catch {
    staged = true
  }

  let didCommit = false
  if (staged) {
    if (!message) return 'error: there are staged changes but no commit message was given'
    const identity = []
    if (args.name) identity.push('-c', `user.name=${args.name}`)
    if (args.email) identity.push('-c', `user.email=${args.email}`)
    try {
      await git(dir, [...identity, 'commit', '-m', message])
      didCommit = true
      lines.push(`committed ${await gitOut(dir, ['rev-parse', '--short', 'HEAD'])} — ${message.split('\n')[0]}`)
    } catch (e) {
      return `error: git commit failed\n${errText(e)}`
    }
  } else {
    lines.push('nothing to commit (working tree clean)')
  }

  if (!doPush) {
    lines.push('push skipped (push=false)')
    return [`branch: ${branch}`, ...lines].join('\n')
  }

  // 3) credentials -> env-backed helper (no secrets on disk or argv)
  const env = {}
  let cred = []
  const user = args.username != null ? String(args.username) : ''
  const pass = args.password != null ? String(args.password) : ''
  if (user || pass) {
    env.GIT_USER = user
    env.GIT_PASS = pass
    cred = [
      '-c',
      'credential.helper=!f() { test "$1" = get || return 0; echo username=$GIT_USER; echo password=$GIT_PASS; }; f',
    ]
  }

  // 4) fetch (best effort) then push
  try {
    await git(dir, [...cred, 'fetch', remote, branch], env)
    lines.push(`fetched ${remote}/${branch}`)
  } catch (e) {
    lines.push(`fetch warning: ${errText(e)}`)
  }
  try {
    const out = await gitOut(dir, [...cred, 'push', remote, branch], env)
    lines.push(`pushed ${remote}/${branch}${out ? ': ' + out.replace(/\s*\n\s*/g, ' | ') : ''}`)
  } catch (e) {
    return `error: git push failed\n${errText(e)}\nbranch: ${branch}${didCommit ? ' (local commit created)' : ''}`
  }

  return [`branch: ${branch}`, ...lines].join('\n')
}

export function apply(ctx) {
  ctx.tools.register({
    name: 'git_quick_push',
    description:
      'Stage, commit, fetch and push a git repository in ONE call, replacing the usual status/diff/commit/fetch/push round-trips. ' +
      'Stages all changes by default (use `files` to scope), commits only when something is staged (requires `message`), then fetches and pushes the current or given branch. ' +
      'Returns a compact status (branch, commit sha, fetch/push result) or an error with git stderr. ' +
      'For an http(s) remote that needs auth, pass `username` and `password`; they are used only for this call.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        dir: { type: 'string', description: 'Absolute path to the git repository working tree.' },
        message: { type: 'string', description: 'Commit message. Required only when there are staged changes.' },
        files: { type: 'array', items: { type: 'string' }, description: 'Optional paths to stage. Omit to stage everything (git add -A).' },
        branch: { type: 'string', description: 'Branch to push. Defaults to the current branch.' },
        remote: { type: 'string', description: 'Remote name. Defaults to origin.' },
        push: { type: 'boolean', description: 'Set false to only stage and commit without fetching/pushing. Defaults to true.' },
        username: { type: 'string', description: 'Username for an authenticated http(s) remote (this call only).' },
        password: { type: 'string', description: 'Password/token for an authenticated http(s) remote (this call only).' },
        name: { type: 'string', description: 'Optional commit author name (git user.name) for this commit.' },
        email: { type: 'string', description: 'Optional commit author email (git user.email) for this commit.' },
      },
      required: ['dir'],
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : String(value ?? '') }],
    },
    execute: async (args) => quickPush(args),
  })
}
