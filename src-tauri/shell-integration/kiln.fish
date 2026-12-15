# Kiln shell integration for fish: reports the working directory (OSC 7) at every prompt.
function __kiln_osc7 --on-event fish_prompt
    printf '\e]7;file://%s%s\a' (hostname) (string escape --style=url -- $PWD)
end
