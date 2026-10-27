package main

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"io"
	"testing"
)

type schemaConnector struct {
	columns [][2]string
}

func (c schemaConnector) Connect(context.Context) (driver.Conn, error) {
	return schemaConn{columns: c.columns}, nil
}

func (schemaConnector) Driver() driver.Driver { return schemaDriver{} }

type schemaDriver struct{}

func (schemaDriver) Open(string) (driver.Conn, error) {
	return nil, driver.ErrSkip
}

type schemaConn struct {
	columns [][2]string
}

func (schemaConn) Prepare(string) (driver.Stmt, error) { return nil, driver.ErrSkip }
func (schemaConn) Close() error                       { return nil }
func (schemaConn) Begin() (driver.Tx, error)           { return nil, driver.ErrSkip }

func (c schemaConn) QueryContext(context.Context, string, []driver.NamedValue) (driver.Rows, error) {
	return &schemaRows{columns: c.columns}, nil
}

type schemaRows struct {
	columns [][2]string
	index   int
}

func (schemaRows) Columns() []string { return []string{"TABLE_NAME", "COLUMN_NAME"} }
func (schemaRows) Close() error      { return nil }

func (r *schemaRows) Next(dest []driver.Value) error {
	if r.index == len(r.columns) {
		return io.EOF
	}
	dest[0], dest[1] = r.columns[r.index][0], r.columns[r.index][1]
	r.index++
	return nil
}

func TestLegacySchemaExistsRequiresAllColumns(t *testing.T) {
	columns := [][2]string{
		{"Page", "id"}, {"Page", "title"}, {"Page", "quadrant"}, {"Page", "body"},
		{"Page", "revision"}, {"Page", "createdAt"}, {"Page", "updatedAt"}, {"Page", "deletedAt"},
		{"Section", "id"}, {"Section", "pageId"}, {"Section", "title"}, {"Section", "body"},
		{"Section", "revision"}, {"Section", "createdAt"}, {"Section", "updatedAt"}, {"Section", "deletedAt"},
		{"Edit", "id"}, {"Edit", "pageId"}, {"Edit", "targetId"}, {"Edit", "target"},
		{"Edit", "operation"}, {"Edit", "revision"}, {"Edit", "title"}, {"Edit", "quadrant"},
		{"Edit", "body"}, {"Edit", "sectionTitle"}, {"Edit", "actor"}, {"Edit", "message"}, {"Edit", "createdAt"},
	}

	for _, test := range []struct {
		name    string
		columns [][2]string
		want    bool
	}{
		{name: "complete legacy schema", columns: columns, want: true},
		{name: "partial legacy schema", columns: columns[:len(columns)-1], want: false},
	} {
		t.Run(test.name, func(t *testing.T) {
			db := sql.OpenDB(schemaConnector{columns: test.columns})
			defer db.Close()
			if got := legacySchemaExists(context.Background(), db); got != test.want {
				t.Fatalf("legacySchemaExists() = %t, want %t", got, test.want)
			}
		})
	}
}
