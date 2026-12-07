# Git quick push for DSH

[中文](README.md) ｜ **English**

A DSH (DeepSeek Harness) Host bundle that registers the **`git_quick_push`** agent tool.
One call stages, commits (only if something is staged), fetches and pushes a repository,
returning a compact status — removing the usual multi-turn
status / diff / commit / fetch / push sequence.

## Requirements

- A DSH installation that supports bundles (`dsh.bundle.patch`).
- `git` on the `PATH`.

## Install

1. Put this package somewhere on disk.
2. In DSH: **Plugins → Add plugin**, choose this directory; or use the `plugin_manager`
   tool with `action: "install_bundle"` and `target` = the absolute package directory.
3. The `git_quick_push` tool becomes available to the assistant.

## Parameters

| Name | Type | Description |
| --- | --- | --- |
| `dir` | string (required) | Absolute path to the git working tree. |
| `message` | string | Commit message. Required only when there are staged changes. |
| `files` | string[] | Paths to stage. Omit to `git add -A`. |
| `branch` | string | Branch to push. Defaults to the current branch. |
| `remote` | string | Remote name. Defaults to `origin`. |
| `push` | boolean | Set `false` to only stage + commit, skipping fetch/push. |
| `username` / `password` | string | Credentials for an authenticated http(s) remote, used for this call only. |
| `name` / `email` | string | Optional commit author identity for this commit. |

## Behavior and limits

- Stages all changes by default (or only `files`).
- Commits **only** when something is staged; a clean tree is reported and the push still
  runs so any already-committed, unpushed commits are sent.
- Fetches before pushing (best-effort); a fetch failure is reported as a warning and does
  not abort the push.
- Credentials are handed to git through an in-process credential helper that reads
  environment variables — they are never written to disk and never placed on the command
  line.
- The tool does **not** review the diff for you; inspect changes first when a review
  matters.

## Example

```
git_quick_push({
  "dir": "/path/to/repo",
  "message": "[变更][网格化][楼栋]补充外籍人员查询条件。",
  "branch": "main"
})
```

## Notes

- This package is distributed through GitHub. It is marked `private` in `package.json` so
  it is not accidentally published to npm; install it from a local checkout with
  `install_bundle`.

## License

MIT — see [LICENSE](LICENSE).
