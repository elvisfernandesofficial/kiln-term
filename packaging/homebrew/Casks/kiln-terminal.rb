cask "kiln-terminal" do
  arch arm: "aarch64", intel: "x64"

  version "0.1.3"
  sha256 arm:   "3f366714ba8720ea6d23f92305e73600b9bcd58d15edf7871398fbb3d7bd900c",
         intel: "61dde810c61889d557373f05cf4dc00d2ec72d2123a2e94e39888b3d8caa7d3f"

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
