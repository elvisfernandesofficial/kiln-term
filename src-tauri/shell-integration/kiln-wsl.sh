#!/bin/sh
# Kiln launcher for WSL distros. Usage: kiln-wsl.sh <start-dir|~> <integration-dir>
# Starts the user's login shell in the start dir (falling back to $HOME) with
# Kiln's cwd-reporting hook, so last-directory restore works inside WSL.
case "$1" in
  ""|"~") cd "$HOME" 2>/dev/null ;;
  *)
    if ! cd "$1" 2>/dev/null; then
      # The saved directory is gone: try its nearest existing parent (never a
      # top-level folder such as / or /mnt/c), else home, and say so.
      want="$1"
      p="$1"
      moved=
      while :; do
        p=$(dirname "$p")
        case "$p" in ""|"."|"/"|"/mnt"|/mnt/?) break ;; esac
        if cd "$p" 2>/dev/null; then moved=1; break; fi
      done
      [ -n "$moved" ] || cd "$HOME" 2>/dev/null
      printf '\033[33m[Kiln] %s is no longer available. Started in %s instead.\033[0m\r\n' "$want" "$PWD"
    fi
    ;;
esac
dir="$2"
sh_path="${SHELL:-/bin/sh}"
[ -x "$sh_path" ] || sh_path=/bin/sh
case "$sh_path" in
  */bash)
    export KILN_LOGIN=1
    exec "$sh_path" --rcfile "$dir/kiln.bash"
    ;;
  */zsh)
    if [ -n "$ZDOTDIR" ]; then export KILN_ORIG_ZDOTDIR="$ZDOTDIR"; fi
    export ZDOTDIR="$dir/zsh"
    exec "$sh_path"
    ;;
  */fish)
    exec "$sh_path" --init-command "source '$dir/kiln.fish'"
    ;;
  *)
    exec "$sh_path"
    ;;
esac
