use serde::Serialize;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Component, Path, PathBuf};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct AuditFinding {
    pub code: String,
    pub path: String,
    pub message: String,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct AuditReport {
    pub findings: Vec<AuditFinding>,
    pub review: Vec<String>,
}

const REQUIRED_DIRECTORIES: &[&str] = &[
    "docs/tutorials",
    "docs/how-tos",
    "docs/reference",
    "docs/explanations",
    "docs/investigations",
];
const REQUIRED_FILES: &[&str] = &[
    "README.md",
    "docs/ROADMAP.md",
    "docs/RELEASE_NOTES.md",
    "docs/reference/dependencies.md",
    "docs/reference/configuration.md",
    "docs/reference/data-models.md",
    "docs/reference/cli.md",
    "docs/reference/repository-map.md",
    "docs/reference/adr.md",
    "docs/explanations/feature-list.md",
];
const README_TARGETS: &[&str] = &[
    "docs/tutorials",
    "docs/how-tos",
    "docs/reference",
    "docs/explanations",
    "docs/investigations",
    "docs/ROADMAP.md",
    "docs/RELEASE_NOTES.md",
    "docs/reference/adr.md",
    "docs/explanations/feature-list.md",
];

fn is_missing(error: &std::io::Error) -> bool {
    matches!(error.kind(), std::io::ErrorKind::NotFound) || error.raw_os_error() == Some(20)
}

fn markdown_files(dir: &Path, out: &mut Vec<PathBuf>) -> std::io::Result<()> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(error) if is_missing(&error) => return Ok(()),
        Err(error) => return Err(error),
    };
    let mut entries = entries.collect::<Result<Vec<_>, _>>()?;
    entries.sort_by_key(|entry| entry.file_name());
    for entry in entries {
        let kind = entry.file_type()?;
        if kind.is_dir() {
            markdown_files(&entry.path(), out)?;
        } else if kind.is_file()
            && entry
                .file_name()
                .to_string_lossy()
                .to_ascii_lowercase()
                .ends_with(".md")
        {
            out.push(entry.path());
        }
    }
    Ok(())
}

fn prose(markdown: &str) -> String {
    let mut fence: Option<(char, usize)> = None;
    let mut result = Vec::new();
    for line in markdown.lines() {
        let trimmed = line.trim_start_matches(' ');
        let marker = if line.len() - trimmed.len() <= 3 {
            trimmed
                .chars()
                .next()
                .filter(|c| *c == '`' || *c == '~')
                .map(|c| (c, trimmed.chars().take_while(|x| *x == c).count()))
        } else {
            None
        };
        if let Some((character, length)) = marker.filter(|(_, length)| *length >= 3) {
            if let Some((open, size)) = fence {
                if character == open && length >= size && trimmed[length..].trim().is_empty() {
                    fence = None;
                }
            } else {
                fence = Some((character, length));
            }
            result.push(String::new());
        } else if fence.is_some() || line.starts_with("    ") || line.starts_with('\t') {
            result.push(String::new());
        } else {
            result.push(strip_inline_code(line));
        }
    }
    result.join("\n")
}

fn strip_inline_code(line: &str) -> String {
    let mut out = String::new();
    let mut chars = line.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '`' {
            let mut count = 1;
            while chars.peek() == Some(&'`') {
                chars.next();
                count += 1;
            }
            let delimiter = "`".repeat(count);
            let remaining: String = chars.clone().collect();
            if let Some(end) = remaining.find(&delimiter) {
                for _ in 0..end + count {
                    chars.next();
                }
            } else {
                out.push_str(&delimiter);
            }
        } else {
            out.push(c);
        }
    }
    out
}

fn normalize_label(value: &str) -> String {
    value
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn markdown_links(text: &str) -> Vec<String> {
    let text = prose(text);
    let mut references = BTreeMap::new();
    for line in text.lines() {
        let t = line.trim_start();
        if let Some(rest) = t.strip_prefix('[') {
            if let Some(end) = rest.find("]:") {
                let label = &rest[..end];
                let target = rest[end + 2..].trim();
                let target = target
                    .strip_prefix('<')
                    .and_then(|s| s.find('>').map(|e| &s[..e]))
                    .or_else(|| target.split_whitespace().next());
                if let Some(target) = target {
                    references
                        .entry(normalize_label(label))
                        .or_insert_with(|| target.to_owned());
                }
            }
        }
    }
    let bytes = text.as_bytes();
    let mut links = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'[' || (bytes[i] == b'!' && bytes.get(i + 1) == Some(&b'[')) {
            let open = if bytes[i] == b'!' { i + 1 } else { i };
            if let Some(close_rel) = text[open + 1..].find(']') {
                let close = open + 1 + close_rel;
                let label = &text[open + 1..close];
                let mut cursor = close + 1;
                while bytes.get(cursor).is_some_and(u8::is_ascii_whitespace) {
                    cursor += 1;
                }
                if bytes.get(cursor) == Some(&b'(') {
                    cursor += 1;
                    while bytes.get(cursor).is_some_and(u8::is_ascii_whitespace) {
                        cursor += 1;
                    }
                    let target = if bytes.get(cursor) == Some(&b'<') {
                        cursor += 1;
                        let begin = cursor;
                        while cursor < bytes.len()
                            && bytes[cursor] != b'>'
                            && bytes[cursor] != b'\n'
                        {
                            cursor += 1;
                        }
                        if bytes.get(cursor) == Some(&b'>') {
                            Some(text[begin..cursor].to_owned())
                        } else {
                            None
                        }
                    } else {
                        let mut target = String::new();
                        let mut depth = 0usize;
                        while cursor < bytes.len() {
                            let c = bytes[cursor] as char;
                            if c == '\\' && cursor + 1 < bytes.len() {
                                target.push(bytes[cursor + 1] as char);
                                cursor += 2;
                                continue;
                            }
                            if c == '(' {
                                depth += 1;
                            } else if c == ')' {
                                if depth == 0 {
                                    break;
                                }
                                depth -= 1;
                            }
                            if c.is_whitespace() {
                                break;
                            }
                            target.push(c);
                            cursor += 1;
                        }
                        (!target.is_empty()).then_some(target)
                    };
                    if let Some(target) = target {
                        links.push(target);
                    }
                } else if bytes.get(cursor) == Some(&b'[') {
                    if let Some(end_rel) = text[cursor + 1..].find(']') {
                        let reference = &text[cursor + 1..cursor + 1 + end_rel];
                        if let Some(target) =
                            references.get(&normalize_label(if reference.is_empty() {
                                label
                            } else {
                                reference
                            }))
                        {
                            links.push(target.clone());
                        }
                    }
                }
                i = close + 1;
                continue;
            }
        }
        i += 1;
    }
    links
}

fn local_target(target: &str, source: &Path) -> Option<PathBuf> {
    let lower = target.to_lowercase();
    if target.starts_with('/')
        || target.starts_with('#')
        || target.starts_with('?')
        || target.starts_with("//")
        || lower.find(':').is_some_and(|index| {
            lower[..index]
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "+.-".contains(c))
        })
    {
        return None;
    }
    let path = target.split(['?', '#']).next()?;
    if path.is_empty() {
        return None;
    }
    let decoded = percent_decode(path).unwrap_or_else(|| path.to_owned());
    Some(source.parent()?.join(decoded))
}
fn percent_decode(value: &str) -> Option<String> {
    let mut result = Vec::new();
    let bytes = value.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let pair = std::str::from_utf8(bytes.get(i + 1..i + 3)?).ok()?;
            result.push(u8::from_str_radix(pair, 16).ok()?);
            i += 3;
        } else {
            result.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(result).ok()
}
fn normalized_path(root: &Path, path: &Path) -> PathBuf {
    let joined = if path.is_absolute() {
        path.to_path_buf()
    } else {
        root.join(path)
    };
    let mut out = PathBuf::new();
    for component in joined.components() {
        match component {
            Component::ParentDir => {
                out.pop();
            }
            Component::CurDir => {}
            other => out.push(other.as_os_str()),
        }
    }
    out
}
fn relative_string(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}
fn frontmatter(content: &str) -> Option<(&str, &str)> {
    if !content.starts_with("---\n") && !content.starts_with("---\r\n") {
        return None;
    }
    let start = if content.starts_with("---\r\n") { 5 } else { 4 };
    let rest = &content[start..];
    let end = rest.find("\n---").or_else(|| rest.find("\r\n---"))?;
    let header = &rest[..end];
    let mut after = end
        + if rest[end..].starts_with("\r\n") {
            5
        } else {
            4
        };
    if rest[after..].starts_with("\r\n") {
        after += 2;
    } else if rest[after..].starts_with('\n') {
        after += 1;
    }
    Some((header, &rest[after..]))
}

/// Audit the documentation tree without modifying project files.
pub fn audit_documentation(project_root: impl AsRef<Path>) -> std::io::Result<AuditReport> {
    let given_root = project_root.as_ref();
    let root = if given_root.is_absolute() {
        normalized_path(Path::new("/"), given_root)
    } else {
        normalized_path(&std::env::current_dir()?, given_root)
    };
    let mut findings = Vec::new();
    let mut add = |code: &str, path: &str, message: &str| {
        findings.push(AuditFinding {
            code: code.into(),
            path: path.into(),
            message: message.into(),
        })
    };
    for dir in REQUIRED_DIRECTORIES {
        if !root.join(dir).is_dir() {
            add(
                "missing-directory",
                dir,
                "Required documentation directory is missing.",
            );
        }
    }
    for file in REQUIRED_FILES {
        if !root.join(file).is_file() {
            add(
                "missing-file",
                file,
                "Required documentation deliverable is missing.",
            );
        }
    }
    let readme = root.join("README.md");
    let mut files = Vec::new();
    markdown_files(&root.join("docs"), &mut files)?;
    if readme.is_file() {
        files.push(readme.clone());
    }
    for file in files {
        let relative = relative_string(&root, &file);
        let content = fs::read_to_string(&file)?;
        let metadata = frontmatter(&content);
        let body = metadata.map_or(content.as_str(), |(_, body)| body);
        let destinations = markdown_links(body);
        for destination in &destinations {
            if let Some(target) = local_target(destination, &file) {
                if !target.exists() {
                    add(
                        "broken-link",
                        &relative,
                        &format!("Relative link target does not exist: {destination}"),
                    );
                }
            }
        }
        if file == readme {
            let targets: Vec<_> = destinations
                .iter()
                .filter_map(|destination| local_target(destination, &file))
                .map(|path| normalized_path(&root, &path))
                .collect();
            for target in README_TARGETS {
                if !targets.contains(&root.join(target)) {
                    add(
                        "missing-readme-link",
                        &relative,
                        &format!("README must link to {target}."),
                    );
                }
            }
        }
        let wiki_page = metadata.is_some_and(|(header, _)| {
            ["tutorial", "how_to", "reference", "explanation"]
                .iter()
                .any(|q| {
                    header.lines().any(|line| {
                        line.trim()
                            .strip_prefix("quadrant:")
                            .is_some_and(|value| value.trim() == *q)
                    })
                })
        });
        if wiki_page {
            let header = metadata.unwrap().0;
            let value = header
                .lines()
                .find_map(|line| line.trim().strip_prefix("description:").map(str::trim));
            let parsed = value
                .map(|v| {
                    if v.starts_with('"') {
                        serde_json::from_str::<String>(v).ok()
                    } else {
                        Some(v.to_owned())
                    }
                })
                .flatten();
            if parsed
                .as_deref()
                .is_none_or(|v| v.trim().is_empty() || v == "null" || v == "''")
            {
                add(
                    "missing-description",
                    &relative,
                    "Source Wiki page has no non-empty description.",
                );
            }
        }
        if relative.starts_with("docs/explanations/") && (metadata.is_none() || wiki_page) {
            let prose_body = prose(body);
            let headings: Vec<_> = prose_body
                .lines()
                .filter_map(|line| {
                    let trimmed = line.trim_start();
                    if line.len() - trimmed.len() > 3 || !trimmed.starts_with('#') {
                        return None;
                    }
                    let count = trimmed.chars().take_while(|c| *c == '#').count();
                    let title = trimmed[count..].trim().trim_end_matches('#').trim();
                    (count > 0 && !title.is_empty()).then_some((count, title))
                })
                .collect();
            let first = headings.iter().find(|(level, _)| *level > 1);
            if !first.is_some_and(|(level, title)| *level == 2 && *title == "Overview") {
                add(
                    "missing-overview",
                    &relative,
                    "Explanation page must start its sections with ## Overview.",
                );
            }
        }
    }
    findings.sort_by(|a, b| {
        a.path
            .cmp(&b.path)
            .then(a.code.cmp(&b.code))
            .then(a.message.cmp(&b.message))
    });
    Ok(AuditReport { findings, review: vec![
        "Does the project expose an API or define an API schema? If so, review docs/reference/api.md and api-schema.md as applicable.".into(),
        "Does the project have a CLI or shell scripts? If so, review CLI and scripts references and task-specific how-tos.".into(),
        "Does the project have a database, build, CI/CD workflows, source code, or commit history? If so, review the corresponding database-schema, build-and-test, ci-cd, source-structure-and-conventions, and commit-conventions deliverables.".into(),
        "Is architecture documented? If so, review the project-specific C4 system-context diagram and its evidence.".into(),
        "Do the required pages, README links, roadmap task links, release ordering, feature explanations, how-tos, and descriptions accurately and completely cover the project? Review their content and applicability against project evidence.".into(),
    ] })
}
#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn put(root: &Path, relative: &str, content: &str) {
        let path = root.join(relative);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, content).unwrap();
    }

    #[test]
    fn audit_checks_local_link_targets_but_ignores_examples() {
        let root = tempdir().unwrap();
        put(
            root.path(),
            "docs/tutorials/links.md",
            "[existing](../reference/a%20file.md)\n[missing](../absent.md#section)\n\n```md\n[example](../example.md)\n```\n",
        );
        put(root.path(), "docs/reference/a file.md", "# Existing\n");

        let report = audit_documentation(root.path()).unwrap();
        let broken: Vec<_> = report
            .findings
            .iter()
            .filter(|finding| finding.code == "broken-link")
            .collect();
        assert_eq!(broken.len(), 1);
        assert_eq!(broken[0].path, "docs/tutorials/links.md");
        assert_eq!(
            broken[0].message,
            "Relative link target does not exist: ../absent.md#section"
        );
    }

    #[test]
    fn audit_requires_descriptions_and_overview_only_for_wiki_pages() {
        let root = tempdir().unwrap();
        put(
            root.path(),
            "docs/explanations/good.md",
            "---\nid: \"good\"\ndescription: \"A summary\"\nquadrant: explanation\n---\n# Good\n\n## Overview\nText\n",
        );
        put(
            root.path(),
            "docs/explanations/bad.md",
            "---\nid: \"bad\"\nquadrant: explanation\n---\n# Bad\n```md\n## Overview\n```\n## Details\n",
        );
        put(
            root.path(),
            "docs/explanations/good/section.md",
            "---\nid: \"section\"\n---\n# Section\nNo overview required.\n",
        );

        let findings = audit_documentation(root.path()).unwrap().findings;
        let paths_for = |code: &str| -> Vec<_> {
            findings
                .iter()
                .filter(|finding| finding.code == code)
                .map(|finding| finding.path.as_str())
                .collect()
        };
        assert_eq!(
            paths_for("missing-description"),
            ["docs/explanations/bad.md"]
        );
        assert_eq!(paths_for("missing-overview"), ["docs/explanations/bad.md"]);
    }
}
