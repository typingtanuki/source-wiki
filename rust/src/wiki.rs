use chrono::{DateTime, NaiveDateTime, Utc};
use mysql::{Pool, Row, TxOpts, params, prelude::Queryable};
use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Quadrant {
    Tutorial,
    HowTo,
    Reference,
    Explanation,
}

impl Quadrant {
    fn as_str(self) -> &'static str {
        match self {
            Self::Tutorial => "tutorial",
            Self::HowTo => "how_to",
            Self::Reference => "reference",
            Self::Explanation => "explanation",
        }
    }
}

impl std::fmt::Display for Quadrant {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.as_str())
    }
}

impl std::str::FromStr for Quadrant {
    type Err = WikiError;

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        match value {
            "tutorial" => Ok(Self::Tutorial),
            "how_to" => Ok(Self::HowTo),
            "reference" => Ok(Self::Reference),
            "explanation" => Ok(Self::Explanation),
            _ => Err(WikiError::Data(format!("invalid quadrant: {value}"))),
        }
    }
}

impl TryFrom<String> for Quadrant {
    type Error = WikiError;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        value.parse()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Page {
    pub id: String,
    pub title: String,
    pub quadrant: Quadrant,
    pub body: String,
    pub revision: u32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub deleted_at: Option<DateTime<Utc>>,
    pub description: Option<String>,
    pub source_paths: Option<Vec<String>>,
    pub source_revision: Option<String>,
    pub verified_at: Option<DateTime<Utc>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sections: Option<Vec<Section>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Section {
    pub id: String,
    pub page_id: String,
    pub title: String,
    pub body: String,
    pub revision: u32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub deleted_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Edit {
    pub id: String,
    pub page_id: String,
    pub target_id: String,
    pub target: String,
    pub operation: String,
    pub revision: u32,
    pub title: String,
    pub quadrant: Quadrant,
    pub body: Option<String>,
    pub description: Option<String>,
    pub section_title: Option<String>,
    pub source_paths: Option<Vec<String>>,
    pub source_revision: Option<String>,
    pub verified_at: Option<DateTime<Utc>>,
    pub actor: Option<String>,
    pub message: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageSummary {
    pub id: String,
    pub title: String,
    pub quadrant: Quadrant,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageForReview {
    pub id: String,
    pub title: String,
    pub source_paths: Vec<String>,
    pub source_revision: String,
    pub verified_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Error, PartialEq, Eq)]
#[error("Wiki item not found: {0}")]
pub struct WikiNotFoundError(pub String);

#[derive(Debug, Clone, Error, PartialEq, Eq)]
#[error("Wiki item changed since the expected revision: {0}")]
pub struct WikiConflictError(pub String);

#[derive(Debug, Error)]
pub enum WikiError {
    #[error("Invalid wiki input: {0}")]
    Validation(String),
    #[error(transparent)]
    NotFound(#[from] WikiNotFoundError),
    #[error(transparent)]
    Conflict(#[from] WikiConflictError),
    #[error("Dolt database error: {0}")]
    Database(#[from] mysql::Error),
    #[error("Invalid stored data: {0}")]
    Data(String),
    #[error("JSON error: {0}")]
    Json(#[from] serde_json::Error),
}

#[derive(Debug, Clone)]
pub struct CreatePage {
    pub id: String,
    pub title: String,
    pub quadrant: Quadrant,
    pub body: String,
    pub description: Option<String>,
    pub source_paths: Option<Option<Vec<String>>>,
    pub source_revision: Option<Option<String>>,
    pub verified_at: Option<Option<String>>,
    pub actor: Option<String>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct UpdatePage {
    pub id: String,
    pub expected_revision: u32,
    pub title: Option<String>,
    pub quadrant: Option<Quadrant>,
    pub body: Option<String>,
    pub description: Option<Option<String>>,
    pub source_paths: Option<Option<Vec<String>>>,
    pub source_revision: Option<Option<String>>,
    pub verified_at: Option<Option<String>>,
    pub actor: Option<String>,
    pub message: Option<String>,
}

#[derive(Debug, Clone)]
pub struct CreateSection {
    pub page_id: String,
    pub id: String,
    pub title: String,
    pub body: String,
    pub actor: Option<String>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct UpdateSection {
    pub page_id: String,
    pub id: String,
    pub expected_revision: u32,
    pub title: Option<String>,
    pub body: Option<String>,
    pub actor: Option<String>,
    pub message: Option<String>,
}

#[derive(Debug, Clone)]
pub struct DeleteItem {
    pub id: String,
    pub expected_revision: u32,
    pub actor: Option<String>,
    pub message: Option<String>,
}

#[derive(Debug, Clone)]
pub struct DeleteSection {
    pub page_id: String,
    pub id: String,
    pub expected_revision: u32,
    pub actor: Option<String>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteResult {
    pub id: String,
    pub revision: u32,
}

pub fn normalize_technologies(technologies: &[String]) -> Result<Vec<String>, WikiError> {
    let mut names = std::collections::BTreeSet::new();
    for value in technologies {
        let name = value.trim();
        if name.is_empty()
            || name.encode_utf16().count() > 191
            || name
                .chars()
                .any(|c| c == '/' || c == '\\' || (c as u32) < 32 || c as u32 == 127)
        {
            return Err(WikiError::Validation(
                "Technology names cannot contain path separators or control characters".into(),
            ));
        }
        let normalized_name = name.to_lowercase();
        if normalized_name.encode_utf16().count() > 191 {
            return Err(WikiError::Validation(
                "Technology names must not exceed 191 characters after normalization".into(),
            ));
        }
        names.insert(normalized_name);
    }
    Ok(names.into_iter().collect())
}

#[derive(Clone)]
pub struct Wiki {
    db: Pool,
}

pub(crate) struct WikiTransaction<'a> {
    tx: mysql::Transaction<'a>,
}

impl Wiki {
    pub fn new(db: Pool) -> Self {
        Self { db }
    }

    pub(crate) fn transaction<T>(
        &self,
        f: impl FnOnce(&mut WikiTransaction<'_>) -> Result<T, WikiError>,
    ) -> Result<T, WikiError> {
        let mut conn = self.db.get_conn()?;
        let tx = conn.start_transaction(TxOpts::default())?;
        let mut view = WikiTransaction { tx };
        match f(&mut view) {
            Ok(value) => {
                view.tx.commit()?;
                Ok(value)
            }
            Err(error) => Err(error),
        }
    }
}

impl WikiTransaction<'_> {
    pub(crate) fn query_page(&mut self, id: &str) -> Result<Option<Page>, WikiError> {
        validate_id(id)?;
        let Some(row) = self.tx.exec_first::<Row, _, _>(
            page_select("WHERE p.id = :id AND p.deletedAt IS NULL"),
            params! {"id" => id},
        )?
        else {
            return Ok(None);
        };
        let mut page = page_from_row(row)?;
        let rows: Vec<Row> = self.tx.exec("SELECT id, pageId, title, body, revision, createdAt, updatedAt, deletedAt FROM Section WHERE pageId = :id AND deletedAt IS NULL ORDER BY createdAt ASC", params! {"id" => id})?;
        page.sections = Some(
            rows.into_iter()
                .map(section_from_row)
                .collect::<Result<_, _>>()?,
        );
        Ok(Some(page))
    }

    pub(crate) fn history(&mut self, page_id: &str) -> Result<Vec<Edit>, WikiError> {
        validate_id(page_id)?;
        let rows: Vec<Row> = self.tx.exec("SELECT id,pageId,targetId,target,operation,revision,title,quadrant,body,description,sectionTitle,sourcePaths,sourceRevision,verifiedAt,actor,message,createdAt FROM Edit WHERE pageId=:id ORDER BY createdAt ASC,id ASC", params!{"id"=>page_id})?;
        rows.into_iter().map(edit_from_row).collect()
    }
    pub(crate) fn create_page(&mut self, input: CreatePage) -> Result<Page, WikiError> {
        validate_id(&input.id)?;
        validate_title(&input.title)?;
        validate_body(&input.body)?;
        validate_description(input.description.as_deref())?;
        validate_metadata(input.actor.as_deref(), input.message.as_deref())?;
        let source_paths = input.source_paths.as_ref().and_then(|v| v.as_deref());
        let source_revision = input.source_revision.as_ref().and_then(|v| v.as_deref());
        let verified_at = input.verified_at.as_ref().and_then(|v| v.as_deref());
        validate_provenance_presence(
            &input.source_paths,
            &input.source_revision,
            &input.verified_at,
        )?;
        validate_provenance(source_paths, source_revision, verified_at, true)?;
        let verified = parse_timestamp(verified_at)?;
        let encoded_paths = encode_paths(source_paths)?;
        let title = input.title.trim();
        let description = input.description.as_ref().map(|v| v.trim());
        self.tx.exec_drop("INSERT INTO Page (id,title,quadrant,body,description,sourcePaths,sourceRevision,verifiedAt,updatedAt) VALUES (:id,:title,:quadrant,:body,:description,:paths,:source_revision,:verified,NOW(3))", params! {"id"=>&input.id,"title"=>title,"quadrant"=>input.quadrant.as_str(),"body"=>&input.body,"description"=>description,"paths"=>&encoded_paths,"source_revision"=>source_revision,"verified"=>verified})?;
        let page = fetch_page(&mut self.tx, &input.id)?;
        insert_edit(
            &mut self.tx,
            &page,
            &page.id,
            "page",
            "create",
            page.revision,
            Some(page.body.clone()),
            None,
            input.actor.as_deref(),
            input.message.as_deref(),
        )?;
        Ok(page)
    }
    pub(crate) fn update_page(&mut self, input: UpdatePage) -> Result<Page, WikiError> {
        validate_id(&input.id)?;
        validate_revision(input.expected_revision)?;
        validate_update_present([
            input.title.is_some(),
            input.quadrant.is_some(),
            input.body.is_some(),
            input.description.is_some(),
            input.source_paths.is_some(),
            input.source_revision.is_some(),
            input.verified_at.is_some(),
        ])?;
        if let Some(v) = &input.title {
            validate_title(v)?;
        }
        if let Some(v) = &input.body {
            validate_body(v)?;
        }
        if let Some(Some(v)) = &input.description {
            validate_description(Some(v))?;
        }
        validate_metadata(input.actor.as_deref(), input.message.as_deref())?;
        let normalized_title = input.title.as_ref().map(|v| v.trim());
        let normalized_description = input
            .description
            .as_ref()
            .map(|v| v.as_ref().map(|s| s.trim()));
        let (paths, revision, verified) = (
            input.source_paths.as_ref().map(|v| v.as_deref()),
            input.source_revision.as_ref().map(|v| v.as_deref()),
            input.verified_at.as_ref().map(|v| v.as_deref()),
        );
        validate_update_provenance(paths, revision, verified)?;
        let ep = input
            .source_paths
            .as_ref()
            .map(|v| encode_paths(v.as_deref()))
            .transpose()?
            .flatten();
        let ev = input
            .verified_at
            .as_ref()
            .map(|v| parse_timestamp(v.as_deref()))
            .transpose()?
            .flatten();
        self.tx.exec_drop("UPDATE Page SET title=COALESCE(:title,title), quadrant=COALESCE(:quadrant,quadrant), body=COALESCE(:body,body), description=IF(:set_description, :description, description), sourcePaths=IF(:set_paths,:paths,sourcePaths), sourceRevision=IF(:set_source_revision,:source_revision,sourceRevision), verifiedAt=IF(:set_verified,:verified,verifiedAt), revision=revision+1, updatedAt=NOW(3) WHERE id=:id AND revision=:expected AND deletedAt IS NULL", params! {"title"=>normalized_title,"quadrant"=>input.quadrant.map(|q| q.as_str()),"body"=>&input.body,"set_description"=>input.description.is_some(),"description"=>normalized_description.flatten(),"set_paths"=>input.source_paths.is_some(),"paths"=>ep,"set_source_revision"=>input.source_revision.is_some(),"source_revision"=>input.source_revision.flatten(),"set_verified"=>input.verified_at.is_some(),"verified"=>ev,"id"=>&input.id,"expected"=>input.expected_revision})?;
        if self.tx.affected_rows() == 0 {
            match fetch_page(&mut self.tx, &input.id) {
                Ok(_) => return Err(WikiConflictError(input.id.clone()).into()),
                Err(WikiError::NotFound(_)) => {
                    return Err(WikiNotFoundError(input.id.clone()).into());
                }
                Err(error) => return Err(error),
            }
        }
        let page = fetch_page(&mut self.tx, &input.id)?;
        insert_edit(
            &mut self.tx,
            &page,
            &page.id,
            "page",
            "update",
            page.revision,
            Some(page.body.clone()),
            None,
            input.actor.as_deref(),
            input.message.as_deref(),
        )?;
        Ok(page)
    }

    pub(crate) fn create_section(&mut self, input: CreateSection) -> Result<Section, WikiError> {
        validate_id(&input.page_id)?;
        validate_id(&input.id)?;
        validate_title(&input.title)?;
        validate_body(&input.body)?;
        validate_metadata(input.actor.as_deref(), input.message.as_deref())?;
        let page = fetch_page(&mut self.tx, &input.page_id)?;
        let title = input.title.trim();
        self.tx.exec_drop("INSERT INTO Section (id,pageId,title,body,updatedAt) VALUES (:id,:page,:title,:body,NOW(3))",params!{"id"=>&input.id,"page"=>&input.page_id,"title"=>title,"body"=>&input.body})?;
        self.tx.exec_drop("UPDATE Page SET revision=revision+1,updatedAt=NOW(3) WHERE id=:id AND deletedAt IS NULL",params!{"id"=>&input.page_id})?;
        let section = fetch_section(&mut self.tx, &input.page_id, &input.id)?;
        insert_edit(
            &mut self.tx,
            &page,
            &section.id,
            "section",
            "create",
            section.revision,
            Some(section.body.clone()),
            Some(section.title.clone()),
            input.actor.as_deref(),
            input.message.as_deref(),
        )?;
        Ok(section)
    }
    pub(crate) fn update_section(&mut self, input: UpdateSection) -> Result<Section, WikiError> {
        validate_id(&input.page_id)?;
        validate_id(&input.id)?;
        validate_revision(input.expected_revision)?;
        validate_update_present([input.title.is_some(), input.body.is_some()])?;
        if let Some(v) = &input.title {
            validate_title(v)?;
        }
        if let Some(v) = &input.body {
            validate_body(v)?;
        }
        validate_metadata(input.actor.as_deref(), input.message.as_deref())?;
        let target = format!("{}/{}", input.page_id, input.id);
        let page = fetch_page(&mut self.tx, &input.page_id)?;
        let title = input.title.as_ref().map(|v| v.trim());
        self.tx.exec_drop("UPDATE Section SET title=COALESCE(:title,title),body=COALESCE(:body,body),revision=revision+1,updatedAt=NOW(3) WHERE pageId=:page AND id=:id AND revision=:expected AND deletedAt IS NULL",params!{"title"=>title,"body"=>&input.body,"page"=>&input.page_id,"id"=>&input.id,"expected"=>input.expected_revision})?;
        if self.tx.affected_rows() == 0 {
            match fetch_section(&mut self.tx, &input.page_id, &input.id) {
                Ok(_) => return Err(WikiConflictError(target).into()),
                Err(WikiError::NotFound(_)) => {
                    return Err(WikiNotFoundError(format!("{}/{}", input.page_id, input.id)).into());
                }
                Err(error) => return Err(error),
            }
        }
        self.tx.exec_drop(
            "UPDATE Page SET revision=revision+1,updatedAt=NOW(3) WHERE id=:id",
            params! {"id"=>&input.page_id},
        )?;
        let section = fetch_section(&mut self.tx, &input.page_id, &input.id)?;
        insert_edit(
            &mut self.tx,
            &page,
            &section.id,
            "section",
            "update",
            section.revision,
            Some(section.body.clone()),
            Some(section.title.clone()),
            input.actor.as_deref(),
            input.message.as_deref(),
        )?;
        Ok(section)
    }
}

impl Wiki {
    pub fn query_page(&self, id: &str) -> Result<Option<Page>, WikiError> {
        self.transaction(|tx| tx.query_page(id))
    }

    pub fn search_pages(&self, query: &str) -> Result<Vec<Page>, WikiError> {
        let mut conn = self.db.get_conn()?;
        let term = query.trim();
        let sql = if term.is_empty() {
            page_select("WHERE p.deletedAt IS NULL ORDER BY p.quadrant ASC, p.id ASC")
        } else {
            page_select(
                "WHERE p.deletedAt IS NULL AND (LOCATE(:term, p.id) > 0 OR LOCATE(:term, p.title) > 0 OR LOCATE(:term, p.body) > 0) ORDER BY p.quadrant ASC, p.id ASC",
            )
        };
        let rows: Vec<Row> = if term.is_empty() {
            conn.query(sql)?
        } else {
            conn.exec(sql, params! {"term" => term})?
        };
        rows.into_iter().map(page_from_row).collect()
    }

    pub fn search_page_summaries(&self) -> Result<Vec<PageSummary>, WikiError> {
        let rows: Vec<Row> = self.db.get_conn()?.query("SELECT id, title, quadrant, description FROM Page WHERE deletedAt IS NULL ORDER BY quadrant ASC, id ASC")?;
        rows.into_iter()
            .map(|r| {
                Ok(PageSummary {
                    id: required(&r, "id")?,
                    title: required(&r, "title")?,
                    quadrant: quadrant_from_row(&r, "quadrant")?,
                    description: r.get("description"),
                })
            })
            .collect()
    }

    pub fn search_pages_for_review(&self) -> Result<Vec<PageForReview>, WikiError> {
        let rows: Vec<Row> = self.db.get_conn()?.query("SELECT id, title, sourcePaths, sourceRevision, verifiedAt FROM Page WHERE deletedAt IS NULL ORDER BY id ASC")?;
        let mut result = Vec::new();
        for r in rows {
            let (Some(paths), Some(revision), Some(verified)) = (
                r.get::<Option<String>, _>("sourcePaths").flatten(),
                r.get::<Option<String>, _>("sourceRevision").flatten(),
                r.get::<Option<NaiveDateTime>, _>("verifiedAt").flatten(),
            ) else {
                continue;
            };
            let paths = decode_paths(Some(paths))?.unwrap_or_default();
            if paths.is_empty() {
                continue;
            }
            result.push(PageForReview {
                id: required(&r, "id")?,
                title: required(&r, "title")?,
                source_paths: paths,
                source_revision: revision,
                verified_at: verified.and_utc(),
            });
        }
        Ok(result)
    }

    pub fn project_technologies(&self) -> Result<Vec<String>, WikiError> {
        Ok(self
            .db
            .get_conn()?
            .query("SELECT name FROM ProjectTechnology ORDER BY name ASC")?)
    }
    pub fn replace_project_technologies(&self, technologies: &[String]) -> Result<(), WikiError> {
        let names = normalize_technologies(technologies)?;
        let mut conn = self.db.get_conn()?;
        let mut tx = conn.start_transaction(TxOpts::default())?;
        tx.query_drop("DELETE FROM ProjectTechnology")?;
        for name in names {
            tx.exec_drop(
                "INSERT INTO ProjectTechnology (name) VALUES (:name)",
                params! {"name" => name},
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    pub fn create_page(&self, input: CreatePage) -> Result<Page, WikiError> {
        self.transaction(|tx| tx.create_page(input))
    }

    pub fn update_page(&self, input: UpdatePage) -> Result<Page, WikiError> {
        self.transaction(|tx| tx.update_page(input))
    }

    pub fn delete_page(&self, input: DeleteItem) -> Result<DeleteResult, WikiError> {
        validate_id(&input.id)?;
        validate_revision(input.expected_revision)?;
        validate_metadata(input.actor.as_deref(), input.message.as_deref())?;
        let mut conn = self.db.get_conn()?;
        let mut tx = conn.start_transaction(TxOpts::default())?;
        let page = fetch_page(&mut tx, &input.id)?;
        tx.exec_drop("UPDATE Page SET deletedAt=NOW(3),revision=revision+1,updatedAt=NOW(3) WHERE id=:id AND revision=:expected AND deletedAt IS NULL",params!{"id"=>&input.id,"expected"=>input.expected_revision})?;
        if tx.affected_rows() == 0 {
            return Err(WikiConflictError(input.id).into());
        }
        let revision = page.revision + 1;
        insert_edit(
            &mut tx,
            &page,
            &page.id,
            "page",
            "delete",
            revision,
            Some(page.body.clone()),
            None,
            input.actor.as_deref(),
            input.message.as_deref(),
        )?;
        tx.commit()?;
        Ok(DeleteResult {
            id: page.id,
            revision,
        })
    }

    pub fn create_section(&self, input: CreateSection) -> Result<Section, WikiError> {
        self.transaction(|tx| tx.create_section(input))
    }

    pub fn update_section(&self, input: UpdateSection) -> Result<Section, WikiError> {
        self.transaction(|tx| tx.update_section(input))
    }

    pub fn delete_section(&self, input: DeleteSection) -> Result<DeleteResult, WikiError> {
        validate_id(&input.page_id)?;
        validate_id(&input.id)?;
        validate_revision(input.expected_revision)?;
        validate_metadata(input.actor.as_deref(), input.message.as_deref())?;
        let target = format!("{}/{}", input.page_id, input.id);
        let mut conn = self.db.get_conn()?;
        let mut tx = conn.start_transaction(TxOpts::default())?;
        let page = fetch_page(&mut tx, &input.page_id)?;
        let section = fetch_section(&mut tx, &input.page_id, &input.id)?;
        tx.exec_drop("UPDATE Section SET deletedAt=NOW(3),revision=revision+1,updatedAt=NOW(3) WHERE pageId=:page AND id=:id AND revision=:expected AND deletedAt IS NULL",params!{"page"=>&input.page_id,"id"=>&input.id,"expected"=>input.expected_revision})?;
        if tx.affected_rows() == 0 {
            return Err(WikiConflictError(target).into());
        }
        tx.exec_drop(
            "UPDATE Page SET revision=revision+1,updatedAt=NOW(3) WHERE id=:id",
            params! {"id"=>&input.page_id},
        )?;
        let revision = section.revision + 1;
        insert_edit(
            &mut tx,
            &page,
            &section.id,
            "section",
            "delete",
            revision,
            Some(section.body),
            Some(section.title),
            input.actor.as_deref(),
            input.message.as_deref(),
        )?;
        tx.commit()?;
        Ok(DeleteResult {
            id: section.id,
            revision,
        })
    }

    pub fn history(&self, page_id: &str) -> Result<Vec<Edit>, WikiError> {
        self.transaction(|tx| tx.history(page_id))
    }
}

fn page_select(suffix: &str) -> String {
    format!(
        "SELECT p.id,p.title,p.quadrant,p.body,p.revision,p.createdAt,p.updatedAt,p.deletedAt,p.description,p.sourcePaths,p.sourceRevision,p.verifiedAt FROM Page p {suffix}"
    )
}
fn validate_id(s: &str) -> Result<(), WikiError> {
    if s.is_empty()
        || s.chars().count() > 191
        || !s.as_bytes()[0].is_ascii_alphanumeric()
        || !s
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
    {
        Err(WikiError::Validation("Invalid id".into()))
    } else {
        Ok(())
    }
}
fn validate_title(s: &str) -> Result<(), WikiError> {
    let t = s.trim();
    if t.is_empty() || t.encode_utf16().count() > 255 || t.chars().any(|c| c == '\r' || c == '\n') {
        Err(WikiError::Validation("Invalid title".into()))
    } else {
        Ok(())
    }
}
fn validate_body(s: &str) -> Result<(), WikiError> {
    if s.encode_utf16().count() > 1_000_000 {
        Err(WikiError::Validation(
            "Body exceeds 1000000 characters".into(),
        ))
    } else {
        Ok(())
    }
}
fn validate_description(s: Option<&str>) -> Result<(), WikiError> {
    if let Some(v) = s {
        let t = v.trim();
        if t.is_empty() || t.encode_utf16().count() > 500 {
            return Err(WikiError::Validation("Invalid description".into()));
        }
    }
    Ok(())
}
fn validate_revision(r: u32) -> Result<(), WikiError> {
    if r == 0 {
        Err(WikiError::Validation(
            "Revision must be a positive integer".into(),
        ))
    } else {
        Ok(())
    }
}
fn validate_metadata(a: Option<&str>, m: Option<&str>) -> Result<(), WikiError> {
    if a.is_some_and(|v| v.encode_utf16().count() > 191)
        || m.is_some_and(|v| v.encode_utf16().count() > 1000)
    {
        Err(WikiError::Validation("Invalid edit metadata".into()))
    } else {
        Ok(())
    }
}
fn validate_paths(paths: &[String]) -> Result<(), WikiError> {
    if paths.len() > 100 {
        return Err(WikiError::Validation(
            "At most 100 source paths are allowed".into(),
        ));
    }
    let mut seen = std::collections::HashSet::new();
    for p in paths {
        if p.is_empty()
            || p.encode_utf16().count() > 500
            || p.starts_with('/')
            || p.contains('\\')
            || p.chars().any(|c| c == '\0' || c == '\r' || c == '\n')
            || p.split('/').any(|x| x == "." || x == "..")
        {
            return Err(WikiError::Validation(
                "Source paths must be project-relative paths".into(),
            ));
        }
        if !seen.insert(p) {
            return Err(WikiError::Validation("Source paths must be unique".into()));
        }
    }
    Ok(())
}
fn validate_source_revision(s: &str) -> Result<(), WikiError> {
    if !matches!(s.len(), 40 | 64) || !s.bytes().all(|b| b.is_ascii_hexdigit()) {
        Err(WikiError::Validation(
            "Source revision must be a full SHA-1 or SHA-256 hash".into(),
        ))
    } else {
        Ok(())
    }
}
fn validate_provenance_presence(
    paths: &Option<Option<Vec<String>>>,
    revision: &Option<Option<String>>,
    verified: &Option<Option<String>>,
) -> Result<(), WikiError> {
    let presence = [paths.is_some(), revision.is_some(), verified.is_some()];
    if presence.iter().all(|v| !*v) {
        return Ok(());
    }
    if !presence.iter().all(|v| *v) {
        return Err(WikiError::Validation(
            "Page provenance must be complete".into(),
        ));
    }
    let values = [
        paths.as_ref().is_some_and(Option::is_some),
        revision.as_ref().is_some_and(Option::is_some),
        verified.as_ref().is_some_and(Option::is_some),
    ];
    if values.iter().all(|v| !*v) || values.iter().all(|v| *v) {
        Ok(())
    } else {
        Err(WikiError::Validation(
            "Page provenance must be complete".into(),
        ))
    }
}
fn parse_timestamp(s: Option<&str>) -> Result<Option<NaiveDateTime>, WikiError> {
    match s {
        None => Ok(None),
        Some(v) => {
            let parsed = DateTime::parse_from_rfc3339(v).map_err(|_| {
                WikiError::Validation("verifiedAt must be a valid ISO datetime".into())
            })?;
            Ok(Some(parsed.with_timezone(&Utc).naive_utc()))
        }
    }
}
fn validate_provenance(
    paths: Option<&[String]>,
    revision: Option<&str>,
    verified: Option<&str>,
    allow_absent: bool,
) -> Result<(), WikiError> {
    if let Some(p) = paths {
        validate_paths(p)?
    }
    if let Some(r) = revision {
        validate_source_revision(r)?
    }
    parse_timestamp(verified)?;
    if allow_absent && paths.is_none() && revision.is_none() && verified.is_none() {
        return Ok(());
    }
    let all_null = paths.is_none() && revision.is_none() && verified.is_none();
    let all_some = paths.is_some() && revision.is_some() && verified.is_some();
    if all_null || all_some {
        Ok(())
    } else {
        Err(WikiError::Validation(
            "Page provenance must be complete".into(),
        ))
    }
}
fn validate_update_provenance(
    p: Option<Option<&[String]>>,
    r: Option<Option<&str>>,
    v: Option<Option<&str>>,
) -> Result<(), WikiError> {
    if p.is_none() && r.is_none() && v.is_none() {
        return Ok(());
    }
    if let Some(Some(x)) = p {
        validate_paths(x)?
    }
    if let Some(Some(x)) = r {
        validate_source_revision(x)?
    }
    if let Some(Some(x)) = v {
        parse_timestamp(Some(x))?;
    }
    let vals = [
        p.map(|x| x.is_some()),
        r.map(|x| x.is_some()),
        v.map(|x| x.is_some()),
    ];
    let present = vals.iter().filter(|x| x.is_some()).count();
    if present == 3 && vals.iter().all(|x| *x == Some(false))
        || present == 3 && vals.iter().all(|x| *x == Some(true))
    {
        Ok(())
    } else {
        Err(WikiError::Validation(
            "Page provenance must be complete".into(),
        ))
    }
}
fn validate_update_present(fields: impl IntoIterator<Item = bool>) -> Result<(), WikiError> {
    if fields.into_iter().any(|v| v) {
        Ok(())
    } else {
        Err(WikiError::Validation(
            "At least one wiki field must change".into(),
        ))
    }
}
fn encode_paths(p: Option<&[String]>) -> Result<Option<String>, WikiError> {
    p.map(serde_json::to_string).transpose().map_err(Into::into)
}
fn decode_paths(p: Option<String>) -> Result<Option<Vec<String>>, WikiError> {
    p.map(|s| {
        let paths: Vec<String> = serde_json::from_str(&s)?;
        validate_paths(&paths)?;
        Ok(paths)
    })
    .transpose()
}
fn required<T: mysql::prelude::FromValue>(r: &Row, k: &str) -> Result<T, WikiError> {
    r.get(k)
        .ok_or_else(|| WikiError::Data(format!("missing or invalid SQL field {k}")))
}
fn dt(r: &Row, k: &str) -> Result<DateTime<Utc>, WikiError> {
    Ok(required::<NaiveDateTime>(r, k)?.and_utc())
}
fn quadrant_from_row(r: &Row, k: &str) -> Result<Quadrant, WikiError> {
    required::<String>(r, k)?.try_into()
}
fn page_from_row(r: Row) -> Result<Page, WikiError> {
    Ok(Page {
        id: required(&r, "id")?,
        title: required(&r, "title")?,
        quadrant: quadrant_from_row(&r, "quadrant")?,
        body: required(&r, "body")?,
        revision: required(&r, "revision")?,
        created_at: dt(&r, "createdAt")?,
        updated_at: dt(&r, "updatedAt")?,
        deleted_at: r
            .get::<Option<NaiveDateTime>, _>("deletedAt")
            .flatten()
            .map(|value| value.and_utc()),
        description: r.get::<Option<String>, _>("description").flatten(),
        source_paths: decode_paths(r.get::<Option<String>, _>("sourcePaths").flatten())?,
        source_revision: r.get::<Option<String>, _>("sourceRevision").flatten(),
        verified_at: r
            .get::<Option<NaiveDateTime>, _>("verifiedAt")
            .flatten()
            .map(|value| value.and_utc()),
        sections: None,
    })
}
fn section_from_row(r: Row) -> Result<Section, WikiError> {
    Ok(Section {
        id: required(&r, "id")?,
        page_id: required(&r, "pageId")?,
        title: required(&r, "title")?,
        body: required(&r, "body")?,
        revision: required(&r, "revision")?,
        created_at: dt(&r, "createdAt")?,
        updated_at: dt(&r, "updatedAt")?,
        deleted_at: r
            .get::<Option<NaiveDateTime>, _>("deletedAt")
            .flatten()
            .map(|x| x.and_utc()),
    })
}
fn edit_from_row(r: Row) -> Result<Edit, WikiError> {
    Ok(Edit {
        id: required(&r, "id")?,
        page_id: required(&r, "pageId")?,
        target_id: required(&r, "targetId")?,
        target: required(&r, "target")?,
        operation: required(&r, "operation")?,
        revision: required(&r, "revision")?,
        title: required(&r, "title")?,
        quadrant: quadrant_from_row(&r, "quadrant")?,
        body: r.get::<Option<String>, _>("body").flatten(),
        description: r.get::<Option<String>, _>("description").flatten(),
        section_title: r.get::<Option<String>, _>("sectionTitle").flatten(),
        source_paths: decode_paths(r.get::<Option<String>, _>("sourcePaths").flatten())?,
        source_revision: r.get::<Option<String>, _>("sourceRevision").flatten(),
        verified_at: r
            .get::<Option<NaiveDateTime>, _>("verifiedAt")
            .flatten()
            .map(|value| value.and_utc()),
        actor: r.get::<Option<String>, _>("actor").flatten(),
        message: r.get::<Option<String>, _>("message").flatten(),
        created_at: dt(&r, "createdAt")?,
    })
}
fn fetch_page<Q: Queryable>(q: &mut Q, id: &str) -> Result<Page, WikiError> {
    let row = q
        .exec_first::<Row, _, _>(
            page_select("WHERE p.id=:id AND p.deletedAt IS NULL"),
            params! {"id"=>id},
        )?
        .ok_or_else(|| WikiNotFoundError(id.to_owned()))?;
    page_from_row(row)
}
fn fetch_section<Q: Queryable>(q: &mut Q, page_id: &str, id: &str) -> Result<Section, WikiError> {
    let row=q.exec_first::<Row,_,_>("SELECT id,pageId,title,body,revision,createdAt,updatedAt,deletedAt FROM Section WHERE pageId=:page AND id=:id AND deletedAt IS NULL",params!{"page"=>page_id,"id"=>id})?.ok_or_else(||WikiNotFoundError(format!("{page_id}/{id}")))?;
    section_from_row(row)
}
fn insert_edit<Q: Queryable>(
    q: &mut Q,
    page: &Page,
    target_id: &str,
    target: &str,
    operation: &str,
    revision: u32,
    body: Option<String>,
    section_title: Option<String>,
    actor: Option<&str>,
    message: Option<&str>,
) -> Result<(), WikiError> {
    let paths = encode_paths(page.source_paths.as_deref())?;
    q.exec_drop("INSERT INTO Edit (id,pageId,targetId,target,operation,revision,title,quadrant,body,description,sectionTitle,sourcePaths,sourceRevision,verifiedAt,actor,message) VALUES (:id,:page,:target_id,:target,:operation,:revision,:title,:quadrant,:body,:description,:section_title,:paths,:source_revision,:verified,:actor,:message)",params!{"id"=>Uuid::new_v4().to_string(),"page"=>&page.id,"target_id"=>target_id,"target"=>target,"operation"=>operation,"revision"=>revision,"title"=>&page.title,"quadrant"=>page.quadrant.as_str(),"body"=>body,"description"=>&page.description,"section_title"=>section_title,"paths"=>paths,"source_revision"=>&page.source_revision,"verified"=>page.verified_at.map(|v|v.naive_utc()),"actor"=>actor,"message"=>message})?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ids_follow_contract() {
        assert!(validate_id("a.b-9_x").is_ok());
        assert!(validate_id("_bad").is_err());
        assert!(validate_id(&"a".repeat(192)).is_err());
    }
    #[test]
    fn title_and_body_follow_contract() {
        assert!(validate_title("  title ").is_ok());
        assert!(validate_title("a\nb").is_err());
        assert!(validate_title(" \t ").is_err());
        assert!(validate_body(&"x".repeat(1_000_001)).is_err());
    }
    #[test]
    fn paths_are_safe_and_unique() {
        assert!(validate_paths(&vec!["src/main.rs".into()]).is_ok());
        assert!(validate_paths(&vec!["../escape".into()]).is_err());
        assert!(validate_paths(&vec!["a".into(), "a".into()]).is_err());
    }
    #[test]
    fn revisions_and_provenance_are_strict() {
        assert!(validate_source_revision(&"a".repeat(40)).is_ok());
        assert!(validate_source_revision(&"g".repeat(40)).is_err());
        assert!(validate_source_revision(&"a".repeat(39)).is_err());
        assert!(parse_timestamp(Some("2025-01-01T00:00:00Z")).is_ok());
        assert!(parse_timestamp(Some("yesterday")).is_err());
        assert!(validate_provenance(None, None, None, true).is_ok());
        assert!(validate_provenance(Some(&[]), None, None, true).is_err());
    }
    #[test]
    fn create_provenance_tracks_absence_and_null() {
        let paths = Some(None);
        let revision = Some(None);
        let verified = Some(None);
        assert!(validate_provenance_presence(&None, &None, &None).is_ok());
        assert!(validate_provenance_presence(&paths, &revision, &verified).is_ok());
        assert!(validate_provenance_presence(&paths, &None, &None).is_err());
        let values = Some(Some("a".repeat(40)));
        let source_paths = Some(Some(vec!["src/lib.rs".to_owned()]));
        let verified_at = Some(Some("2025-01-01T00:00:00Z".to_owned()));
        assert!(validate_provenance_presence(&source_paths, &values, &verified_at).is_ok());
    }
}
