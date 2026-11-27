use crate::wiki::{
    CreatePage, CreateSection, Page, Quadrant, UpdatePage, UpdateSection, Wiki, WikiConflictError,
    WikiError, WikiNotFoundError,
};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Component, Path, PathBuf};
use thiserror::Error;

const QUADRANTS: [(Quadrant, &str); 4] = [
    (Quadrant::Tutorial, "tutorials"),
    (Quadrant::HowTo, "how-tos"),
    (Quadrant::Reference, "reference"),
    (Quadrant::Explanation, "explanations"),
];

#[derive(Debug, Error)]
pub enum SyncError {
    #[error("{0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Wiki(#[from] WikiError),
    #[error("Invalid wiki Markdown: {0}")]
    Markdown(String),
    #[error("{0}")]
    Json(#[from] serde_json::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownPage {
    pub id: String,
    pub title: String,
    pub revision: u32,
    pub quadrant: Option<Quadrant>,
    pub description: Option<String>,
    pub source_paths: Option<Vec<String>>,
    pub source_revision: Option<String>,
    pub verified_at: Option<String>,
    pub body: String,
}

#[derive(Debug, Clone)]
pub struct RenderedFile {
    pub file: PathBuf,
    pub content: String,
}

fn is_safe_path_component(part: &str) -> bool {
    if part.contains('/') || part.contains('\\') {
        return false;
    }
    let mut components = Path::new(part).components();
    matches!(components.next(), Some(Component::Normal(_))) && components.next().is_none()
}

pub struct WikiMarkdownSync<'a> {
    wiki: &'a Wiki,
    root: PathBuf,
}

impl<'a> WikiMarkdownSync<'a> {
    pub fn new(wiki: &'a Wiki, root: impl Into<PathBuf>) -> Self {
        Self {
            wiki,
            root: root.into(),
        }
    }

    pub fn render(&self) -> Result<Vec<RenderedFile>, SyncError> {
        let mut files = Vec::new();
        for page in self.wiki.search_pages("")? {
            let Some(page) = self.wiki.query_page(&page.id)? else {
                continue;
            };
            let dir = quadrant_dir(page.quadrant);
            files.push(RenderedFile {
                file: self.safe_path(&[dir, &format!("{}.md", page.id)])?,
                content: serialize(&header_page(&page), &page.body)?,
            });
            for section in page.sections.as_deref().unwrap_or_default() {
                files.push(RenderedFile {
                    file: self.safe_path(&[dir, &page.id, &format!("{}.md", section.id)])?,
                    content: serialize(
                        &MarkdownPage {
                            id: section.id.clone(),
                            title: section.title.clone(),
                            revision: section.revision,
                            quadrant: None,
                            description: None,
                            source_paths: None,
                            source_revision: None,
                            verified_at: None,
                            body: section.body.clone(),
                        },
                        &section.body,
                    )?,
                });
            }
        }
        Ok(files)
    }

    pub fn export(&self) -> Result<(), SyncError> {
        for file in self.render()? {
            let parent = file
                .file
                .parent()
                .ok_or_else(|| SyncError::Markdown("invalid output path".into()))?;
            fs::create_dir_all(parent)?;
            let temp = file
                .file
                .with_extension(format!("{}.tmp", std::process::id()));
            fs::write(&temp, file.content)?;
            fs::rename(temp, file.file)?;
        }
        Ok(())
    }

    pub fn import(&self) -> Result<Vec<String>, SyncError> {
        let mut pages = Vec::new();
        for (quadrant, directory) in QUADRANTS {
            let dir = self.root.join(directory);
            let entries = match fs::read_dir(&dir) {
                Ok(entries) => entries,
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
                Err(error) => return Err(error.into()),
            };
            let mut paths: Vec<PathBuf> = entries
                .map(|entry| entry.map(|e| e.path()))
                .collect::<Result<_, _>>()?;
            paths.sort();
            for file in paths {
                if !file.is_file() || file.extension().and_then(|s| s.to_str()) != Some("md") {
                    continue;
                }
                let page = parse(&fs::read_to_string(&file)?)?;
                if page.quadrant != Some(quadrant)
                    || file.file_name().and_then(|s| s.to_str()) != Some(&format!("{}.md", page.id))
                {
                    return Err(SyncError::Markdown(format!(
                        "Markdown path does not match metadata: {}",
                        file.display()
                    )));
                }
                let sections_dir = self.safe_path(&[directory, &page.id])?;
                let mut sections = Vec::new();
                match fs::read_dir(sections_dir) {
                    Ok(entries) => {
                        let mut section_paths: Vec<PathBuf> = entries
                            .map(|entry| entry.map(|e| e.path()))
                            .collect::<Result<_, _>>()?;
                        section_paths.sort();
                        for section_file in section_paths {
                            if !section_file.is_file()
                                || section_file.extension().and_then(|s| s.to_str()) != Some("md")
                            {
                                continue;
                            }
                            let section = parse(&fs::read_to_string(&section_file)?)?;
                            if section_file.file_name().and_then(|s| s.to_str())
                                != Some(&format!("{}.md", section.id))
                            {
                                return Err(SyncError::Markdown(format!(
                                    "Section path does not match metadata: {}",
                                    section_file.display()
                                )));
                            }
                            sections.push((section_file, section));
                        }
                    }
                    Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                    Err(error) => return Err(error.into()),
                }
                pages.push((quadrant, file, page, sections));
            }
        }

        let changed = self.wiki.transaction(|wiki| {
            // Preflight every optimistic revision before making any edits.
            for (_, _, data, sections) in &pages {
                let current = wiki.query_page(&data.id)?;
                if let Some(page) = current {
                    let changed = page.title != data.title
                        || page.body != data.body
                        || data.quadrant != Some(page.quadrant)
                        || data
                            .description
                            .as_ref()
                            .is_some_and(|v| page.description.as_ref() != Some(v))
                        || data
                            .source_paths
                            .as_ref()
                            .is_some_and(|v| page.source_paths.as_ref() != Some(v))
                        || data
                            .source_revision
                            .as_ref()
                            .is_some_and(|v| page.source_revision.as_ref() != Some(v))
                        || data.verified_at.as_ref().is_some_and(|v| {
                            page.verified_at.map(|d| d.to_rfc3339()) != Some(v.clone())
                        });
                    if page.revision != data.revision && changed {
                        return Err(WikiConflictError(data.id.clone()).into());
                    }
                    for (_, section) in sections {
                        if let Some(current) = page
                            .sections
                            .as_deref()
                            .unwrap_or_default()
                            .iter()
                            .find(|s| s.id == section.id)
                        {
                            if current.revision != section.revision
                                && (current.title != section.title || current.body != section.body)
                            {
                                return Err(WikiConflictError(format!(
                                    "{}/{}",
                                    data.id, section.id
                                ))
                                .into());
                            }
                        } else if wiki
                            .history(&data.id)?
                            .iter()
                            .any(|e| e.target == "section" && e.target_id == section.id)
                        {
                            return Err(
                                WikiNotFoundError(format!("{}/{}", data.id, section.id)).into()
                            );
                        }
                    }
                } else if !wiki.history(&data.id)?.is_empty() {
                    return Err(WikiNotFoundError(data.id.clone()).into());
                }
            }

            let mut changed = Vec::new();
            for (quadrant, file, data, sections) in &pages {
                let rel = file
                    .strip_prefix(&self.root)
                    .unwrap_or(file)
                    .display()
                    .to_string();
                let mut page = wiki.query_page(&data.id)?;
                if let Some(current) = page.as_ref() {
                    let differs = current.title != data.title
                        || current.body != data.body
                        || current.quadrant != *quadrant
                        || data
                            .description
                            .as_ref()
                            .is_some_and(|v| current.description.as_ref() != Some(v))
                        || data
                            .source_paths
                            .as_ref()
                            .is_some_and(|v| current.source_paths.as_ref() != Some(v))
                        || data
                            .source_revision
                            .as_ref()
                            .is_some_and(|v| current.source_revision.as_ref() != Some(v))
                        || data.verified_at.as_ref().is_some_and(|v| {
                            current.verified_at.map(|d| d.to_rfc3339()) != Some(v.clone())
                        });
                    if current.revision == data.revision && differs {
                        wiki.update_page(UpdatePage {
                            id: data.id.clone(),
                            expected_revision: current.revision,
                            title: Some(data.title.clone()),
                            quadrant: Some(*quadrant),
                            body: Some(data.body.clone()),
                            description: data.description.clone().map(Some),
                            source_paths: data.source_paths.clone().map(Some),
                            source_revision: data.source_revision.clone().map(Some),
                            verified_at: data.verified_at.clone().map(Some),
                            message: Some(format!("Imported from {rel}")),
                            ..Default::default()
                        })?;
                        changed.push(data.id.clone());
                    }
                } else {
                    wiki.create_page(CreatePage {
                        id: data.id.clone(),
                        title: data.title.clone(),
                        quadrant: *quadrant,
                        body: data.body.clone(),
                        description: data.description.clone(),
                        source_paths: data.source_paths.clone().map(Some),
                        source_revision: data.source_revision.clone().map(Some),
                        verified_at: data.verified_at.clone().map(Some),
                        actor: None,
                        message: Some(format!("Imported from {rel}")),
                    })?;
                    changed.push(data.id.clone());
                }
                page = wiki.query_page(&data.id)?;
                for (section_file, section) in sections {
                    let rel = section_file
                        .strip_prefix(&self.root)
                        .unwrap_or(section_file)
                        .display()
                        .to_string();
                    let current = page
                        .as_ref()
                        .and_then(|p| p.sections.as_deref())
                        .unwrap_or_default()
                        .iter()
                        .find(|s| s.id == section.id)
                        .cloned();
                    match current {
                        None => {
                            wiki.create_section(CreateSection {
                                page_id: data.id.clone(),
                                id: section.id.clone(),
                                title: section.title.clone(),
                                body: section.body.clone(),
                                actor: None,
                                message: Some(format!("Imported from {rel}")),
                            })?;
                            changed.push(format!("{}/{}", data.id, section.id));
                        }
                        Some(s)
                            if s.revision == section.revision
                                && (s.title != section.title || s.body != section.body) =>
                        {
                            wiki.update_section(UpdateSection {
                                page_id: data.id.clone(),
                                id: s.id.clone(),
                                expected_revision: s.revision,
                                title: Some(section.title.clone()),
                                body: Some(section.body.clone()),
                                message: Some(format!("Imported from {rel}")),
                                ..Default::default()
                            })?;
                            changed.push(format!("{}/{}", data.id, s.id));
                        }
                        _ => {}
                    }
                    page = wiki.query_page(&data.id)?;
                }
            }
            Ok(changed)
        })?;
        Ok(changed)
    }

    pub fn preview_legacy_import(&self) -> Result<Vec<LegacyPagePreview>, SyncError> {
        let pages = self.legacy_pages()?;
        let preview = self.wiki.transaction(|wiki| {
            self.preflight_legacy(&pages, wiki)?;
            let mut result = Vec::with_capacity(pages.len());
            for (file, data, sections) in &pages {
                let current = wiki.query_page(&data.id)?;
                let action = match current.as_ref() {
                    None => "create",
                    Some(page)
                        if page.title != data.title
                            || page.body != data.body
                            || Some(page.quadrant) != data.quadrant =>
                    {
                        "update"
                    }
                    _ => "unchanged",
                };
                let section_previews = sections
                    .iter()
                    .map(|(path, section)| {
                        let existing = current
                            .as_ref()
                            .and_then(|page| page.sections.as_deref())
                            .unwrap_or_default()
                            .iter()
                            .find(|s| s.id == section.id);
                        LegacySectionPreview {
                            file: path
                                .strip_prefix(&self.root)
                                .unwrap_or(path)
                                .display()
                                .to_string(),
                            id: section.id.clone(),
                            action: match existing {
                                None => "create",
                                Some(s) if s.title != section.title || s.body != section.body => {
                                    "update"
                                }
                                _ => "unchanged",
                            }
                            .into(),
                            current: existing.map(|s| LegacySectionValue {
                                title: s.title.clone(),
                                body: s.body.clone(),
                            }),
                            proposed: LegacySectionValue {
                                title: section.title.clone(),
                                body: section.body.clone(),
                            },
                        }
                    })
                    .collect();
                result.push(LegacyPagePreview {
                    file: file
                        .strip_prefix(&self.root)
                        .unwrap_or(file)
                        .display()
                        .to_string(),
                    id: data.id.clone(),
                    quadrant: data.quadrant,
                    action: action.into(),
                    current: current.as_ref().map(|page| LegacyPageValue {
                        title: page.title.clone(),
                        quadrant: page.quadrant,
                        body: page.body.clone(),
                    }),
                    proposed: LegacyPageValue {
                        title: data.title.clone(),
                        quadrant: data.quadrant.expect("legacy page quadrant is set"),
                        body: data.body.clone(),
                    },
                    sections: section_previews,
                });
            }
            Ok(result)
        })?;
        Ok(preview)
    }

    fn preflight_legacy(
        &self,
        pages: &[(PathBuf, MarkdownPage, Vec<(PathBuf, MarkdownPage)>)],
        wiki: &mut crate::wiki::WikiTransaction<'_>,
    ) -> Result<(), WikiError> {
        for (_, data, sections) in pages {
            let current = wiki.query_page(&data.id)?;
            let history = wiki.history(&data.id)?;
            if current.is_none() && !history.is_empty() {
                return Err(WikiNotFoundError(data.id.clone()).into());
            }
            if let Some(page) = current {
                for (_, section) in sections {
                    if !page
                        .sections
                        .as_deref()
                        .unwrap_or_default()
                        .iter()
                        .any(|item| item.id == section.id)
                        && history
                            .iter()
                            .any(|edit| edit.target == "section" && edit.target_id == section.id)
                    {
                        return Err(WikiNotFoundError(format!("{}/{}", data.id, section.id)).into());
                    }
                }
            }
        }
        Ok(())
    }

    pub fn import_legacy(&self) -> Result<Vec<String>, SyncError> {
        let pages = self.legacy_pages()?;
        let changed = self.wiki.transaction(|wiki| {
            self.preflight_legacy(&pages, wiki)?;
            let mut changed = Vec::new();
            for (file, data, sections) in pages {
                let Some(quadrant) = data.quadrant else {
                    continue;
                };
                let mut page = wiki.query_page(&data.id)?;
                let message = format!("Legacy import from {}", file.display());
                if let Some(existing) = page.as_ref() {
                    if existing.title != data.title
                        || existing.body != data.body
                        || existing.quadrant != quadrant
                    {
                        wiki.update_page(UpdatePage {
                            id: data.id.clone(),
                            expected_revision: existing.revision,
                            title: Some(data.title.clone()),
                            quadrant: Some(quadrant),
                            body: Some(data.body.clone()),
                            message: Some(message),
                            ..Default::default()
                        })?;
                        changed.push(data.id.clone());
                    }
                } else {
                    wiki.create_page(CreatePage {
                        id: data.id.clone(),
                        title: data.title.clone(),
                        quadrant,
                        body: data.body.clone(),
                        description: None,
                        source_paths: None,
                        source_revision: None,
                        verified_at: None,
                        actor: None,
                        message: Some(message),
                    })?;
                    changed.push(data.id.clone());
                }
                page = wiki.query_page(&data.id)?;
                for (section_file, section) in sections {
                    let current = page
                        .as_ref()
                        .and_then(|value| value.sections.as_deref())
                        .unwrap_or_default()
                        .iter()
                        .find(|item| item.id == section.id)
                        .cloned();
                    let message = format!("Legacy import from {}", section_file.display());
                    match current {
                        Some(existing)
                            if existing.title != section.title || existing.body != section.body =>
                        {
                            wiki.update_section(UpdateSection {
                                page_id: data.id.clone(),
                                id: existing.id.clone(),
                                expected_revision: existing.revision,
                                title: Some(section.title),
                                body: Some(section.body),
                                message: Some(message),
                                ..Default::default()
                            })?;
                            changed.push(format!("{}/{}", data.id, existing.id));
                        }
                        None => {
                            wiki.create_section(CreateSection {
                                page_id: data.id.clone(),
                                id: section.id.clone(),
                                title: section.title,
                                body: section.body,
                                actor: None,
                                message: Some(message),
                            })?;
                            changed.push(format!("{}/{}", data.id, section.id));
                        }
                        _ => {}
                    }
                    page = wiki.query_page(&data.id)?;
                }
            }
            Ok(changed)
        })?;
        Ok(changed)
    }

    fn legacy_pages(
        &self,
    ) -> Result<Vec<(PathBuf, MarkdownPage, Vec<(PathBuf, MarkdownPage)>)>, SyncError> {
        let mut result = Vec::new();
        let mut ids = std::collections::HashSet::new();
        for (quadrant, directory) in QUADRANTS {
            let dir = self.root.join(directory);
            let entries = match fs::read_dir(&dir) {
                Ok(e) => e,
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
                Err(e) => return Err(e.into()),
            };
            let mut files: Vec<PathBuf> = entries
                .map(|entry| entry.map(|e| e.path()))
                .collect::<Result<_, _>>()?;
            files.sort();
            for file in files {
                if !file.is_file() || file.extension().and_then(|s| s.to_str()) != Some("md") {
                    continue;
                }
                let id = file
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .to_owned();
                if !ids.insert(id.clone()) {
                    return Err(SyncError::Markdown(format!(
                        "Duplicate legacy page ID: {id}"
                    )));
                }
                let (title, body) = parse_legacy(&fs::read_to_string(&file)?, &id, &file)?;
                let data = MarkdownPage {
                    id: id.clone(),
                    title,
                    revision: 1,
                    quadrant: Some(quadrant),
                    description: None,
                    source_paths: None,
                    source_revision: None,
                    verified_at: None,
                    body,
                };
                let section_dir = dir.join(&id);
                let mut sections = Vec::new();
                match fs::read_dir(&section_dir) {
                    Ok(entries) => {
                        let mut paths: Vec<PathBuf> = entries
                            .map(|entry| entry.map(|e| e.path()))
                            .collect::<Result<_, _>>()?;
                        paths.sort();
                        for path in paths {
                            if path.is_file()
                                && path.extension().and_then(|s| s.to_str()) == Some("md")
                            {
                                let sid = path
                                    .file_stem()
                                    .and_then(|s| s.to_str())
                                    .unwrap_or("")
                                    .to_owned();
                                let (title, body) =
                                    parse_legacy(&fs::read_to_string(&path)?, &sid, &path)?;
                                sections.push((
                                    path,
                                    MarkdownPage {
                                        id: sid,
                                        title,
                                        revision: 1,
                                        quadrant: None,
                                        description: None,
                                        source_paths: None,
                                        source_revision: None,
                                        verified_at: None,
                                        body,
                                    },
                                ));
                            }
                        }
                    }
                    Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                    Err(error) => return Err(error.into()),
                }
                result.push((file, data, sections));
            }
        }
        Ok(result)
    }

    fn safe_path(&self, parts: &[&str]) -> Result<PathBuf, SyncError> {
        if parts.iter().any(|part| !is_safe_path_component(part)) {
            return Err(SyncError::Markdown("unsafe Markdown path".into()));
        }
        Ok(parts
            .iter()
            .fold(self.root.clone(), |path, part| path.join(part)))
    }
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyPageValue {
    pub title: String,
    pub quadrant: Quadrant,
    pub body: String,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacySectionValue {
    pub title: String,
    pub body: String,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyPagePreview {
    pub file: String,
    pub id: String,
    pub quadrant: Option<Quadrant>,
    pub action: String,
    pub current: Option<LegacyPageValue>,
    pub proposed: LegacyPageValue,
    pub sections: Vec<LegacySectionPreview>,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacySectionPreview {
    pub file: String,
    pub id: String,
    pub action: String,
    pub current: Option<LegacySectionValue>,
    pub proposed: LegacySectionValue,
}

fn quadrant_dir(q: Quadrant) -> &'static str {
    QUADRANTS
        .iter()
        .find(|(x, _)| *x == q)
        .map(|(_, d)| *d)
        .unwrap_or("")
}
fn header_page(p: &Page) -> MarkdownPage {
    MarkdownPage {
        id: p.id.clone(),
        title: p.title.clone(),
        revision: p.revision,
        quadrant: Some(p.quadrant),
        description: p.description.clone(),
        source_paths: p.source_paths.clone(),
        source_revision: p.source_revision.clone(),
        verified_at: p
            .verified_at
            .map(|d| d.to_rfc3339_opts(chrono::SecondsFormat::Millis, true)),
        body: p.body.clone(),
    }
}

pub fn serialize(page: &MarkdownPage, body: &str) -> Result<String, SyncError> {
    let trailing = body.chars().rev().take_while(|c| *c == '\n').count();
    let mut lines = vec![
        "---".to_string(),
        String::new(),
        format!("id: {}", serde_json::to_string(&page.id)?),
        format!("title: {}", serde_json::to_string(&page.title)?),
        format!("revision: {}", page.revision),
        format!("trailingNewlines: {trailing}"),
    ];
    if let Some(v) = page.description.as_ref().filter(|s| !s.is_empty()) {
        lines.push(format!("description: {}", serde_json::to_string(v)?));
    }
    if let Some(v) = &page.source_paths {
        lines.push(format!("sourcePaths: {}", serde_json::to_string(v)?));
    }
    if let Some(v) = &page.source_revision {
        lines.push(format!("sourceRevision: {}", serde_json::to_string(v)?));
    }
    if let Some(v) = &page.verified_at {
        lines.push(format!("verifiedAt: {}", serde_json::to_string(v)?));
    }
    if let Some(q) = page.quadrant {
        lines.push(format!("quadrant: {q}"));
    }
    let content = body.trim_end_matches('\n');
    Ok(format!(
        "{}\n---\n\n# {}\n\n{}\n",
        lines.join("\n"),
        page.title,
        content
    ))
}

pub fn parse(content: &str) -> Result<MarkdownPage, SyncError> {
    let rest = content
        .strip_prefix("---\n")
        .ok_or_else(|| SyncError::Markdown("Invalid wiki Markdown frontmatter".into()))?;
    let (front, body) = rest
        .split_once("\n---\n")
        .ok_or_else(|| SyncError::Markdown("Invalid wiki Markdown frontmatter".into()))?;
    let body = body.strip_prefix('\n').unwrap_or(body);
    let mut values = std::collections::HashMap::new();
    for line in front.lines().filter(|l| !l.is_empty()) {
        let (k, v) = line.split_once(':').ok_or_else(|| {
            SyncError::Markdown("Invalid or duplicate wiki frontmatter field".into())
        })?;
        if !k.chars().all(|c| c.is_ascii_alphabetic())
            || values
                .insert(k.to_string(), v.trim_start().to_string())
                .is_some()
        {
            return Err(SyncError::Markdown(
                "Invalid or duplicate wiki frontmatter field".into(),
            ));
        }
    }
    let json_string = |key: &str| -> Result<String, SyncError> {
        Ok(serde_json::from_str(values.get(key).ok_or_else(|| {
            SyncError::Markdown(format!("Missing frontmatter field {key}"))
        })?)?)
    };
    let id = json_string("id")?;
    let title = json_string("title")?;
    let revision = values
        .get("revision")
        .ok_or_else(|| SyncError::Markdown("Missing revision".into()))?
        .parse::<u32>()
        .map_err(|_| SyncError::Markdown("Invalid revision".into()))?;
    if revision == 0 || id.is_empty() || title.is_empty() {
        return Err(SyncError::Markdown("Invalid page metadata".into()));
    }
    let description = values
        .get("description")
        .map(|v| serde_json::from_str(v))
        .transpose()?;
    let source_paths = values
        .get("sourcePaths")
        .map(|v| serde_json::from_str(v))
        .transpose()?;
    let source_revision = values
        .get("sourceRevision")
        .map(|v| serde_json::from_str(v))
        .transpose()?;
    let verified_at = values
        .get("verifiedAt")
        .map(|v| serde_json::from_str(v))
        .transpose()?;
    let quadrant = values
        .get("quadrant")
        .map(|v| {
            v.parse::<Quadrant>()
                .map_err(|_| SyncError::Markdown("Invalid quadrant".into()))
        })
        .transpose()?;
    let trailing = values.get("trailingNewlines").map_or(Ok(0usize), |v| {
        v.parse()
            .map_err(|_| SyncError::Markdown("Invalid trailingNewlines".into()))
    })?;
    let raw = if let Some(heading) = body.strip_prefix(&format!("# {title}\n")) {
        heading.strip_prefix('\n').unwrap_or(heading)
    } else if body.starts_with("# ") {
        let heading = body.strip_prefix("# ").unwrap();
        let (heading_title, remaining) = heading.split_once('\n').unwrap_or((heading, ""));
        if heading_title != title {
            return Err(SyncError::Markdown(
                "Markdown heading does not match frontmatter title".into(),
            ));
        }
        remaining.strip_prefix('\n').unwrap_or(remaining)
    } else {
        body
    };
    let mut result = raw.strip_suffix('\n').unwrap_or(raw).to_string();
    result.push_str(&"\n".repeat(trailing));
    Ok(MarkdownPage {
        id,
        title,
        revision,
        quadrant,
        description,
        source_paths,
        source_revision,
        verified_at,
        body: result,
    })
}

fn parse_legacy(content: &str, id: &str, file: &Path) -> Result<(String, String), SyncError> {
    if content.starts_with("---\n")
        || content.starts_with("---\r\n")
        || content.starts_with("\u{feff}---\n")
        || content.starts_with("\u{feff}---\r\n")
    {
        return Err(SyncError::Markdown(format!(
            "Legacy import does not accept frontmatter; remove or migrate it first: {}",
            file.display()
        )));
    }
    let normalized = content.strip_prefix('\u{feff}').unwrap_or(content);
    let lines: Vec<_> = normalized.split_inclusive('\n').collect();
    let mut index = 0;
    while index < lines.len() && lines[index].trim().is_empty() {
        index += 1;
    }
    if let Some(line) = lines.get(index).filter(|line| line.ends_with('\n')) {
        let heading = line.trim_end_matches(['\r', '\n']);
        if let Some(rest) = heading.strip_prefix('#') {
            if rest.chars().next().is_some_and(char::is_whitespace) {
                let title = rest.trim();
                if !title.is_empty() {
                    index += 1;
                    if lines.get(index).is_some_and(|line| line.trim().is_empty()) {
                        index += 1;
                    }
                    return Ok((title.to_owned(), lines[index..].concat()));
                }
            }
        }
    }
    let title = id
        .split(['-', '_', '.'])
        .filter(|part| !part.is_empty())
        .map(|part| {
            let mut chars = part.chars();
            chars
                .next()
                .map(|first| first.to_uppercase().collect::<String>() + chars.as_str())
                .unwrap_or_default()
        })
        .collect::<Vec<_>>()
        .join(" ");
    Ok((title, content.to_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frontmatter_round_trip_preserves_body_newlines_and_provenance() {
        let page = MarkdownPage {
            id: "guide".into(),
            title: "Guide".into(),
            revision: 3,
            quadrant: Some(Quadrant::Tutorial),
            description: Some("A summary".into()),
            source_paths: Some(vec!["src/lib.rs".into()]),
            source_revision: Some("a".repeat(40)),
            verified_at: Some("2026-01-01T00:00:00.000Z".into()),
            body: "Body\n\n".into(),
        };
        let markdown = serialize(&page, &page.body).unwrap();
        let restored = parse(&markdown).unwrap();
        assert_eq!(restored.id, page.id);
        assert_eq!(restored.title, page.title);
        assert_eq!(restored.quadrant, page.quadrant);
        assert_eq!(restored.source_paths, page.source_paths);
        assert_eq!(restored.body, page.body);
    }

    #[test]
    fn rejects_heading_mismatch_and_frontmatter_duplicates() {
        let page = MarkdownPage {
            id: "x".into(),
            title: "X".into(),
            revision: 1,
            quadrant: None,
            description: None,
            source_paths: None,
            source_revision: None,
            verified_at: None,
            body: String::new(),
        };
        let mut value = serialize(&page, "").unwrap().replace("# X", "# Y");
        assert!(parse(&value).is_err());
        value = serialize(&page, "")
            .unwrap()
            .replace("revision: 1", "revision: 1\nrevision: 1");
        assert!(parse(&value).is_err());
    }

    #[test]
    fn safe_paths_reject_traversal_and_nested_components() {
        for part in ["../escape", "/absolute", "a/b", r"a\b", ".", ".."] {
            assert!(
                !is_safe_path_component(part),
                "accepted unsafe path: {part}"
            );
        }
        assert!(is_safe_path_component("tutorials"));
        assert!(is_safe_path_component("page.md"));
    }
    #[test]
    fn legacy_titles_only_use_h1_and_preserve_bom_body_without_a_heading() {
        let file = Path::new("legacy.md");
        assert_eq!(
            parse_legacy("## Not an H1\nBody\n", "some-page", file).unwrap(),
            ("Some Page".into(), "## Not an H1\nBody\n".into())
        );
        assert_eq!(
            parse_legacy("\u{feff}# Actual title\r\n\r\nBody\r\n", "ignored", file).unwrap(),
            ("Actual title".into(), "Body\r\n".into())
        );
        assert_eq!(
            parse_legacy("\u{feff}no heading", "fallback", file).unwrap(),
            ("Fallback".into(), "\u{feff}no heading".into())
        );
    }
}
