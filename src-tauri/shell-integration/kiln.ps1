# Kiln shell integration for PowerShell: reports the working directory (OSC 7) at every prompt.
$global:__KilnOriginalPrompt = $function:prompt
function global:prompt {
    $loc = $executionContext.SessionState.Path.CurrentLocation
    if ($loc.Provider.Name -eq 'FileSystem') {
        $p = $loc.ProviderPath -replace '\\', '/'
        if (-not $p.StartsWith('/')) { $p = '/' + $p }
        $enc = (($p -split '/') | ForEach-Object { [uri]::EscapeDataString($_) }) -join '/'
        $hostName = [System.Net.Dns]::GetHostName()
        [Console]::Write("$([char]27)]7;file://$hostName$enc$([char]7)")
    }
    & $global:__KilnOriginalPrompt
}
