#!/bin/sh
# Kiln launcher for WSL distros. Usage: kiln-wsl.sh <start-dir|~> <integration-dir>
# Starts the user's login shell in the start dir (falling back to $HOME) with
# Kiln's cwd-reporting hook, so last-directory restore works inside WSL.
case "$1" in
  ""|"~") cd "$HOME" 2>/dev/null ;;
  *) cd "$1" 2>/dev/null || cd "$HOME" 2>/dev/null ;;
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
