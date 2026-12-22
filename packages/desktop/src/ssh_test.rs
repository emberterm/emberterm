use std::fs;
use std::path::Path;

use super::*;

/// Reads `config` from a fake home with these files next to it in `.ssh`.
fn read(config: &str, others: &[(&str, &str)]) -> Vec<SshHost> {
    let home = tempfile::tempdir().unwrap();
    let ssh = home.path().join(".ssh");
    fs::create_dir_all(&ssh).unwrap();
    fs::write(ssh.join("config"), config).unwrap();
    for (name, text) in others {
        let path = ssh.join(name);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }
    hosts_in(home.path())
}

fn names(hosts: &[SshHost]) -> Vec<&str> {
    hosts.iter().map(|h| h.name.as_str()).collect()
}

fn host(name: &str, user: Option<&str>, address: Option<&str>) -> SshHost {
    SshHost {
        name: name.into(),
        user: user.map(Into::into),
        address: address.map(Into::into),
    }
}

#[test]
fn reads_hosts_with_user_and_address() {
    let hosts = read(
        "# servers\nHost prod-db\n  HostName 10.0.0.5\n  User deploy\n\nhost=web\n\thostname = \"web.example.com\" # main\nHost bare\n",
        &[],
    );
    assert_eq!(
        hosts,
        [
            host("prod-db", Some("deploy"), Some("10.0.0.5")),
            host("web", None, Some("web.example.com")),
            host("bare", None, None),
        ]
    );
}

#[test]
fn several_names_share_a_block_and_the_first_value_wins() {
    let hosts = read(
        "Host a b\n HostName %h.example.com\n User one\nHost b\n User two\n",
        &[],
    );
    assert_eq!(
        hosts,
        [
            host("a", Some("one"), Some("a.example.com")),
            host("b", Some("one"), Some("b.example.com")),
        ]
    );
}

#[test]
fn skips_wildcard_and_negated_patterns_and_match_blocks() {
    let hosts = read(
        "Host *\n User everyone\nHost web? !web9 real\n User me\nMatch host real\n HostName wrong\n",
        &[],
    );
    assert_eq!(hosts, [host("real", Some("me"), None)]);
}

#[test]
fn follows_includes_and_goes_back_to_the_block_they_were_in() {
    let hosts = read(
        "Include config.d/*.conf missing\nHost last\n Include extra\n User after\n",
        &[
            ("config.d/b.conf", "Host b\n"),
            ("config.d/a.conf", "Host a\n User ua\n"),
            ("config.d/notes.txt", "Host notes\n"),
            ("extra", "HostName 1.2.3.4\nHost inner\n User x\n"),
        ],
    );
    assert_eq!(
        hosts,
        [
            host("a", Some("ua"), None),
            host("b", None, None),
            host("last", Some("after"), Some("1.2.3.4")),
            host("inner", Some("x"), None),
        ]
    );
}

#[test]
fn a_file_that_includes_itself_ends() {
    assert_eq!(names(&read("Include config\nHost a\n", &[])), ["a"]);
}

#[test]
fn a_missing_or_broken_config_gives_no_hosts() {
    let home = tempfile::tempdir().unwrap();
    assert!(hosts_in(home.path()).is_empty());
    // A folder where the file should be.
    fs::create_dir_all(home.path().join(".ssh/config")).unwrap();
    assert!(hosts_in(home.path()).is_empty());
    assert!(hosts_in(Path::new("/does/not/exist")).is_empty());
    assert_eq!(
        names(&read("Host\nUser\n= =\n\"\nHost ok \"un closed\n", &[])),
        ["ok"]
    );
}

#[test]
fn never_reads_an_include_from_the_network() {
    assert!(expand_include("//server/share/config", Path::new("/h")).is_empty());
    assert!(expand_include(r"\\server\share\config", Path::new("/h")).is_empty());
}

#[test]
fn refuses_names_ssh_would_read_as_an_option() {
    let hosts = read("Host -oProxyCommand=calc ok\n", &[]);
    assert_eq!(names(&hosts), ["ok"]);
    let listed = [
        host("-oProxyCommand=calc", None, None),
        host("ok", None, None),
    ];
    assert!(connect_args("-oProxyCommand=calc", &listed).is_err());
    assert_eq!(connect_args("ok", &listed).unwrap(), ["--", "ok"]);
}

#[test]
fn refuses_a_name_that_is_not_in_the_config() {
    let e = connect_args("gone", &[host("ok", None, None)]).unwrap_err();
    assert_eq!(e, "gone is not in ~/.ssh/config");
}

#[test]
fn accepts_only_its_own_pane_ids() {
    assert!(valid_pane_id("ssh-0b1c-22"));
    for bad in ["session-1", "ssh-", "ssh-a/b", "ssh-a b", ""] {
        assert!(!valid_pane_id(bad), "{bad:?}");
    }
    assert!(!valid_pane_id(&format!("ssh-{}", "a".repeat(80))));
}
