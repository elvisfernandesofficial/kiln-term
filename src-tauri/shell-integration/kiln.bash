# Kiln shell integration for bash: reports the working directory (OSC 7) at every prompt.
# Loaded via `bash --rcfile`, so first load the user's normal startup file.
if [ -n "$KILN_LOGIN" ]; then
  # Git Bash and WSL start us without --login (which would ignore --rcfile), so
  # emulate a login shell: /etc/profile, then the first profile file found.
  unset KILN_LOGIN
  [ -f /etc/profile ] && . /etc/profile
  __kiln_found=
  for __kiln_f in "$HOME/.bash_profile" "$HOME/.bash_login" "$HOME/.profile"; do
    if [ -f "$__kiln_f" ]; then . "$__kiln_f"; __kiln_found=1; break; fi
  done
  if [ -z "$__kiln_found" ] && [ -f "$HOME/.bashrc" ]; then . "$HOME/.bashrc"; fi
  unset __kiln_found __kiln_f
elif [ -f "$HOME/.bashrc" ]; then
  . "$HOME/.bashrc"
elif [ -f "$HOME/.bash_profile" ]; then
  . "$HOME/.bash_profile"
fi

__kiln_urlencode() {
  local LC_ALL=C s="$1" i c h out=""
  for ((i = 0; i < ${#s}; i++)); do
    c="${s:i:1}"
    case "$c" in
      [a-zA-Z0-9/._~-]) out+="$c" ;;
      *) printf -v h '%%%02X' "'$c"; out+="$h" ;;
    esac
  done
  printf '%s' "$out"
}

__kiln_osc7() {
  local p="$PWD"
  # Git Bash: report a Windows path (/C:/Users/me) so the directory can be
  # restored by any Windows shell.
  case "$OSTYPE" in msys*|cygwin*) p="/$(cygpath -m "$PWD")" ;; esac
  printf '\e]7;file://%s%s\a' "${HOSTNAME}" "$(__kiln_urlencode "$p")"
}

if [[ "$(declare -p PROMPT_COMMAND 2>/dev/null)" == "declare -a"* ]]; then
  PROMPT_COMMAND=(__kiln_osc7 "${PROMPT_COMMAND[@]}")
else
  PROMPT_COMMAND="__kiln_osc7${PROMPT_COMMAND:+;$PROMPT_COMMAND}"
fi
