# Kiln shell integration for zsh (ZDOTDIR shim): defer to the user's own .zshenv.
[[ -f "${KILN_ORIG_ZDOTDIR:-$HOME}/.zshenv" ]] && source "${KILN_ORIG_ZDOTDIR:-$HOME}/.zshenv"
