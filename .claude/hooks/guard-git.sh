#!/usr/bin/env bash
# BYTAN guard hook — blocks the git operations CLAUDE.md forbids.
#
# Wired as a PreToolUse hook on Bash in .claude/settings.json. Reads the tool call as JSON on
# stdin. Exit 0 = allow, exit 2 = block (stderr is shown to the agent).
#
# This is defence in depth. The real enforcement is GitHub branch protection
# (docs/github-branch-protection.md); a hook only runs on machines that have it installed.

set -uo pipefail

payload="$(cat)"

# Extract .tool_input.command without requiring jq.
command_text="$(
  printf '%s' "$payload" | python3 -c '
import json, sys
try:
    data = json.load(sys.stdin)
except Exception:
    sys.exit(0)
print(data.get("tool_input", {}).get("command", ""))
' 2>/dev/null
)"

[ -z "$command_text" ] && exit 0

# Only inspect git / gh invocations.
printf '%s' "$command_text" | grep -Eq '(^|[;&|[:space:]])(git|gh)([[:space:]]|$)' || exit 0

deny() {
  printf 'BLOCKED by .claude/hooks/guard-git.sh: %s\n\n%s\n' "$1" "$2" >&2
  exit 2
}

# --- pushing to main -------------------------------------------------------
if printf '%s' "$command_text" | grep -Eq 'git[[:space:]]+push([[:space:]]+[^;&|]*)?[[:space:]](main|master|origin[[:space:]]+main|HEAD:main)([[:space:]]|$)'; then
  deny "pushing to main." \
"BYTAN has no direct changes to main. Push your issue branch and open a pull request:
  git push -u origin <type>/BYTAN-<n>-<short-title>
  gh pr create --draft --base main"
fi

# --- force push ------------------------------------------------------------
if printf '%s' "$command_text" | grep -Eq 'git[[:space:]]+push[^;&|]*(--force([[:space:]]|$)|--force-with-lease|[[:space:]]-f([[:space:]]|$))'; then
  if printf '%s' "$command_text" | grep -Eq '(main|master)'; then
    deny "force-pushing main." "Never rewrite shared history on main. Ask a human."
  fi
fi

# --- committing while on main ----------------------------------------------
if printf '%s' "$command_text" | grep -Eq 'git[[:space:]]+commit([[:space:]]|$)'; then
  branch="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo '')"
  if [ "$branch" = "main" ] || [ "$branch" = "master" ]; then
    deny "committing on $branch." \
"Create the issue branch first:
  git checkout -b <type>/BYTAN-<n>-<short-title>
Then commit as: BYTAN-<n> <feat|fix|test|refactor|docs|chore>: <what changed>"
  fi
fi

# --- merging into main -----------------------------------------------------
if printf '%s' "$command_text" | grep -Eq 'gh[[:space:]]+pr[[:space:]]+merge'; then
  deny "merging a pull request." "A human merges BYTAN pull requests. Mark the PR ready for review instead: gh pr ready"
fi

# --- engineering branch without a Jira key ---------------------------------
if printf '%s' "$command_text" | grep -Eq 'git[[:space:]]+(checkout[[:space:]]+-b|switch[[:space:]]+-c)[[:space:]]'; then
  new_branch="$(printf '%s' "$command_text" | sed -nE 's/.*git[[:space:]]+(checkout[[:space:]]+-b|switch[[:space:]]+-c)[[:space:]]+([^[:space:];&|]+).*/\2/p')"
  case "$new_branch" in
    story/BYTAN-[0-9]*|bugfix/BYTAN-[0-9]*|chore/BYTAN-[0-9]*) ;;
    "") ;;
    *)
      deny "branch name '$new_branch' has no Jira key." \
"Use <type>/BYTAN-<number>-<short-kebab-title>, e.g.
  story/BYTAN-16-sdu-data-adapter
Types: story, bugfix, chore."
      ;;
  esac
fi

exit 0
