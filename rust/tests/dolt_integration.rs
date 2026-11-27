use source_explainer::{
    CreatePage, CreateSection, DeleteItem, DeleteSection, DoltServer, Quadrant, UpdatePage,
    UpdateSection, Wiki, WikiConflictError, WikiError,
};
use std::{env, path::PathBuf, process::Command};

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
