#!/bin/sh
# Scans everything git would publish (tracked + untracked, not ignored) for secrets and private machine layout.
# Exit 0 = clean, 1 = findings (replace sensitive values with placeholders),
# 2 = private filename or an incomplete scan.
set -u
root=$(git rev-parse --show-toplevel) || exit 2
cd "$root" || exit 2
home_prefix=$(printf '/%s/' Users)
b='(^|[^A-Za-z0-9_-])'
# Each alternative is a complete credential shape or a private-layout marker, never a bare prefix.
pattern="${home_prefix}[A-Za-z0-9._-]+/|/home/[a-z][a-z0-9_-]+/|[A-Za-z]:\\\\Users\\\\[^\\\\]+|${b}sk-[A-Za-z0-9_-]{20,}|xai-[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60,}|npm_[A-Za-z0-9]{36}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|xox[abp]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|hooks\\.slack\\.com/services/[A-Za-z0-9/]+|open\\.feishu\\.cn/open-apis/bot/v2/hook/[a-f0-9-]{20,}"
pattern="${pattern}|~/coding/|[[:alnum:]-]+[.]localhost:[0-9]{4,5}"
status=0

# The index may differ from disk. Show only paths, never the matching line.
scan() {
  label=$1
  shift
  if hits=$(git grep -I -l -E "$@" -e "$pattern" -- ':!scripts/leak-check.sh' ':!pnpm-lock.yaml'); then
    printf 'leak-check: replace credentials or private paths in %s with placeholders:\n%s\n' "$label" "$hits" >&2
    status=1
  elif [ "$?" -ne 1 ]; then
    echo "leak-check: cannot scan $label; check Git and file permissions" >&2
    exit 2
  fi
  # An exported layout or preference file can have any filename.
  if hits=$(git grep -I -l -E "$@" -e '"(displays|plugins)"[[:space:]]*:' -- '*.json'); then
    printf 'leak-check: keep deskset JSON data outside %s:\n%s\n' "$label" "$hits" >&2
    status=1
  elif [ "$?" -ne 1 ]; then
    echo "leak-check: cannot scan JSON in $label; check Git and file permissions" >&2
    exit 2
  fi
}

# With an empty staging area check the proposed working tree only. HEAD can
# contain a private reference this very patch removes.
if ! git diff --cached --quiet --; then
  scan index --cached
fi
scan worktree --untracked --exclude-standard

# An ignore rule cannot protect an already tracked file.
stray=$(git ls-files --cached --others --exclude-standard -- \
  'config.json' '*/config.json' 'layout.json' '*/layout.json' '*.local.json' '.deskset/*' '*/.deskset/*' \
  ':(glob)**/auth.json' ':(glob)**/.claude.json' ':(glob)**/.npmrc' ':(glob)**/id_rsa' \
  ':(glob)**/id_ed25519' '*.pem' '*.env' '*.env.*' '*.deskset-*.tmp' '*.private.*' \
  ':!.env.example' ':!**/.env.example') || exit 2
if [ -n "$stray" ]; then
  printf 'leak-check: keep these private files outside Git and remove them from the index:\n%s\n' "$stray" >&2
  status=2
fi
[ "$status" -eq 0 ] && echo "leak-check: clean"
exit "$status"
