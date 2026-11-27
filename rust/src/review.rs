use crate::wiki::{PageForReview, Wiki, WikiError};
use chrono::{DateTime, Utc};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::process::Command;
use thiserror::Error;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewQueueItem {
    pub id: String,
    pub title: String,
    pub source_paths: Vec<String>,
    pub source_revision: String,
    pub verified_at: DateTime<Utc>,
    pub changed_paths: Vec<String>,
    pub review_note: String,
}

#[derive(Debug, Error)]
pub enum ReviewError {
    #[error(transparent)]
    Wiki(#[from] WikiError),
    #[error("Cannot compare verified source revision {revision} with this working tree: {message}")]
    Compare { revision: String, message: String },
    #[error("Cannot inspect untracked source files in {root}: {message}")]
    Untracked { root: String, message: String },
}

fn git_paths(args: &[&str], root: &Path) -> Result<Vec<String>, String> {
    let output = Command::new("git")
        .args(args)
        .current_dir(root)
        .output()
        .map_err(|error| error.to_string())?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_owned());
    }
    Ok(output
        .stdout
        .split(|byte| *byte == 0)
        .filter(|path| !path.is_empty())
        .map(|path| String::from_utf8_lossy(path).into_owned())
        .collect())
}

/// Return source-provenance pages whose referenced files differ from verification.
pub fn build_review_queue(
    wiki: &Wiki,
    project_root: impl AsRef<Path>,
) -> Result<Vec<ReviewQueueItem>, ReviewError> {
    let pages = wiki.search_pages_for_review()?;
    build_review_queue_for_pages(&pages, project_root)
}

/// File-system and Git portion of review queue generation, exposed for callers with queried pages.
pub fn build_review_queue_for_pages(
    pages: &[PageForReview],
    project_root: impl AsRef<Path>,
) -> Result<Vec<ReviewQueueItem>, ReviewError> {
    if !pages.iter().any(|page| !page.source_paths.is_empty()) {
        return Ok(Vec::new());
    }
    let root = project_root.as_ref();
    let mut changes_by_revision: BTreeMap<&str, BTreeSet<String>> = BTreeMap::new();
    for page in pages {
        if changes_by_revision.contains_key(page.source_revision.as_str()) {
            continue;
        }
        let paths = git_paths(
            &[
                "diff",
                "--no-relative",
                "--name-only",
                "--no-renames",
                "-z",
                &page.source_revision,
            ],
            root,
        )
        .map_err(|message| ReviewError::Compare {
            revision: page.source_revision.clone(),
            message,
        })?;
        changes_by_revision.insert(&page.source_revision, paths.into_iter().collect());
    }
    let untracked = git_paths(
        &[
            "ls-files",
            "--others",
            "--exclude-standard",
            "--full-name",
            "-z",
        ],
        root,
    )
    .map_err(|message| ReviewError::Untracked {
        root: root.display().to_string(),
        message,
    })?;
    for paths in changes_by_revision.values_mut() {
        paths.extend(untracked.iter().cloned());
    }
    let review_note = "Referenced sources changed since verification; review the page, as this does not establish that its content is incorrect.";
    Ok(pages
        .iter()
        .filter_map(|page| {
            let changed = changes_by_revision.get(page.source_revision.as_str())?;
            let changed_paths: Vec<_> = page
                .source_paths
                .iter()
                .filter(|path| changed.contains(*path))
                .cloned()
                .collect();
            (!changed_paths.is_empty()).then(|| ReviewQueueItem {
                id: page.id.clone(),
                title: page.title.clone(),
                source_paths: page.source_paths.clone(),
                source_revision: page.source_revision.clone(),
                verified_at: page.verified_at.clone(),
                changed_paths,
                review_note: review_note.to_owned(),
            })
        })
        .collect())
}
