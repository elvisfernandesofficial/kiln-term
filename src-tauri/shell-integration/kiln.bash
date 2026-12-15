# Kiln shell integration for bash: reports the working directory (OSC 7) at every prompt.
# Loaded via `bash --rcfile`, so first load the user's normal startup file.
if [ -f "$HOME/.bashrc" ]; then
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
  printf '\e]7;file://%s%s\a' "${HOSTNAME}" "$(__kiln_urlencode "$PWD")"
}

if [[ "$(declare -p PROMPT_COMMAND 2>/dev/null)" == "declare -a"* ]]; then
  PROMPT_COMMAND=(__kiln_osc7 "${PROMPT_COMMAND[@]}")
else
  PROMPT_COMMAND="__kiln_osc7${PROMPT_COMMAND:+;$PROMPT_COMMAND}"
fi
