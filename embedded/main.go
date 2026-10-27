package main

import (
	"bufio"
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	dolt "github.com/dolthub/driver/v2"
)

type request struct {
	ID        string `json:"id"`
	Op        string `json:"op"`
	SQL       string `json:"sql"`
	Args      []any  `json:"args"`
	Tx        string `json:"tx"`
	Isolation string `json:"isolation"`
}

type response struct {
	ID     string `json:"id"`
	OK     bool   `json:"ok"`
	Result any    `json:"result,omitempty"`
	Error  string `json:"error,omitempty"`
}

type resultSet struct {
	ColumnNames []string `json:"columnNames"`
	ColumnTypes []string `json:"columnTypes"`
	Rows        [][]any  `json:"rows"`
}

type queryer interface {
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
	ExecContext(context.Context, string, ...any) (sql.Result, error)
}

type engine struct {
	db  *sql.DB
	txs map[string]*sql.Tx
}

func main() {
	if len(os.Args) == 2 && os.Args[1] == "version" {
		fmt.Println("source-explainer embedded Dolt driver v2.4.1")
		return
	}
	if len(os.Args) < 2 {
		fatal("expected init, migrate, or serve mode")
	}
	mode := os.Args[1]
	flags := flag.NewFlagSet(mode, flag.ExitOnError)
	dataDir := flags.String("data-dir", "", "directory containing Dolt databases")
	database := flags.String("database", "source_explainer", "Dolt database name")
	commitName := flags.String("commit-name", "Source Explainer Wiki", "Dolt commit author")
	commitEmail := flags.String("commit-email", "wiki@localhost", "Dolt commit email")
	migrationDir := flags.String("migration-dir", "", "directory containing versioned SQL migrations")
	_ = flags.Parse(os.Args[2:])
	if *dataDir == "" {
		fatal("--data-dir is required")
	}
	if err := os.MkdirAll(*dataDir, 0o700); err != nil {
		fatal(err.Error())
	}

	cfg := dolt.Config{Directory: *dataDir, CommitName: *commitName, CommitEmail: *commitEmail, MultiStatements: true}
	if mode != "init" {
		cfg.Database = *database
	}
	connector, err := dolt.NewConnector(cfg)
	if err != nil {
		fatal(err.Error())
	}
	db := sql.OpenDB(connector)
	db.SetMaxIdleConns(1)
	defer db.Close()

	switch mode {
	case "init":
		if _, err := db.ExecContext(context.Background(), "CREATE DATABASE IF NOT EXISTS `"+strings.ReplaceAll(*database, "`", "``")+"`"); err != nil {
			fatal(err.Error())
		}
	case "migrate":
		if *migrationDir == "" {
			fatal("--migration-dir is required")
		}
		if err := migrate(context.Background(), db, *migrationDir); err != nil {
			fatal(err.Error())
		}
	case "serve":
		if err := db.Ping(); err != nil {
			fatal(err.Error())
		}
		serve(&engine{db: db, txs: make(map[string]*sql.Tx)})
	default:
		fatal("mode must be init, migrate, or serve")
	}
}

func migrate(ctx context.Context, db *sql.DB, dir string) error {
	if _, err := db.ExecContext(ctx, "CREATE TABLE IF NOT EXISTS `_WikiMigration` (`name` VARCHAR(191) NOT NULL PRIMARY KEY, `appliedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)"); err != nil {
		return err
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].Name() < entries[j].Name() })
	var prior string
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		name := entry.Name()
		var applied string
		err := db.QueryRowContext(ctx, "SELECT `name` FROM `_WikiMigration` WHERE `name` = ?", name).Scan(&applied)
		if err == nil {
			prior = name
			continue
		}
		if err != sql.ErrNoRows {
			return err
		}
		// shortcut: baseline only recognizes the three legacy tables; verify columns before supporting partial legacy schemas.
		if prior == "" && legacySchemaExists(ctx, db) {
			_, err = db.ExecContext(ctx, "INSERT INTO `_WikiMigration` (`name`) VALUES (?)", name)
		} else {
			script, readErr := os.ReadFile(filepath.Join(dir, name, "migration.sql"))
			if readErr != nil {
				return readErr
			}
			if _, err = db.ExecContext(ctx, string(script)); err == nil {
				_, err = db.ExecContext(ctx, "INSERT INTO `_WikiMigration` (`name`) VALUES (?)", name)
			}
		}
		if err != nil {
			return fmt.Errorf("migration %s: %w", name, err)
		}
		prior = name
	}
	return nil
}

func legacySchemaExists(ctx context.Context, db *sql.DB) bool {
	rows, err := db.QueryContext(ctx, "SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.columns WHERE TABLE_SCHEMA = DATABASE()")
	if err != nil {
		return false
	}
	defer rows.Close()
	found := map[string]map[string]bool{
		"Page":    {},
		"Section": {},
		"Edit":    {},
	}
	for rows.Next() {
		var table, column string
		if rows.Scan(&table, &column) != nil {
			return false
		}
		if columns, ok := found[table]; ok {
			columns[column] = true
		}
	}
	if rows.Err() != nil {
		return false
	}
	required := map[string][]string{
		"Page":    {"id", "title", "quadrant", "body", "revision", "createdAt", "updatedAt", "deletedAt"},
		"Section": {"id", "pageId", "title", "body", "revision", "createdAt", "updatedAt", "deletedAt"},
		"Edit":    {"id", "pageId", "targetId", "target", "operation", "revision", "title", "quadrant", "body", "sectionTitle", "actor", "message", "createdAt"},
	}
	for table, columns := range required {
		for _, column := range columns {
			if !found[table][column] {
				return false
			}
		}
	}
	return true
}

func serve(e *engine) {
	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 64*1024), 16*1024*1024)
	writer := bufio.NewWriter(os.Stdout)
	defer writer.Flush()
	for scanner.Scan() {
		var req request
		decoder := json.NewDecoder(strings.NewReader(scanner.Text()))
		decoder.UseNumber()
		if err := decoder.Decode(&req); err != nil {
			writeResponse(writer, response{OK: false, Error: err.Error()})
			continue
		}
		result, err := e.handle(req)
		resp := response{ID: req.ID, OK: err == nil, Result: result}
		if err != nil {
			resp.Error = err.Error()
		}
		if err := writeResponse(writer, resp); err != nil || req.Op == "close" {
			return
		}
	}
}

func (e *engine) handle(req request) (any, error) {
	ctx := context.Background()
	switch req.Op {
	case "ping":
		var one int
		return nil, e.db.QueryRowContext(ctx, "SELECT 1").Scan(&one)
	case "query":
		queryer, err := e.queryer(req.Tx)
		if err != nil {
			return nil, err
		}
		rows, err := queryer.QueryContext(ctx, req.SQL, decodeArgs(req.Args)...)
		if err != nil {
			return nil, err
		}
		defer rows.Close()
		columns, err := rows.ColumnTypes()
		if err != nil {
			return nil, err
		}
		result := resultSet{ColumnNames: make([]string, len(columns)), ColumnTypes: make([]string, len(columns)), Rows: make([][]any, 0)}
		for i, column := range columns {
			result.ColumnNames[i] = column.Name()
			result.ColumnTypes[i] = strings.ToUpper(column.DatabaseTypeName())
		}
		for rows.Next() {
			values := make([]any, len(columns))
			destinations := make([]any, len(columns))
			for i := range values {
				destinations[i] = &values[i]
			}
			if err := rows.Scan(destinations...); err != nil {
				return nil, err
			}
			for i := range values {
				values[i] = encodeValue(values[i], result.ColumnTypes[i])
			}
			result.Rows = append(result.Rows, values)
		}
		return result, rows.Err()
	case "execute":
		queryer, err := e.queryer(req.Tx)
		if err != nil {
			return nil, err
		}
		result, err := queryer.ExecContext(ctx, req.SQL, decodeArgs(req.Args)...)
		if err != nil {
			return nil, err
		}
		count, err := result.RowsAffected()
		return count, err
	case "script":
		_, err := e.db.ExecContext(ctx, req.SQL)
		return nil, err
	case "begin":
		options := &sql.TxOptions{}
		if req.Isolation != "" {
			if req.Isolation != "SERIALIZABLE" {
				return nil, fmt.Errorf("Dolt embedded driver only supports SERIALIZABLE isolation, got %q", req.Isolation)
			}
			options.Isolation = sql.LevelSerializable
		}
		tx, err := e.db.BeginTx(ctx, options)
		if err != nil {
			return nil, err
		}
		e.txs[req.Tx] = tx
		return nil, nil
	case "commit", "rollback":
		tx, ok := e.txs[req.Tx]
		if !ok {
			return nil, fmt.Errorf("transaction %q is not active", req.Tx)
		}
		delete(e.txs, req.Tx)
		if req.Op == "commit" {
			return nil, tx.Commit()
		}
		return nil, tx.Rollback()
	case "close":
		for id, tx := range e.txs {
			_ = tx.Rollback()
			delete(e.txs, id)
		}
		return nil, nil
	default:
		return nil, fmt.Errorf("unknown operation %q", req.Op)
	}
}

func (e *engine) queryer(id string) (queryer, error) {
	if id == "" {
		return e.db, nil
	}
	tx, ok := e.txs[id]
	if !ok {
		return nil, fmt.Errorf("transaction %q is not active", id)
	}
	return tx, nil
}

func decodeArgs(args []any) []any {
	result := make([]any, len(args))
	for i, value := range args {
		if number, ok := value.(json.Number); ok {
			if integer, err := number.Int64(); err == nil {
				result[i] = integer
				continue
			}
			if decimal, err := number.Float64(); err == nil {
				result[i] = decimal
				continue
			}
		}
		if tagged, ok := value.(map[string]any); ok {
			typ, _ := tagged["$type"].(string)
			raw, _ := tagged["value"].(string)
			switch typ {
			case "bytes":
				decoded, _ := base64.StdEncoding.DecodeString(raw)
				result[i] = decoded
				continue
			case "datetime":
				parsed, err := time.Parse(time.RFC3339Nano, raw)
				if err == nil {
					result[i] = parsed
					continue
				}
			case "bigint":
				parsed, err := json.Number(raw).Int64()
				if err == nil {
					result[i] = parsed
					continue
				}
			case "decimal":
				result[i] = raw
				continue
			}
		}
		result[i] = value
	}
	return result
}

func encodeValue(value any, dbType string) any {
	switch v := value.(type) {
	case nil, string, bool, int32, int16, int8, float64, float32, int:
		return v
	case int64:
		if strings.Contains(dbType, "BIGINT") {
			return map[string]string{"$type": "bigint", "value": fmt.Sprint(v)}
		}
		return v
	case []byte:
		if strings.Contains(dbType, "BLOB") || strings.Contains(dbType, "BINARY") || strings.Contains(dbType, "BIT") {
			return map[string]string{"$type": "bytes", "value": base64.StdEncoding.EncodeToString(v)}
		}
		return string(v)
	case time.Time:
		return map[string]string{"$type": "datetime", "value": v.UTC().Format(time.RFC3339Nano)}
	default:
		return fmt.Sprint(v)
	}
}

func writeResponse(writer *bufio.Writer, value response) error {
	if err := json.NewEncoder(writer).Encode(value); err != nil {
		return err
	}
	return writer.Flush()
}

func fatal(message string) {
	_, _ = io.WriteString(os.Stderr, message+"\n")
	os.Exit(1)
}
