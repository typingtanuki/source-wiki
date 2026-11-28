use mysql::{Pool, prelude::Queryable};
use std::io::Write;
use std::{
    collections::HashMap,
    env, fs,
    net::TcpListener,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    thread,
    time::{Duration, Instant},
};
use thiserror::Error;
use uuid::Uuid;
pub(crate) const DATABASE: &str = "source_wiki";
pub(crate) const LEGACY_DATABASE: &str = "source_explainer";

const MIGRATIONS: &[(&str, &str)] = &[
    (
        "20261027120000_init",
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../migrations/20261027120000_init/migration.sql"
        )),
    ),
    (
        "20261030150000_project_technologies",
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../migrations/20261030150000_project_technologies/migration.sql"
        )),
    ),
    (
        "20261030170000_page_descriptions",
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../migrations/20261030170000_page_descriptions/migration.sql"
        )),
    ),
    (
        "20261116120000_page_provenance",
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../migrations/20261116120000_page_provenance/migration.sql"
        )),
    ),
];

#[derive(Debug, Error)]
pub enum ServerError {
    #[error(
        "Dolt executable was not found; set SOURCE_WIKI_DOLT_BIN or DOLT_BIN, or add dolt to PATH"
    )]
    ExecutableNotFound,
    #[error("failed to prepare Dolt data directory {path}: {source}")]
    DataDirectory {
        path: PathBuf,
        source: std::io::Error,
    },

    #[error(
        "both legacy data at {legacy} and destination {destination} exist; refusing to overwrite or merge"
    )]
    DataMigrationConflict { legacy: PathBuf, destination: PathBuf },
    #[error("failed to run Dolt command: {0}")]
    Process(#[from] std::io::Error),
    #[error("Dolt initialization failed: {0}")]
    Initialization(String),
    #[error("failed to bind local Dolt server port: {0}")]
    Port(#[source] std::io::Error),
    #[error("failed to connect to Dolt SQL server: {0}")]
    Connection(#[from] mysql::Error),
    #[error("Dolt SQL server exited before becoming ready: {0}")]
    EarlyExit(String),
    #[error("Dolt SQL server did not become ready before the deadline: {0}")]
    StartupTimeout(String),
    #[error("failed to access Dolt credentials at {path}: {source}")]
    CredentialFile {
        path: PathBuf,
        source: std::io::Error,
    },
    #[error("migration {name} failed: {source}")]
    Migration { name: String, source: mysql::Error },
}
pub struct DoltServer {
    child: Child,
    pool: Pool,
    port: u16,
}

struct ChildGuard(Option<Child>);

impl ChildGuard {
    fn new(child: Child) -> Self {
        Self(Some(child))
    }

    fn process(&mut self) -> &mut Child {
        self.0
            .as_mut()
            .expect("child guard always owns its process")
    }

    fn into_inner(mut self) -> Child {
        self.0.take().expect("child guard always owns its process")
    }
}

impl Drop for ChildGuard {
    fn drop(&mut self) {
        if let Some(child) = &mut self.0 {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

impl DoltServer {
    pub fn start(data_root: impl AsRef<Path>) -> Result<Self, ServerError> {
        let data_root = data_root.as_ref();
        migrate_legacy_storage(data_root)?;
        create_private_dir(data_root)?;
        let db_dir = data_root.join(DATABASE);
        if !db_dir.join(".dolt").is_dir() {
            let executable = find_dolt_executable().ok_or(ServerError::ExecutableNotFound)?;
            initialize_database(&executable, &db_dir)?;
        }
        let executable = find_dolt_executable().ok_or(ServerError::ExecutableNotFound)?;
        let listener = bind_local_listener()?;
        let port = listener.local_addr().map_err(ServerError::Port)?.port();
        drop(listener);
        let child = Command::new(executable)
            .arg("sql-server")
            .arg("--host=127.0.0.1")
            .arg(format!("--port={port}"))
            .arg(format!("--data-dir={}", data_root.display()))
            .env("DOLT_METRICS_DISABLED", "1")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::inherit())
            .spawn()?;
        let mut child = ChildGuard::new(child);

        let credentials_path = data_root.join(".source-wiki-root-password");
        let mut password = read_password(&credentials_path)?;
        let opts = connection_options(port, password.as_deref())?;
        let deadline = Instant::now() + Duration::from_secs(30);
        let conn = loop {
            match mysql::Conn::new(opts.clone()) {
                Ok(mut conn) => {
                    if let Some(status) = child.process().try_wait()? {
                        return Err(ServerError::EarlyExit(status.to_string()));
                    }
                    if password.is_none() {
                        let generated = Uuid::new_v4().simple().to_string();
                        store_password(&credentials_path, &generated)?;
                        if let Err(error) = conn.query_drop(format!(
                            "ALTER USER 'root'@'localhost' IDENTIFIED BY '{generated}'"
                        )) {
                            let _ = fs::remove_file(&credentials_path);
                            return Err(ServerError::Initialization(format!(
                                "failed to secure the Dolt SQL root account: {error}"
                            )));
                        }
                        password = Some(generated);
                    }
                    conn.query_drop("REVOKE FILE ON *.* FROM 'root'@'localhost'")
                        .map_err(|error| {
                            ServerError::Initialization(format!(
                                "failed to revoke Dolt SQL FILE privilege: {error}"
                            ))
                        })?;
                    run_migrations(&mut conn)?;
                    break conn;
                }
                Err(error) => {
                    if let Some(status) = child.process().try_wait()? {
                        return Err(ServerError::EarlyExit(format!("{status}; {error}")));
                    }
                    if Instant::now() >= deadline {
                        return Err(ServerError::StartupTimeout(error.to_string()));
                    }
                    thread::sleep(Duration::from_millis(100));
                }
            }
        };
        drop(conn);
        let pool_opts = connection_options(port, password.as_deref())?;
        let pool = Pool::new(pool_opts)?;
        Ok(Self {
            child: child.into_inner(),
            pool,
            port,
        })
    }

    pub fn pool(&self) -> &Pool {
        &self.pool
    }

    pub fn wiki(&self) -> crate::wiki::Wiki {
        crate::wiki::Wiki::new(self.pool.clone())
    }

    pub fn port(&self) -> u16 {
        self.port
    }
}

impl Drop for DoltServer {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn migrate_legacy_storage(data_root: &Path) -> Result<(), ServerError> {
    migrate_legacy_default_root(data_root)?;
    let legacy_database = data_root.join(LEGACY_DATABASE);
    if !legacy_database.join(".dolt").is_dir() {
        return Ok(());
    }
    let database = data_root.join(DATABASE);
    if database.exists() {
        return Err(ServerError::DataMigrationConflict {
            legacy: legacy_database,
            destination: database,
        });
    }
    fs::rename(&legacy_database, &database).map_err(|source| ServerError::DataDirectory {
        path: database,
        source,
    })
}

fn migrate_legacy_default_root(data_root: &Path) -> Result<(), ServerError> {
    if data_root.file_name().and_then(|name| name.to_str()) != Some(".source-wiki") {
        return Ok(());
    }
    let Some(parent) = data_root.parent() else {
        return Ok(());
    };
    let legacy_root = parent.join(".dolt");
    if !legacy_root.is_dir() {
        return Ok(());
    }
    if data_root.exists() {
        let legacy_database = legacy_root.join(LEGACY_DATABASE).join(".dolt");
        let database = data_root.join(DATABASE).join(".dolt");
        if legacy_database.is_dir() && !database.is_dir() {
            return Err(ServerError::DataMigrationConflict {
                legacy: legacy_root,
                destination: data_root.to_path_buf(),
            });
        }
        return Ok(());
    }
    fs::rename(&legacy_root, data_root).map_err(|source| ServerError::DataDirectory {
        path: data_root.to_path_buf(),
        source,
    })
}

fn connection_options(port: u16, password: Option<&str>) -> Result<mysql::Opts, ServerError> {
    let url = match password {
        Some(password) => format!("mysql://root:{password}@127.0.0.1:{port}/{DATABASE}"),
        None => format!("mysql://root@127.0.0.1:{port}/{DATABASE}"),
    };
    mysql::Opts::from_url(&url).map_err(|error| ServerError::Initialization(error.to_string()))
}

fn read_password(path: &Path) -> Result<Option<String>, ServerError> {
    match fs::read_to_string(path) {
        Ok(password)
            if password.len() == 32 && password.bytes().all(|byte| byte.is_ascii_hexdigit()) =>
        {
            Ok(Some(password))
        }
        Ok(_) => Err(ServerError::Initialization(format!(
            "Dolt credentials at {} are invalid",
            path.display()
        ))),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(source) => Err(ServerError::CredentialFile {
            path: path.to_path_buf(),
            source,
        }),
    }
}

fn store_password(path: &Path, password: &str) -> Result<(), ServerError> {
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options
        .open(path)
        .map_err(|source| ServerError::CredentialFile {
            path: path.to_path_buf(),
            source,
        })?;
    if let Err(source) = file
        .write_all(password.as_bytes())
        .and_then(|()| file.sync_all())
    {
        drop(file);
        let _ = fs::remove_file(path);
        return Err(ServerError::CredentialFile {
            path: path.to_path_buf(),
            source,
        });
    }
    Ok(())
}

fn find_dolt_executable() -> Option<PathBuf> {
    for key in ["SOURCE_WIKI_DOLT_BIN", "DOLT_BIN"] {
        if let Some(value) = env::var_os(key) {
            if !value.is_empty() {
                return Some(PathBuf::from(value));
            }
        }
    }
    if let Ok(current_exe) = env::current_exe() {
        if let Some(directory) = current_exe.parent() {
            let bundled = directory.join(executable_name("dolt"));
            if bundled.is_file() {
                return Some(bundled);
            }
        }
    }
    env::split_paths(&env::var_os("PATH")?)
        .map(|p| p.join(executable_name("dolt")))
        .find(|p| p.is_file())
}

fn executable_name(name: &str) -> String {
    if cfg!(windows) && !name.to_ascii_lowercase().ends_with(".exe") {
        format!("{name}.exe")
    } else {
        name.to_owned()
    }
}

#[cfg(unix)]
fn create_private_dir(path: &Path) -> Result<(), ServerError> {
    use std::os::unix::fs::DirBuilderExt;
    if path.exists() {
        if !path.is_dir() {
            return Err(ServerError::DataDirectory {
                path: path.to_path_buf(),
                source: std::io::Error::new(
                    std::io::ErrorKind::NotADirectory,
                    "path exists and is not a directory",
                ),
            });
        }
        return Ok(());
    }
    let mut builder = fs::DirBuilder::new();
    builder.recursive(true).mode(0o700);
    builder
        .create(path)
        .map_err(|source| ServerError::DataDirectory {
            path: path.to_path_buf(),
            source,
        })
}

#[cfg(not(unix))]
fn create_private_dir(path: &Path) -> Result<(), ServerError> {
    fs::create_dir_all(path).map_err(|source| ServerError::DataDirectory {
        path: path.to_path_buf(),
        source,
    })
}

fn bind_local_listener() -> Result<TcpListener, ServerError> {
    TcpListener::bind("127.0.0.1:0").map_err(ServerError::Port)
}
fn initialize_database(executable: &Path, db_dir: &Path) -> Result<(), ServerError> {
    create_private_dir(db_dir)?;
    let output = Command::new(executable)
        .arg("init")
        .arg("--name=Source Wiki")
        .arg("--email=wiki@localhost")
        .env("DOLT_METRICS_DISABLED", "1")
        .current_dir(db_dir)
        .output()?;
    if !output.status.success() {
        return Err(ServerError::Initialization(format!(
            "{}",
            String::from_utf8_lossy(&output.stderr)
        )));
    }
    if !db_dir.join(".dolt").is_dir() {
        return Err(ServerError::Initialization(format!(
            "Dolt init did not create {}",
            db_dir.display()
        )));
    }
    Ok(())
}

fn run_migrations<Q: Queryable>(conn: &mut Q) -> Result<(), ServerError> {
    conn.query_drop("CREATE TABLE IF NOT EXISTS `_WikiMigration` (`name` VARCHAR(191) NOT NULL PRIMARY KEY, `appliedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)")?;
    let mut prior = false;
    for (name, script) in MIGRATIONS {
        let applied: Option<String> = conn.exec_first(
            "SELECT `name` FROM `_WikiMigration` WHERE `name` = ?",
            (*name,),
        )?;
        if applied.is_some() {
            prior = true;
            continue;
        }
        if !prior && legacy_schema_exists(conn) {
            conn.exec_drop("INSERT INTO `_WikiMigration` (`name`) VALUES (?)", (*name,))
                .map_err(|source| ServerError::Migration {
                    name: (*name).to_owned(),
                    source,
                })?;
        } else {
            let sql = script
                .lines()
                .filter(|line| !line.trim_start().starts_with("--"))
                .collect::<Vec<_>>()
                .join("\n");
            for statement in sql.split(';').map(str::trim).filter(|s| !s.is_empty()) {
                conn.query_drop(statement)
                    .map_err(|source| ServerError::Migration {
                        name: (*name).to_owned(),
                        source,
                    })?;
            }
            conn.exec_drop("INSERT INTO `_WikiMigration` (`name`) VALUES (?)", (*name,))
                .map_err(|source| ServerError::Migration {
                    name: (*name).to_owned(),
                    source,
                })?;
        }
        prior = true;
    }
    Ok(())
}

fn legacy_schema_exists<Q: Queryable>(conn: &mut Q) -> bool {
    let columns: Result<Vec<(String, String)>, mysql::Error> = conn.query("SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.columns WHERE TABLE_SCHEMA = DATABASE()");
    let Ok(columns) = columns else {
        return false;
    };
    let mut found: HashMap<&str, HashMap<String, bool>> = HashMap::new();
    for (table, column) in columns {
        found
            .entry(match table.as_str() {
                "Page" => "Page",
                "Section" => "Section",
                "Edit" => "Edit",
                _ => continue,
            })
            .or_default()
            .insert(column, true);
    }
    let required: [(&str, &[&str]); 3] = [
        (
            "Page",
            &[
                "id",
                "title",
                "quadrant",
                "body",
                "revision",
                "createdAt",
                "updatedAt",
                "deletedAt",
            ],
        ),
        (
            "Section",
            &[
                "id",
                "pageId",
                "title",
                "body",
                "revision",
                "createdAt",
                "updatedAt",
                "deletedAt",
            ],
        ),
        (
            "Edit",
            &[
                "id",
                "pageId",
                "targetId",
                "target",
                "operation",
                "revision",
                "title",
                "quadrant",
                "body",
                "sectionTitle",
                "actor",
                "message",
                "createdAt",
            ],
        ),
    ];
    required.iter().all(|(table, cols)| {
        cols.iter()
            .all(|col| found.get(table).is_some_and(|v| v.contains_key(*col)))
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn executable_name_is_platform_safe() {
        assert_eq!(
            executable_name("dolt"),
            if cfg!(windows) { "dolt.exe" } else { "dolt" }
        );
        assert_eq!(executable_name("dolt.exe"), "dolt.exe");
    }
    #[test]
    fn port_selection_returns_ephemeral_loopback_port() {
        let port = bind_local_listener()
            .expect("bind ephemeral loopback port")
            .local_addr()
            .expect("read ephemeral loopback port")
            .port();
        assert_ne!(port, 0);
    }

    #[test]
    fn migrates_legacy_default_root_and_database_without_losing_files() {
        let temporary = tempfile::tempdir().expect("create temporary root");
        let legacy_root = temporary.path().join(".dolt");
        let legacy_database = legacy_root.join(LEGACY_DATABASE);
        let marker = legacy_database.join(".dolt").join("marker");
        fs::create_dir_all(marker.parent().unwrap()).unwrap();
        fs::write(&marker, b"wiki data").unwrap();
        fs::write(
            legacy_root.join(".source-wiki-root-password"),
            b"credential",
        )
        .unwrap();
        let data_root = temporary.path().join(".source-wiki");

        migrate_legacy_storage(&data_root).expect("migrate legacy data");

        assert!(!legacy_root.exists());
        assert_eq!(
            fs::read(data_root.join(DATABASE).join(".dolt").join("marker")).unwrap(),
            b"wiki data"
        );
        assert_eq!(
            fs::read(data_root.join(".source-wiki-root-password")).unwrap(),
            b"credential"
        );
    }

    #[test]
    fn refuses_to_merge_legacy_data_when_new_root_already_exists() {
        let temporary = tempfile::tempdir().expect("create temporary root");
        let legacy_database = temporary.path().join(".dolt").join(LEGACY_DATABASE);
        fs::create_dir_all(legacy_database.join(".dolt")).unwrap();
        let data_root = temporary.path().join(".source-wiki");
        fs::create_dir_all(&data_root).unwrap();

        let result = migrate_legacy_storage(&data_root);

        assert!(matches!(
            result,
            Err(ServerError::DataMigrationConflict { .. })
        ));
        assert!(legacy_database.join(".dolt").is_dir());
    }
}
