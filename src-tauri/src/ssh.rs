//! SSH profiles. A profile is turned into an `ssh` command line that is run
//! directly in the pty, with no shell in between, so nothing a user types into
//! a profile can be interpreted as shell syntax. Kiln never sees or stores
//! passwords or key passphrases: `ssh` asks for them in the terminal itself.

use portable_pty::CommandBuilder;
use serde::Deserialize;

#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SshTarget {
    pub host: String,
    #[serde(default)]
    pub user: Option<String>,
    #[serde(default)]
    pub port: Option<u16>,
    /// Path of a private key file (never its contents).
    #[serde(default)]
    pub identity: Option<String>,
    /// Jump host(s), as `ssh -J` takes them.
    #[serde(default)]
    pub jump: Option<String>,
}

fn blank(s: &Option<String>) -> Option<&str> {
    s.as_deref().map(str::trim).filter(|s| !s.is_empty())
}

/// Characters allowed in a host name, user name or jump host. Beginning with
/// a letter or digit rules out anything `ssh` would read as an option.
fn plain(s: &str, extra: &str) -> bool {
    let mut chars = s.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_alphanumeric() || c == '_')
        && s.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c) || extra.contains(c))
}

impl SshTarget {
    pub fn validate(&self) -> Result<(), String> {
        if !plain(self.host.trim(), ":") {
            return Err("The host must be a name or IP address, for example example.com.".into());
        }
        if let Some(u) = blank(&self.user) {
            if !plain(u, "") {
                return Err("The user name has characters that are not allowed.".into());
            }
        }
        if self.port == Some(0) {
            return Err("The port must be between 1 and 65535.".into());
        }
        if let Some(j) = blank(&self.jump) {
            if !plain(j, ":@,[]") {
                return Err("The jump host has characters that are not allowed.".into());
            }
        }
        if let Some(i) = blank(&self.identity) {
            if i.contains('\0') || i.contains('\n') {
                return Err("The key file path is not valid.".into());
            }
        }
        Ok(())
    }

    /// Arguments for `ssh`, in order.
    pub fn args(&self) -> Vec<String> {
        let mut a = Vec::new();
        if let Some(p) = self.port {
            a.push("-p".to_string());
            a.push(p.to_string());
        }
        if let Some(i) = blank(&self.identity) {
            a.push("-i".to_string());
            a.push(i.to_string());
        }
        if let Some(j) = blank(&self.jump) {
            a.push("-J".to_string());
            a.push(j.to_string());
        }
        let host = self.host.trim();
        a.push(match blank(&self.user) {
            Some(u) => format!("{u}@{host}"),
            None => host.to_string(),
        });
        a
    }

    pub fn label(&self) -> String {
        self.args().last().cloned().unwrap_or_default()
    }
}

/// The command that runs `ssh` for a target. `program` is the resolved path to
/// the ssh client.
pub fn command_for(program: &str, t: &SshTarget) -> CommandBuilder {
    let mut cmd = CommandBuilder::new(program);
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    cmd.env("TERM_PROGRAM", "Kiln");
    for a in t.args() {
        cmd.arg(a);
    }
    cmd
}

/// Where the ssh client is, or an explanation for the user.
pub fn find_client() -> Result<String, String> {
    if let Some(p) = crate::shells::path_lookup("ssh") {
        return Ok(p);
    }
    #[cfg(windows)]
    {
        // Windows 10 and 11 ship OpenSSH here even when it is not on PATH.
        let root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        let p = std::path::Path::new(&root).join(r"System32\OpenSSH\ssh.exe");
        if p.is_file() {
            return Ok(p.display().to_string());
        }
    }
    Err("Kiln could not find the ssh program. On Windows, turn on \"OpenSSH Client\" in Settings > Apps > Optional features.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn t(host: &str) -> SshTarget {
        SshTarget { host: host.into(), user: None, port: None, identity: None, jump: None }
    }

    #[test]
    fn builds_plain_and_full_commands() {
        assert_eq!(t("example.com").args(), vec!["example.com"]);
        let full = SshTarget {
            host: "box.local".into(),
            user: Some("me".into()),
            port: Some(2222),
            identity: Some(r"C:\Users\me\.ssh\id key".into()),
            jump: Some("bastion".into()),
        };
        assert_eq!(
            full.args(),
            vec!["-p", "2222", "-i", r"C:\Users\me\.ssh\id key", "-J", "bastion", "me@box.local"]
        );
        assert_eq!(full.label(), "me@box.local");
    }

    #[test]
    fn blank_optionals_are_ignored() {
        let mut x = t("h");
        x.user = Some("  ".into());
        x.identity = Some(String::new());
        assert_eq!(x.args(), vec!["h"]);
    }

    #[test]
    fn rejects_option_injection_and_odd_input() {
        for bad in ["-oProxyCommand=evil", "", " ", "a b", "a;b", "a$(x)", "a\nb", "-h"] {
            assert!(t(bad).validate().is_err(), "{bad:?}");
        }
        let mut x = t("ok");
        x.user = Some("-x".into());
        assert!(x.validate().is_err());
        x.user = Some("a b".into());
        assert!(x.validate().is_err());
        x.user = None;
        x.jump = Some("-oProxyCommand=x".into());
        assert!(x.validate().is_err());
        x.jump = None;
        x.port = Some(0);
        assert!(x.validate().is_err());
    }

    #[test]
    fn accepts_normal_targets() {
        for ok in ["example.com", "10.0.0.5", "my-box_1", "fe80::1", "srv.internal"] {
            assert!(t(ok).validate().is_ok(), "{ok}");
        }
        let mut x = t("h");
        x.user = Some("deploy.user".into());
        x.jump = Some("me@bastion:22,other".into());
        x.port = Some(22);
        assert!(x.validate().is_ok());
    }
}
