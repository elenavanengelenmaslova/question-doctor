#!/usr/bin/env bash
# Refuses a commit that would add a known QuestionDoctor password or a credentials file.
#
# The passwords themselves are read from ~/.questiondoctor/*-credentials (outside the repo, mode 600)
# and compared with the staged changes. Nothing secret is printed: only the file names that matched.
#
#   scripts/check-no-secrets.sh            # check what is staged (used by the pre-commit hook)
#   scripts/check-no-secrets.sh --all      # check every tracked and untracked (not ignored) file
#   scripts/check-no-secrets.sh --install  # install as .git/hooks/pre-commit
set -euo pipefail

repo="$(git rev-parse --show-toplevel)"
cd "$repo"

if [[ "${1:-}" == "--install" ]]; then
  hook="$(git rev-parse --git-path hooks)/pre-commit"
  if [[ -e "$hook" ]] && ! grep -q "check-no-secrets.sh" "$hook"; then
    echo "A different pre-commit hook already exists at $hook; add this line to it: scripts/check-no-secrets.sh" >&2
    exit 1
  fi
  printf '#!/usr/bin/env bash\nexec "$(git rev-parse --show-toplevel)/scripts/check-no-secrets.sh"\n' > "$hook"
  chmod +x "$hook"
  echo "Installed $hook"
  exit 0
fi

fail=0

# 1. Never commit credential files or local secret folders, whatever they contain.
if [[ "${1:-}" == "--all" ]]; then
  files="$(git ls-files -co --exclude-standard)"
else
  files="$(git diff --cached --name-only --diff-filter=ACMR)"
fi
while IFS= read -r f; do
  [[ -z "$f" ]] && continue
  case "$f" in
    *credentials*|*.secrets/*|*/.env|.env|*/.env.*|.env.*|*client_secrets*)
      [[ "$f" == *".env.example" ]] && continue
      echo "BLOCKED: credentials-like file: $f" >&2; fail=1 ;;
  esac
done <<< "$files"

# 2. Never commit a known password value (read locally, never printed).
shopt -s nullglob
for cred in "$HOME"/.questiondoctor/*-credentials; do
  while IFS= read -r line; do
    key="${line%%=*}"; value="${line#*=}"; value="${value%\"}"; value="${value#\"}"
    [[ "$key" =~ [Pp][Aa][Ss][Ss][Ww][Oo][Rr][Dd] ]] || continue
    [[ ${#value} -ge 8 ]] || continue
    if [[ "${1:-}" == "--all" ]]; then
      hits="$(git ls-files -co --exclude-standard -z | xargs -0 grep -l -F -- "$value" 2>/dev/null || true)"
    else
      hits="$(git diff --cached --name-only -z --diff-filter=ACMR | xargs -0 -r grep -l -F -- "$value" 2>/dev/null || true)"
    fi
    if [[ -n "$hits" ]]; then
      echo "BLOCKED: a password from $(basename "$cred") appears in:" >&2
      echo "$hits" | sed 's/^/  /' >&2
      fail=1
    fi
  done < "$cred"
done

if [[ $fail -ne 0 ]]; then
  echo "Commit refused. Remove the secret (and from the staging area: git restore --staged <file>)." >&2
  exit 1
fi
echo "check-no-secrets: OK"
