cask "kiln-terminal" do
  arch arm: "aarch64", intel: "x64"

  version "0.1.6"
  sha256 arm:   "bfb01d83da87653260dd8268b5046ea0ed6c1cee4ce87c0d8fbaa030c32eaab7",
         intel: "4ccf1d78cbfb44f2008c940cce63bbb8d74bee1fe41b7271eeb1760686187468"

  url "https://github.com/elvisfernandesofficial/kiln-term/releases/download/v#{version}/Kiln.Terminal_#{version}_#{arch}.dmg",
      verified: "github.com/elvisfernandesofficial/kiln-term/"
  name "Kiln Terminal"
  desc "Workspace-first terminal with saved workspaces, tabs and split panes"
  homepage "https://github.com/elvisfernandesofficial/kiln-term"

  livecheck do
    url :url
    strategy :github_latest
  end

  app "Kiln Terminal.app"

  zap trash: [
    "~/Library/Application Support/dev.kiln.terminal",
    "~/Library/Caches/dev.kiln.terminal",
    "~/Library/Saved Application State/dev.kiln.terminal.savedState",
    "~/Library/WebKit/dev.kiln.terminal",
  ]

  caveats <<~EOS
    Kiln is not code-signed or notarized yet, so macOS may refuse to open it.
    If it says the developer cannot be verified, run:
      xattr -dr com.apple.quarantine "/Applications/Kiln Terminal.app"
    or right-click the app, choose Open, then Open again.
  EOS
end
