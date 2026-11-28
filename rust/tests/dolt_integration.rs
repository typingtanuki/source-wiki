use source_explainer::sync::{SyncError, WikiMarkdownSync};
use source_explainer::{
    CreatePage, CreateSection, DeleteItem, DeleteSection, DoltServer, Quadrant, UpdatePage,
    UpdateSection, Wiki, WikiConflictError, WikiError,
};
use std::{env, fs, path::PathBuf, process::Command};

fn dolt_available() -> bool {
    let configured = env::var_os("SOURCE_WIKI_DOLT_BIN")
        .or_else(|| env::var_os("DOLT_BIN"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("dolt"));
    Command::new(configured)
        .arg("version")
        .output()
        .is_ok_and(|output| output.status.success())
}

#[test]
fn dolt_server_runs_migrations_and_preserves_wiki_history() {
    if !dolt_available() {
        eprintln!("Skipping Dolt integration test; install Dolt or set SOURCE_WIKI_DOLT_BIN");
        return;
    }

    let data_root = tempfile::tempdir().expect("create isolated Dolt data root");
    let server = DoltServer::start(data_root.path()).expect("start local Dolt SQL server");
    let unauthenticated_url = format!("mysql://root@127.0.0.1:{}/source_explainer", server.port());
    let unauthenticated_opts =
        mysql::Opts::from_url(&unauthenticated_url).expect("parse unauthenticated MySQL URL");
    assert!(mysql::Conn::new(unauthenticated_opts).is_err());
    let wiki = server.wiki();

    wiki.replace_project_technologies(&[" TypeScript ".into(), "RUST".into(), "typescript".into()])
        .expect("replace project technology hints");
    assert_eq!(
        wiki.project_technologies().unwrap(),
        vec!["rust".to_owned(), "typescript".to_owned()]
    );
    assert!(matches!(
        wiki.replace_project_technologies(&["İ".repeat(100)]),
        Err(WikiError::Validation(_))
    ));
    assert_eq!(
        wiki.project_technologies().unwrap(),
        vec!["rust".to_owned(), "typescript".to_owned()]
    );
    let id = format!("integration-{}", uuid::Uuid::new_v4().simple());
    let source_revision = "a".repeat(40);
    let created = wiki
        .create_page(CreatePage {
            id: id.clone(),
            title: "  Rust integration page  ".into(),
            quadrant: Quadrant::HowTo,
            body: "Initial body".into(),
            description: Some("Exercises the Rust-to-Dolt data path.".into()),
            source_paths: Some(Some(vec!["src/main.rs".into()])),
            source_revision: Some(Some(source_revision.clone())),
            verified_at: Some(Some("2026-11-27T00:00:00Z".into())),
            actor: Some("integration-test".into()),
            message: None,
        })
        .expect("create page and edit snapshot");
    assert_eq!(created.title, "Rust integration page");
    assert_eq!(created.revision, 1);
    assert_eq!(created.source_paths, Some(vec!["src/main.rs".into()]));
    assert!(matches!(
        wiki.update_page(UpdatePage {
            id: "missing-page".into(),
            expected_revision: 1,
            title: Some("Missing".into()),
            ..UpdatePage::default()
        }),
        Err(WikiError::NotFound(_))
    ));

    let updated = wiki
        .update_page(UpdatePage {
            id: id.clone(),
            expected_revision: 1,
            title: Some("Updated integration page".into()),
            ..UpdatePage::default()
        })
        .expect("update page optimistically");
    assert_eq!(updated.revision, 2);
    assert!(matches!(
        wiki.update_page(UpdatePage {
            id: id.clone(),
            expected_revision: 1,
            body: Some("stale write".into()),
            ..UpdatePage::default()
        }),
        Err(WikiError::Conflict(WikiConflictError(_)))
    ));

    let section = wiki
        .create_section(CreateSection {
            page_id: id.clone(),
            id: "verify".into(),
            title: "Verify".into(),
            body: "Before update".into(),
            actor: None,
            message: None,
        })
        .expect("create section");
    assert_eq!(section.revision, 1);
    assert!(matches!(
        wiki.update_section(UpdateSection {
            page_id: id.clone(),
            id: "missing-section".into(),
            expected_revision: 1,
            body: Some("Missing".into()),
            ..UpdateSection::default()
        }),
        Err(WikiError::NotFound(_))
    ));
    let section = wiki
        .update_section(UpdateSection {
            page_id: id.clone(),
            id: section.id,
            expected_revision: 1,
            body: Some("After update".into()),
            ..UpdateSection::default()
        })
        .expect("update section");
    assert_eq!(section.revision, 2);

    let page = wiki
        .query_page(&id)
        .expect("read page")
        .expect("active page");
    let sections = page.sections.expect("query includes sections");
    assert_eq!(sections.len(), 1);
    assert_eq!(sections[0].body, "After update");

    let deleted_section = wiki
        .delete_section(DeleteSection {
            page_id: id.clone(),
            id: section.id,
            expected_revision: 2,
            actor: None,
            message: None,
        })
        .expect("soft-delete section");
    assert_eq!(deleted_section.revision, 3);
    let page_after_section_delete = wiki.query_page(&id).unwrap().unwrap();
    assert!(page_after_section_delete.sections.unwrap().is_empty());
    let revision = page_after_section_delete.revision;

    let history = wiki.history(&id).expect("history remains readable");
    assert_eq!(history.len(), 5);
    assert!(history.iter().any(|edit| {
        edit.target == "page"
            && edit.operation == "create"
            && edit.source_paths == Some(vec!["src/main.rs".into()])
            && edit.source_revision.as_deref() == Some(source_revision.as_str())
    }));

    let deleted_page = wiki
        .delete_page(DeleteItem {
            id: id.clone(),
            expected_revision: revision,
            actor: None,
            message: None,
        })
        .expect("soft-delete page");
    assert_eq!(deleted_page.revision, revision + 1);
    assert!(wiki.query_page(&id).unwrap().is_none());
    assert_eq!(wiki.history(&id).unwrap().len(), 6);
    drop(wiki);
    drop(server);
    let server = DoltServer::start(data_root.path()).expect("restart existing Dolt database");
    let wiki = Wiki::new(server.pool().clone());
    assert_eq!(wiki.history(&id).unwrap().len(), 6);
}
#[test]
fn markdown_import_rolls_back_every_write_when_a_later_page_is_invalid() {
    if !dolt_available() {
        eprintln!("Skipping Dolt integration test; install Dolt or set SOURCE_WIKI_DOLT_BIN");
        return;
    }

    let data_root = tempfile::tempdir().expect("create isolated Dolt data root");
    let server = DoltServer::start(data_root.path()).expect("start local Dolt SQL server");
    let wiki = server.wiki();
    wiki.create_page(CreatePage {
        id: "a-first".into(),
        title: "First".into(),
        quadrant: Quadrant::Tutorial,
        body: "Database version".into(),
        description: None,
        source_paths: None,
        source_revision: None,
        verified_at: None,
        actor: None,
        message: None,
    })
    .expect("create page that will be updated before the failing import");

    let docs = tempfile::tempdir().expect("create temporary documentation directory");
    let tutorials = docs.path().join("tutorials");
    fs::create_dir_all(&tutorials).expect("create tutorials directory");
    fs::write(
        tutorials.join("a-first.md"),
        "---\nid: \"a-first\"\ntitle: \"First\"\nrevision: 1\nquadrant: tutorial\n---\n\nImported version",
    )
    .expect("write valid page import");
    fs::write(
        tutorials.join("z-invalid.md"),
        "---\nid: \"z-invalid\"\ntitle: \"Invalid\\nTitle\"\nrevision: 1\nquadrant: tutorial\n---\n\nInvalid page",
    )
    .expect("write invalid page import");

    let sync = WikiMarkdownSync::new(&wiki, docs.path());
    assert!(matches!(
        sync.import(),
        Err(SyncError::Wiki(WikiError::Validation(_)))
    ));
    let unchanged = wiki.query_page("a-first").unwrap().unwrap();
    assert_eq!(unchanged.body, "Database version");
    assert_eq!(unchanged.revision, 1);
    assert!(wiki.query_page("z-invalid").unwrap().is_none());
}
#[test]
fn source_wiki_binary_runs_init_crud_and_prime_json() {
    if !dolt_available() {
        eprintln!("Skipping Dolt integration test; install Dolt or set SOURCE_WIKI_DOLT_BIN");
        return;
    }

    let project = tempfile::tempdir().expect("create temporary project");
    let executable = env!("CARGO_BIN_EXE_source-wiki");
    let run = |args: &[&str]| {
        Command::new(executable)
            .current_dir(project.path())
            .env_remove("DOLT_DATA_DIR")
            .args(args)
            .output()
            .expect("run source-wiki")
    };

    let initialized = run(&["init", "rust"]);
    assert!(
        initialized.status.success(),
        "{}",
        String::from_utf8_lossy(&initialized.stderr)
    );
    let created = run(&[
        "add",
        r#"{"id":"cli-page","title":"CLI page","quadrant":"tutorial","body":"CLI body","description":"CLI summary"}"#,
    ]);
    assert!(
        created.status.success(),
        "{}",
        String::from_utf8_lossy(&created.stderr)
    );
    let read = run(&["read", "cli-page"]);
    assert!(
        read.status.success(),
        "{}",
        String::from_utf8_lossy(&read.stderr)
    );
    let page: source_explainer::Page = serde_json::from_slice(&read.stdout).unwrap();
    assert_eq!(page.body, "CLI body");

    let prime = run(&["prime", "--json"]);
    assert!(
        prime.status.success(),
        "{}",
        String::from_utf8_lossy(&prime.stderr)
    );
    let report: source_explainer::prime::PrimeReport =
        serde_json::from_slice(&prime.stdout).unwrap();
    assert_eq!(report.pages.len(), 1);
    assert_eq!(report.pages[0].id, "cli-page");
}
