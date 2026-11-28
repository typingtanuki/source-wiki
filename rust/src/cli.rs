use crate::{
    agent_instructions::update_agent_instructions,
    audit::audit_documentation,
    prime::{build_prime_report, render_prime_json, render_prime_markdown},
    review::build_review_queue,
    server::{DoltServer, DATABASE, LEGACY_DATABASE},
    sync::WikiMarkdownSync,
    wiki::{
        CreatePage, CreateSection, DeleteItem, DeleteSection, Quadrant, UpdatePage, UpdateSection,
        WikiError, WikiNotFoundError, normalize_technologies,
    },
};
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::{Map, Value};
use std::error::Error;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

const USAGE: &str = "Usage: source-wiki <command> [options]\n\nCommands:\n  init [technology ...]\n  prime [--json]\n  review\n  audit [project-directory]\n  list [search text]\n  read <page-id>\n  add '<page-json>'\n  delete <page-id>\n  generate [output-directory]\n  update [--legacy] [--dry-run] [docs-directory]\n  update-page '<page-json>'\n  create-section '<section-json>'\n  update-section '<section-json>'\n  delete-section <page-id> <section-id> <expected-revision>\n  history <page-id>\n\nUse 'source-wiki help <command>' for command-specific help.";

fn command_help(command: &str) -> Option<&'static str> {
    Some(match command {
        "init" => {
            "Usage: source-wiki init [technology ...]\nInitialize the current project's local wiki database, update managed agent instructions, and replace the Dolt technology hints with this list. No technologies clears the configured hints."
        }
        "setup" => {
            "Usage: source-wiki setup\nLegacy alias for initializing and migrating the local wiki database."
        }
        "prime" => {
            "Usage: source-wiki prime [--json]\nMigrate the initialized local database if needed, then print each active page's quadrant, name, and optional short description with authoring guidance. Page and section bodies are omitted."
        }
        "review" => {
            "Usage: source-wiki review\nList pages whose recorded source files changed since their verification commit. A review listing is not evidence that the page is incorrect."
        }
        "audit" => {
            "Usage: source-wiki audit [project-directory]\nAudit documentation without modifying files or accessing the database; print a JSON report. Defaults to the current directory."
        }
        "list" => {
            "Usage: source-wiki list [search-text]\nList active pages; an optional term searches page IDs, titles, and bodies."
        }
        "read" => "Usage: source-wiki read <page-id>\nPrint an active page and its sections.",
        "get" => "Usage: source-wiki get <page-id>\nAlias for read.",
        "add" => {
            "Usage: source-wiki add '<page-json>'\nCreate a page. JSON fields: id, title, quadrant, body, and optional description."
        }
        "create-page" => {
            "Usage: source-wiki create-page '<page-json>'\nAlias for add. JSON fields: id, title, quadrant, body, and optional description."
        }
        "delete" => {
            "Usage: source-wiki delete <page-id>\nSoft-delete an active page using its current revision."
        }
        "delete-page" => {
            "Usage: source-wiki delete-page '<page-json>'\nSoft-delete a page using JSON fields id and expectedRevision."
        }
        "update-page" => {
            "Usage: source-wiki update-page '<page-json>'\nUpdate a page using JSON fields id, expectedRevision, and at least one changed field; description is optional."
        }
        "generate" => {
            "Usage: source-wiki generate [output-directory]\nRender active wiki pages and sections as Markdown; defaults to ./docs."
        }
        "update" => {
            "Usage: source-wiki update [--legacy] [--dry-run] [docs-directory]\nImport Markdown then regenerate the projection. Without --legacy, files require Source Wiki frontmatter.\n--legacy infers page/section IDs from filenames and titles from H1 headings (or filenames).\n--dry-run previews legacy changes without writing to the database or filesystem; it requires --legacy."
        }
        "create-section" => {
            "Usage: source-wiki create-section '<section-json>'\nCreate a section. JSON fields: pageId, id, title, body."
        }
        "update-section" => {
            "Usage: source-wiki update-section '<section-json>'\nUpdate a section using JSON fields pageId, id, expectedRevision, and at least one changed field."
        }
        "delete-section" => {
            "Usage: source-wiki delete-section <page-id> <section-id> <expected-revision>\nSoft-delete a section using its current revision."
        }
        "history" => "Usage: source-wiki history <page-id>\nList the edit history for a page.",
        _ => return None,
    })
}

fn invalid(message: impl Into<String>) -> Box<dyn Error> {
    Box::new(io::Error::new(io::ErrorKind::InvalidInput, message.into()))
}

fn output(text: &str) -> io::Result<()> {
    let mut stdout = io::stdout().lock();
    stdout.write_all(text.as_bytes())?;
    stdout.write_all(b"\n")
}

fn json_output(value: &impl Serialize) -> Result<(), Box<dyn Error>> {
    output(&serde_json::to_string_pretty(value)?)?;
    Ok(())
}

fn validate_flags(command: &str, args: &[String]) -> Result<(), Box<dyn Error>> {
    let allowed: &[&str] = match command {
        "prime" => &["--json"],
        "update" => &["--legacy", "--dry-run"],
        _ => &[],
    };
    for arg in args {
        if arg.starts_with('-')
            && arg != "--help"
            && arg != "-h"
            && !allowed.contains(&arg.as_str())
        {
            return Err(invalid(format!("Unknown flag for {command}: {arg}")));
        }
    }
    Ok(())
}

fn require_count(args: &[String], count: usize, usage: &str) -> Result<(), Box<dyn Error>> {
    if args.len() == count {
        Ok(())
    } else {
        Err(invalid(usage))
    }
}

fn required_arg<'a>(value: Option<&'a String>, usage: &str) -> Result<&'a str, Box<dyn Error>> {
    value.map(String::as_str).ok_or_else(|| invalid(usage))
}

fn object<'a>(value: &'a Value, usage: &str) -> Result<&'a Map<String, Value>, Box<dyn Error>> {
    value.as_object().ok_or_else(|| invalid(usage))
}

fn required_string(object: &Map<String, Value>, key: &str) -> Result<String, Box<dyn Error>> {
    object
        .get(key)
        .and_then(Value::as_str)
        .map(str::to_owned)
        .ok_or_else(|| invalid(format!("Expected a string field: {key}")))
}

fn optional_string(
    object: &Map<String, Value>,
    key: &str,
) -> Result<Option<String>, Box<dyn Error>> {
    match object.get(key) {
        None => Ok(None),
        Some(Value::String(value)) => Ok(Some(value.clone())),
        Some(_) => Err(invalid(format!("Expected an optional string field: {key}"))),
    }
}

fn nullable_field<T: DeserializeOwned>(
    object: &Map<String, Value>,
    key: &str,
) -> Result<Option<Option<T>>, Box<dyn Error>> {
    match object.get(key) {
        None => Ok(None),
        Some(Value::Null) => Ok(Some(None)),
        Some(value) => serde_json::from_value(value.clone())
            .map(Some)
            .map_err(Into::into),
    }
}

fn required_revision(object: &Map<String, Value>, key: &str) -> Result<u32, Box<dyn Error>> {
    let revision = object
        .get(key)
        .and_then(Value::as_u64)
        .filter(|value| *value > 0 && *value <= u32::MAX as u64)
        .ok_or_else(|| invalid(format!("Expected a positive integer field: {key}")))?;
    Ok(revision as u32)
}

fn parse_quadrant(object: &Map<String, Value>) -> Result<Quadrant, Box<dyn Error>> {
    let value = required_string(object, "quadrant")?;
    value.parse().map_err(Into::into)
}

fn parse_page(value: &Value) -> Result<CreatePage, Box<dyn Error>> {
    let object = object(value, "Expected a page JSON object")?;
    Ok(CreatePage {
        id: required_string(object, "id")?,
        title: required_string(object, "title")?,
        quadrant: parse_quadrant(object)?,
        body: required_string(object, "body")?,
        description: optional_string(object, "description")?,
        source_paths: nullable_field(object, "sourcePaths")?,
        source_revision: nullable_field(object, "sourceRevision")?,
        verified_at: nullable_field(object, "verifiedAt")?,
        actor: optional_string(object, "actor")?,
        message: optional_string(object, "message")?,
    })
}

fn parse_page_update(value: &Value) -> Result<UpdatePage, Box<dyn Error>> {
    let object = object(value, "Expected a page JSON object")?;
    Ok(UpdatePage {
        id: required_string(object, "id")?,
        expected_revision: required_revision(object, "expectedRevision")?,
        title: optional_string(object, "title")?,
        quadrant: match object.get("quadrant") {
            None => None,
            Some(value) => Some(
                value
                    .as_str()
                    .ok_or_else(|| invalid("Expected a string field: quadrant"))?
                    .parse()?,
            ),
        },
        body: optional_string(object, "body")?,
        description: nullable_field(object, "description")?,
        source_paths: nullable_field(object, "sourcePaths")?,
        source_revision: nullable_field(object, "sourceRevision")?,
        verified_at: nullable_field(object, "verifiedAt")?,
        actor: optional_string(object, "actor")?,
        message: optional_string(object, "message")?,
    })
}

fn parse_delete_page(value: &Value) -> Result<DeleteItem, Box<dyn Error>> {
    let object = object(value, "Expected a page JSON object")?;
    Ok(DeleteItem {
        id: required_string(object, "id")?,
        expected_revision: required_revision(object, "expectedRevision")?,
        actor: optional_string(object, "actor")?,
        message: optional_string(object, "message")?,
    })
}

fn parse_create_section(value: &Value) -> Result<CreateSection, Box<dyn Error>> {
    let object = object(value, "Expected a section JSON object")?;
    Ok(CreateSection {
        page_id: required_string(object, "pageId")?,
        id: required_string(object, "id")?,
        title: required_string(object, "title")?,
        body: required_string(object, "body")?,
        actor: optional_string(object, "actor")?,
        message: optional_string(object, "message")?,
    })
}

fn parse_update_section(value: &Value) -> Result<UpdateSection, Box<dyn Error>> {
    let object = object(value, "Expected a section JSON object")?;
    Ok(UpdateSection {
        page_id: required_string(object, "pageId")?,
        id: required_string(object, "id")?,
        expected_revision: required_revision(object, "expectedRevision")?,
        title: optional_string(object, "title")?,
        body: optional_string(object, "body")?,
        actor: optional_string(object, "actor")?,
        message: optional_string(object, "message")?,
    })
}

fn parse_delete_section(
    page_id: &str,
    section_id: &str,
    revision: &str,
) -> Result<DeleteSection, Box<dyn Error>> {
    let expected_revision = revision
        .parse::<u32>()
        .ok()
        .filter(|value| *value > 0)
        .ok_or_else(|| invalid("expected-revision must be a positive integer"))?;
    Ok(DeleteSection {
        page_id: page_id.to_owned(),
        id: section_id.to_owned(),
        expected_revision,
        actor: None,
        message: None,
    })
}

fn parse_json(argument: Option<&String>) -> Result<Value, Box<dyn Error>> {
    let input = required_arg(argument, "Expected a JSON argument")?;
    Ok(serde_json::from_str(input)?)
}

fn local_data_directory(project_root: &Path) -> PathBuf {
    let configured = std::env::var_os("DOLT_DATA_DIR").unwrap_or_else(|| ".source-wiki".into());
    let configured = PathBuf::from(configured);
    if configured.is_absolute() {
        configured
    } else {
        project_root.join(configured)
    }
}

fn require_initialized_database(data_root: &Path) -> Result<(), Box<dyn Error>> {
    let current_database = data_root.join(DATABASE).join(".dolt").is_dir();
    let legacy_database = data_root.join(LEGACY_DATABASE).join(".dolt").is_dir();
    let legacy_root_database = data_root
        .file_name()
        .and_then(|name| name.to_str())
        == Some(".source-wiki")
        && data_root
            .with_file_name(".dolt")
            .join(LEGACY_DATABASE)
            .join(".dolt")
            .is_dir();
    if !current_database && !legacy_database && !legacy_root_database {
        return Err(invalid(
            "Local wiki database not found; run `source-wiki init` first",
        ));
    }
    Ok(())
}

fn parse_update_args(args: &[String]) -> Result<(bool, bool, Option<&str>), Box<dyn Error>> {
    let legacy = args.iter().any(|arg| arg == "--legacy");
    let dry_run = args.iter().any(|arg| arg == "--dry-run");
    if dry_run && !legacy {
        return Err(invalid("--dry-run is available only with update --legacy"));
    }
    let directories: Vec<_> = args
        .iter()
        .filter(|arg| arg.as_str() != "--legacy" && arg.as_str() != "--dry-run")
        .map(String::as_str)
        .collect();
    if directories.len() > 1 {
        return Err(invalid(
            "update accepts at most one documentation directory",
        ));
    }
    Ok((legacy, dry_run, directories.first().copied()))
}

fn print_command_help(command: Option<&str>) -> Result<(), Box<dyn Error>> {
    let text = match command {
        None => USAGE.to_owned(),
        Some(command) => command_help(command)
            .ok_or_else(|| invalid(format!("Unknown command: {command}\n\n{USAGE}")))?
            .to_owned(),
    };
    output(&text)?;
    Ok(())
}

pub fn run(args: Vec<String>) -> Result<(), Box<dyn Error>> {
    let Some(command) = args.first().map(String::as_str) else {
        return print_command_help(None);
    };
    let rest = &args[1..];
    if command == "--help" || command == "-h" {
        return print_command_help(None);
    }
    if command.starts_with('-') {
        return Err(invalid(format!("Unknown flag: {command}")));
    }
    validate_flags(command, rest)?;
    if command == "help" {
        if rest.len() > 1 {
            return Err(invalid("Usage: source-wiki help [command]"));
        }
        return print_command_help(rest.first().map(String::as_str));
    }
    if rest.iter().any(|arg| arg == "--help" || arg == "-h") {
        return print_command_help(Some(command));
    }

    let project_root = std::env::current_dir()?;
    let data_root = local_data_directory(&project_root);
    match command {
        "init" => {
            let technologies = normalize_technologies(rest)?;
            let server = DoltServer::start(&data_root)?;
            let wiki = server.wiki();
            wiki.replace_project_technologies(&technologies)?;
            drop(wiki);
            drop(server);
            let instructions_path = update_agent_instructions(&project_root)?;
            output(&format!(
                "Initialized local wiki at {}; configured technologies: {}; updated {}",
                data_root.display(),
                if technologies.is_empty() {
                    "(none)".into()
                } else {
                    technologies.join(", ")
                },
                instructions_path.display()
            ))?;
            Ok(())
        }
        "setup" => {
            if !rest.is_empty() {
                return Err(invalid("setup accepts no arguments"));
            }
            let server = DoltServer::start(&data_root)?;
            drop(server);
            Ok(())
        }
        "prime" => {
            if rest.len() > 1 || rest.first().is_some_and(|arg| arg != "--json") {
                return Err(invalid("prime accepts only the optional --json flag"));
            }
            require_initialized_database(&data_root)?;
            let server = DoltServer::start(&data_root)?;
            let wiki = server.wiki();
            let technologies = wiki.project_technologies()?;
            let report = build_prime_report(&wiki, &technologies)?;
            let text = if rest.first().is_some_and(|arg| arg == "--json") {
                render_prime_json(&report)?
            } else {
                render_prime_markdown(&report)
            };
            output(&text)?;
            Ok(())
        }
        "review" => {
            if !rest.is_empty() {
                return Err(invalid("review accepts no arguments"));
            }
            require_initialized_database(&data_root)?;
            let server = DoltServer::start(&data_root)?;
            let queue = build_review_queue(&server.wiki(), &project_root)?;
            json_output(&queue)
        }
        "audit" => {
            if rest.len() > 1 {
                return Err(invalid("audit accepts at most one project directory"));
            }
            let directory = rest.first().map(String::as_str).unwrap_or(".");
            let report = audit_documentation(project_root.join(directory))?;
            json_output(&report)
        }
        "generate" => {
            if rest.len() > 1 {
                return Err(invalid("generate accepts at most one output directory"));
            }
            require_initialized_database(&data_root)?;
            let output_directory = rest
                .first()
                .map_or_else(|| project_root.join("docs"), |path| project_root.join(path));
            let server = DoltServer::start(&data_root)?;
            let wiki = server.wiki();
            let pages = wiki.search_pages("")?;
            WikiMarkdownSync::new(&wiki, &output_directory).export()?;
            output(&format!(
                "Generated Markdown for {} page(s) in {}",
                pages.len(),
                output_directory.display()
            ))
            .map_err(Into::into)
        }
        "update" => {
            let (legacy, dry_run, directory) = parse_update_args(rest)?;
            let requested_directory =
                directory.map_or_else(|| project_root.join("docs"), |path| project_root.join(path));
            let nested_docs = requested_directory.join("docs");
            let markdown_root = if nested_docs.is_dir() {
                nested_docs
            } else {
                requested_directory
            };
            if dry_run {
                require_initialized_database(&data_root)?;
            }
            let server = DoltServer::start(&data_root)?;
            let wiki = server.wiki();
            let sync = WikiMarkdownSync::new(&wiki, &markdown_root);
            if dry_run {
                let preview = sync.preview_legacy_import()?;
                output(&format!(
                    "Legacy import preview for {} page(s) from {} (no changes applied)\n{}",
                    preview.len(),
                    markdown_root.display(),
                    serde_json::to_string_pretty(&preview)?
                ))?;
            } else {
                let changed = if legacy {
                    sync.import_legacy()?
                } else {
                    sync.import()?
                };
                sync.export()?;
                output(&format!(
                    "Imported {} changed item(s) from {}",
                    changed.len(),
                    markdown_root.display()
                ))?;
            }
            Ok(())
        }
        "list" | "read" | "get" | "add" | "create-page" | "delete" | "delete-page"
        | "update-page" | "history" | "create-section" | "update-section" | "delete-section" => {
            let server = DoltServer::start(&data_root)?;
            let wiki = server.wiki();
            let result = match command {
                "list" => {
                    if rest.len() > 1 {
                        return Err(invalid("list accepts at most one search term"));
                    }
                    serde_json::to_value(
                        wiki.search_pages(rest.first().map(String::as_str).unwrap_or(""))?,
                    )?
                }
                "read" | "get" => {
                    require_count(rest, 1, "Usage: source-wiki read <page-id>")?;
                    serde_json::to_value(wiki.query_page(required_arg(
                        rest.first(),
                        "Usage: source-wiki read <page-id>",
                    )?)?)?
                }
                "add" | "create-page" => {
                    require_count(rest, 1, "Usage: source-wiki add '<page-json>'")?;
                    let input = parse_page(&parse_json(rest.first())?)?;
                    serde_json::to_value(wiki.create_page(input)?)?
                }
                "delete" => {
                    let id = required_arg(rest.first(), "Usage: source-wiki delete <page-id>")?;
                    let page = wiki
                        .query_page(id)?
                        .ok_or_else(|| WikiError::NotFound(WikiNotFoundError(id.to_owned())))?;
                    serde_json::to_value(wiki.delete_page(DeleteItem {
                        id: page.id,
                        expected_revision: page.revision,
                        actor: None,
                        message: None,
                    })?)?
                }
                "delete-page" => {
                    require_count(rest, 1, "Usage: source-wiki delete-page '<page-json>'")?;
                    serde_json::to_value(
                        wiki.delete_page(parse_delete_page(&parse_json(rest.first())?)?)?,
                    )?
                }
                "update-page" => {
                    require_count(rest, 1, "Usage: source-wiki update-page '<page-json>'")?;
                    serde_json::to_value(
                        wiki.update_page(parse_page_update(&parse_json(rest.first())?)?)?,
                    )?
                }
                "history" => {
                    require_count(rest, 1, "Usage: source-wiki history <page-id>")?;
                    serde_json::to_value(wiki.history(required_arg(
                        rest.first(),
                        "Usage: source-wiki history <page-id>",
                    )?)?)?
                }
                "create-section" => {
                    require_count(
                        rest,
                        1,
                        "Usage: source-wiki create-section '<section-json>'",
                    )?;
                    serde_json::to_value(
                        wiki.create_section(parse_create_section(&parse_json(rest.first())?)?)?,
                    )?
                }
                "update-section" => {
                    require_count(
                        rest,
                        1,
                        "Usage: source-wiki update-section '<section-json>'",
                    )?;
                    serde_json::to_value(
                        wiki.update_section(parse_update_section(&parse_json(rest.first())?)?)?,
                    )?
                }
                "delete-section" => {
                    require_count(
                        rest,
                        3,
                        "Usage: source-wiki delete-section <page-id> <section-id> <expected-revision>",
                    )?;
                    let input =
                        parse_delete_section(rest[0].as_str(), rest[1].as_str(), rest[2].as_str())?;
                    serde_json::to_value(wiki.delete_section(input)?)?
                }
                _ => unreachable!(),
            };
            json_output(&result)
        }
        _ => Err(invalid(format!("Unknown command: {command}\n\n{USAGE}"))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn help_documents_workflows_and_aliases() {
        assert!(USAGE.contains("audit [project-directory]"));
        assert!(command_help("update").unwrap().contains("--dry-run"));
        assert!(command_help("prime").unwrap().contains("short description"));
        assert!(
            command_help("create-page")
                .unwrap()
                .contains("Alias for add")
        );
        assert!(command_help("missing").is_none());
    }

    #[test]
    fn update_options_keep_legacy_preview_rules() {
        let args = vec!["--legacy".into(), "--dry-run".into(), "docs".into()];
        assert_eq!(
            parse_update_args(&args).unwrap(),
            (true, true, Some("docs"))
        );
        let args = vec!["--dry-run".into()];
        assert!(
            parse_update_args(&args)
                .unwrap_err()
                .to_string()
                .contains("only with update --legacy")
        );
    }

    #[test]
    fn json_inputs_preserve_nullable_provenance_updates() {
        let value: Value = serde_json::from_str(r#"{"id":"p","expectedRevision":3,"sourcePaths":null,"sourceRevision":null,"verifiedAt":null}"#).unwrap();
        let update = parse_page_update(&value).unwrap();
        assert_eq!(update.source_paths, Some(None));
        assert_eq!(update.source_revision, Some(None));
        assert_eq!(update.verified_at, Some(None));
    }
}
