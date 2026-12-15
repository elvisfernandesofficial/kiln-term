> **Unsigned beta: security warnings are expected.**
> Kiln's installers are not code-signed yet. Your OS may warn you the first time you download or open them. This is normal for a new, unsigned app (the warnings are based on reputation and signatures, not on a scan of the app). Code signing is planned (see issue #21).
>
> **Windows**
> - Edge/Chrome may say the file "isn't commonly downloaded": open the download menu, choose **Keep**, then **Keep anyway**.
> - SmartScreen may say "Windows protected your PC": click **More info**, then **Run anyway**.
>
> **macOS**
> - If it says Kiln Terminal "cannot be opened because the developer cannot be verified": right-click the app, choose **Open**, then **Open** again. Or go to System Settings, Privacy & Security, and click **Open Anyway**.
> - Fallback in Terminal: `xattr -dr com.apple.quarantine "/Applications/Kiln Terminal.app"`
>
> **Linux**
> - AppImage: `chmod +x Kiln*Terminal*.AppImage`, then run it.
> - .deb: `sudo apt install ./Kiln*Terminal*.deb` (or `sudo dpkg -i`).
> - There is normally no signature warning on Linux.
