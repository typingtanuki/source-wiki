use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use thiserror::Error;
use uuid::Uuid;

const START_MARKER: &str = "<!-- BEGIN SOURCE-WIKI MANAGED INSTRUCTIONS -->";
const END_MARKER: &str = "<!-- END SOURCE-WIKI MANAGED INSTRUCTIONS -->";
const MANAGED_BLOCK: &str = concat!(
    "<!-- BEGIN SOURCE-WIKI MANAGED INSTRUCTIONS -->\n",
    "## Source Wiki\n\n",
    "Run `source-wiki init [technology ...]` to initialize the local database and replace its technology-hint list stored in Dolt; rerun it with the desired complete list, or with no names to clear the list. `typescript` and `java` enable their matching prime hints. Then run `source-wiki prime` before answering project questions. Use `source-wiki list` and `source-wiki read` to inspect pages. Manage page and section content only through `source-wiki add`, `update-page`, `delete`, `create-section`, `update-section`, and `delete-section`; read first and pass the current revision. Include a short description when creating or updating a page; ask for one if needed.\n\n",
    "Run `source-wiki generate` to render all Source Wiki pages under `docs/` (Diátaxis folders: `tutorials/`, `how-tos/`, `reference/`, `explanations/`). Never directly create, edit, rename, or delete generated Markdown files or frontmatter. `source-wiki update [docs-directory]` imports Markdown with Source Wiki metadata. For metadata-free legacy documents, preview with `source-wiki update --legacy --dry-run [docs-directory]`, then apply with `source-wiki update --legacy [docs-directory]` only when the migration is explicitly requested. Update is never the normal authoring workflow.\n\n",
    "Organize links in the root README under the four Diátaxis headings. The root README is for onboarding and navigation; keep each other page mono-thematic. For any folder `aaa` under `docs/` containing more than one Markdown page in its subtree, create the sibling `aaa.md` as a table of contents with links and short descriptions; put topic content in separate pages.\n",
    "<!-- END SOURCE-WIKI MANAGED INSTRUCTIONS -->"
);

#[derive(Debug, Error)]
pub enum InstructionError {
    #[error("failed to access instructions at {path}: {source}")]
    Io {
        path: PathBuf,
        source: std::io::Error,
    },
    #[error("Both AGENTS.md and agents.md exist; choose one before running source-wiki init")]
    AmbiguousFiles,
    #[error("Refusing to modify non-file instructions at {0}")]
    NotRegularFile(PathBuf),
    #[error("Source Wiki instruction markers are incomplete in {0}")]
    IncompleteMarkers(PathBuf),
    #[error("Multiple Source Wiki instruction sections found in {0}")]
    MultipleBlocks(PathBuf),
}

pub fn update_agent_instructions(
    project_root: impl AsRef<Path>,
) -> Result<PathBuf, InstructionError> {
    let root = project_root.as_ref();
    let candidates = [root.join("AGENTS.md"), root.join("agents.md")];
    let mut existing = Vec::new();
    for candidate in candidates {
        match fs::symlink_metadata(&candidate) {
            Ok(metadata) => {
                if !existing
                    .iter()
                    .any(|(_, previous)| same_file(previous, &metadata))
                {
                    existing.push((candidate, metadata));
                }
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(source) => {
                return Err(InstructionError::Io {
                    path: candidate,
                    source,
                });
            }
        }
    }
    if existing.len() > 1 {
        return Err(InstructionError::AmbiguousFiles);
    }

    let (path, metadata) = existing
        .pop()
        .map(|(path, metadata)| (path, Some(metadata)))
        .unwrap_or_else(|| (root.join("AGENTS.md"), None));
    let existed = metadata.is_some();
    let mut contents = String::new();
    if let Some(metadata) = metadata {
        if metadata.file_type().is_symlink() || !metadata.is_file() {
            return Err(InstructionError::NotRegularFile(path));
        }
        contents = fs::read_to_string(&path).map_err(|source| InstructionError::Io {
            path: path.clone(),
            source,
        })?;
    }

    let starts: Vec<_> = contents
        .match_indices(START_MARKER)
        .map(|(i, _)| i)
        .collect();
    let ends: Vec<_> = contents.match_indices(END_MARKER).map(|(i, _)| i).collect();
    let updated = if starts.is_empty() && ends.is_empty() {
        let separator = if contents.is_empty() || contents.ends_with('\n') {
            if contents.is_empty() { "" } else { "\n" }
        } else {
            "\n\n"
        };
        format!("{contents}{separator}{MANAGED_BLOCK}\n")
    } else {
        if starts.len() != 1 || ends.len() != 1 || ends[0] < starts[0] {
            return Err(if starts.len() > 1 || ends.len() > 1 {
                InstructionError::MultipleBlocks(path)
            } else {
                InstructionError::IncompleteMarkers(path)
            });
        }
        let start = starts[0];
        let end = ends[0] + END_MARKER.len();
        if &contents[start..end] == MANAGED_BLOCK {
            return Ok(path);
        }
        format!(
            "{}{}{}",
            &contents[..start],
            MANAGED_BLOCK,
            &contents[end..]
        )
    };

    if existed {
        replace_file(&path, updated.as_bytes())?;
    } else {
        write_new_file(&path, updated.as_bytes())?;
    }
    Ok(path)
}

#[cfg(unix)]
fn same_file(left: &fs::Metadata, right: &fs::Metadata) -> bool {
    use std::os::unix::fs::MetadataExt;
    left.dev() == right.dev() && left.ino() == right.ino()
}

#[cfg(windows)]
fn same_file(left: &fs::Metadata, right: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    left.volume_serial_number() == right.volume_serial_number()
        && left.file_index() == right.file_index()
}

#[cfg(not(any(unix, windows)))]
fn same_file(_left: &fs::Metadata, _right: &fs::Metadata) -> bool {
    false
}

fn write_new_file(path: &Path, contents: &[u8]) -> Result<(), InstructionError> {
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|source| InstructionError::Io {
            path: path.to_path_buf(),
            source,
        })?;
    file.write_all(contents)
        .map_err(|source| InstructionError::Io {
            path: path.to_path_buf(),
            source,
        })
}

fn replace_file(path: &Path, contents: &[u8]) -> Result<(), InstructionError> {
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    let temporary = parent.join(format!(".{}.tmp", Uuid::new_v4()));
    let result = (|| {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(|source| InstructionError::Io {
                path: temporary.clone(),
                source,
            })?;
        file.write_all(contents)
            .map_err(|source| InstructionError::Io {
                path: temporary.clone(),
                source,
            })?;
        drop(file);
        fs::rename(&temporary, path).map_err(|source| InstructionError::Io {
            path: path.to_path_buf(),
            source,
        })
    })();
    let _ = fs::remove_file(&temporary);
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn preserves_user_text_and_updates_managed_block_idempotently() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join("AGENTS.md");
        fs::write(&path, "# Project\n\nKeep local rules.\n").unwrap();
        assert_eq!(update_agent_instructions(root.path()).unwrap(), path);
        let first = fs::read_to_string(&path).unwrap();
        assert!(first.contains("Keep local rules."));
        assert!(first.contains("source-wiki prime"));
        assert!(first.contains("source-wiki update --legacy --dry-run"));
        update_agent_instructions(root.path()).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), first);
    }

    #[test]
    fn rejects_incomplete_or_duplicate_markers() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join("AGENTS.md");
        fs::write(&path, format!("{START_MARKER}\npartial\n")).unwrap();
        assert!(matches!(
            update_agent_instructions(root.path()),
            Err(InstructionError::IncompleteMarkers(_))
        ));
        fs::write(
            &path,
            format!("{MANAGED_BLOCK}\n{START_MARKER}\n{MANAGED_BLOCK}"),
        )
        .unwrap();
        assert!(matches!(
            update_agent_instructions(root.path()),
            Err(InstructionError::MultipleBlocks(_))
        ));
    }

    #[cfg(unix)]
    #[test]
    fn refuses_to_modify_symlinked_instructions() {
        use std::os::unix::fs::symlink;
        let root = tempfile::tempdir().unwrap();
        let target = root.path().join("real.md");
        fs::write(&target, "# Existing\n").unwrap();
        symlink(&target, root.path().join("AGENTS.md")).unwrap();
        assert!(matches!(
            update_agent_instructions(root.path()),
            Err(InstructionError::NotRegularFile(_))
        ));
        assert_eq!(fs::read_to_string(target).unwrap(), "# Existing\n");
    }
    #[cfg(unix)]
    #[test]
    fn treats_hard_linked_instruction_aliases_as_one_file() {
        let root = tempfile::tempdir().unwrap();
        let agents = root.path().join("AGENTS.md");
        let alias = root.path().join("agents.md");
        fs::write(&agents, "# Project\n").unwrap();
        fs::hard_link(&agents, &alias).unwrap();

        assert_eq!(update_agent_instructions(root.path()).unwrap(), agents);
        assert!(fs::read_to_string(agents).unwrap().contains(START_MARKER));
        assert_eq!(fs::read_to_string(alias).unwrap(), "# Project\n");
    }
}
