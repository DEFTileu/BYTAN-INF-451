#!/usr/bin/env bash
# BYTAN guard hook — refuses to stage or commit obvious secrets and private student data.
#
# PreToolUse hook on Bash. Exit 0 = allow, exit 2 = block.
# Defence in depth only: GitHub secret scanning and review are the real gates, and no regex
# catches everything. Never rely on this instead of reading what you are committing.

set -uo pipefail

payload="$(cat)"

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

printf '%s' "$command_text" | grep -Eq 'git[[:space:]]+(add|commit)([[:space:]]|$)' || exit 0

deny() {
  printf 'BLOCKED by .claude/hooks/guard-secrets.sh: %s\n\n%s\n' "$1" "$2" >&2
  exit 2
}

# --- .env named directly on the command line -------------------------------
if printf '%s' "$command_text" | grep -Eq '(^|[[:space:]/])\.env([[:space:]]|$|\.(local|development|production))'; then
  if ! printf '%s' "$command_text" | grep -q '\.env\.example'; then
    deny "an .env file is named in this command." \
".env holds secrets and is git-ignored. Document the keys in .env.example with empty values instead."
  fi
fi

# --- scan what is actually staged ------------------------------------------
staged="$(git diff --cached --name-only 2>/dev/null || true)"
if [ -n "$staged" ]; then
  offending="$(printf '%s\n' "$staged" | grep -E '(^|/)\.env($|\.)|\.pem$|\.p12$|id_rsa|\.key$|cookies?\.(txt|json)$|session.*\.json$' | grep -v '\.env\.example' || true)"
  if [ -n "$offending" ]; then
    deny "a secret-looking file is staged:
$offending" \
"Unstage it (git restore --staged <file>) and add it to .gitignore.
Never commit credentials, cookies, session tokens or private keys — see CLAUDE.md section 11."
  fi

  # Value-shaped secrets in the staged diff itself.
  if git diff --cached -U0 2>/dev/null \
      | grep -E '^\+' \
      | grep -Eiq '(sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|(password|passwd|secret|api[_-]?key|access[_-]?token|session[_-]?id)[[:space:]]*[=:][[:space:]]*["'"'"'][^"'"'"'[:space:]]{8,})'; then
    deny "the staged diff contains something shaped like a credential." \
"Review 'git diff --cached' yourself. If it is a real secret, remove it and rotate it.
If it is a placeholder, make that obvious (e.g. CHANGEME) so this check and a reviewer both pass."
  fi
fi

exit 0
