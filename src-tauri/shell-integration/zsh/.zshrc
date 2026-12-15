# Kiln shell integration for zsh: restore the user's ZDOTDIR, load their config,
# then report the working directory (OSC 7) before every prompt.
if [[ -n "$KILN_ORIG_ZDOTDIR" ]]; then
  ZDOTDIR="$KILN_ORIG_ZDOTDIR"
else
  unset ZDOTDIR
fi
unset KILN_ORIG_ZDOTDIR
[[ -f "${ZDOTDIR:-$HOME}/.zshrc" ]] && source "${ZDOTDIR:-$HOME}/.zshrc"

__kiln_osc7() {
  local LC_ALL=C i c out=
  for ((i = 1; i <= ${#PWD}; i++)); do
    c=${PWD[i]}
    case $c in
      [a-zA-Z0-9/._~-]) out+=$c ;;
      *) out+=$(printf '%%%02X' "'$c") ;;
    esac
  done
  printf '\e]7;file://%s%s\a' "$HOST" "$out"
}
autoload -Uz add-zsh-hook
add-zsh-hook precmd __kiln_osc7
