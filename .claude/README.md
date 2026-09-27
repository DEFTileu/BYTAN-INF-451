# `.claude/` — project agents, skills and guards

| Path | What |
|---|---|
| `agents/` | the five BYTAN subagents — see [AGENTS.md](../AGENTS.md) §5 |
| `skills/` | project skills, including the mandatory pre-PR `code-review` gate |
| `hooks/` | shell guards that block forbidden git operations and obvious secrets |
| `settings.json` | wires the hooks in; checked in, shared by the team |

## Hooks

`guard-git.sh` and `guard-secrets.sh` run before every `Bash` tool call and exit 2 (block) on:

- committing while on `main`;
- `git push` to `main`, or force-pushing it;
- `gh pr merge` (a human merges);
- creating an engineering branch without a `BYTAN-<n>` key;
- staging or committing `.env`, private keys, cookie/session dumps, or a diff containing something
  credential-shaped.

They are **defence in depth**. The real gates are GitHub branch protection
([docs/github-branch-protection.md](../docs/github-branch-protection.md)), code review, and
GitHub secret scanning. A hook only runs on a machine that has this repository checked out with
these settings loaded — never treat it as the reason a rule holds.

Test a hook by hand:

```bash
echo '{"tool_input":{"command":"git push origin main"}}' | .claude/hooks/guard-git.sh; echo "exit=$?"
```

Exit `2` means it blocked, and the reason is on stderr.

**Known false positive:** the guards match on the raw command text, so a shell command that merely
*contains* a forbidden command as a string — writing documentation about it with a heredoc, for
instance — is blocked too. Use the file-editing tools for that rather than loosening the pattern:
a guard that tries to tell quoting apart from intent stops being a guard.

## Personal overrides

`settings.local.json` is git-ignored — put machine-specific settings there. Do not weaken the
guards in the shared `settings.json`.
