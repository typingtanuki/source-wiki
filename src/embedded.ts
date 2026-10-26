import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import {
  type ArgType,
  ColumnTypeEnum,
  type ConnectionInfo,
  type IsolationLevel,
  type SqlDriverAdapter,
  type SqlDriverAdapterFactory,
  type SqlQuery,
  type SqlResultSet,
  type Transaction,
} from "@prisma/driver-adapter-utils";
import { embeddedDoltExecutable } from "./dolt.js";

interface Response<T = unknown> {
  id: string;
  ok: boolean;
  result?: T;
  error?: string;
}

interface RawResultSet {
  columnNames: string[];
  columnTypes: string[];
  rows: unknown[][];
}

class EmbeddedDoltProcess {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<
    string,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >();
  private nextId = 0;
  private ended = false;
  private readonly exit: Promise<void>;

  constructor(dataDir: string) {
    this.child = spawn(
      embeddedDoltExecutable(),
      ["serve", "--data-dir", dataDir, "--database", "source_explainer"],
      {
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, DOLT_METRICS_DISABLED: "1" },
      },
    );
    this.child.stderr.pipe(process.stderr);
    createInterface({ input: this.child.stdout }).on("line", (line) => {
      let response: Response;
      try {
        response = JSON.parse(line) as Response;
      } catch {
        this.fail(new Error(`Invalid embedded Dolt response: ${line}`));
        return;
      }
      const pending = this.pending.get(response.id);
      if (!pending) return;
      this.pending.delete(response.id);
      if (response.ok) pending.resolve(response.result);
      else
        pending.reject(
          new Error(response.error ?? "Embedded Dolt query failed"),
        );
    });
    this.child.stdin.on("error", (error) => this.fail(error));
    this.child.once("error", (error) => this.fail(error));
    this.exit = new Promise((resolve) => {
      this.child.once("error", (error) => {
        this.ended = true;
        this.fail(error);
        resolve();
      });
      this.child.once("exit", (code, signal) => {
        this.ended = true;
        const reason = new Error(
          signal
            ? `Embedded Dolt exited on signal ${signal}`
            : `Embedded Dolt exited with status ${code}`,
        );
        this.fail(reason);
        resolve();
      });
    });
  }

  request<T>(op: string, fields: Record<string, unknown> = {}): Promise<T> {
    if (this.ended) return Promise.reject(new Error("Embedded Dolt is closed"));
    const id = String(++this.nextId);
    const line = `${JSON.stringify({ id, op, ...fields })}\n`;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      this.child.stdin.write(line, (error) => {
        if (error) {
          this.pending.delete(id);
          reject(error);
        }
      });
    });
  }

  async close() {
    if (!this.ended) {
      try {
        await this.request("close");
      } finally {
        this.child.stdin.end();
      }
    }
    await this.exit;
  }

  private fail(error: Error) {
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
  }
}

function encodeValue(
  value: unknown,
  scalarType?: ArgType["scalarType"],
): unknown {
  if (typeof value === "bigint")
    return { $type: "bigint", value: value.toString() };
  if (typeof value === "string" && scalarType === "bigint")
    return { $type: "bigint", value };
  if (typeof value === "string" && scalarType === "datetime")
    return { $type: "datetime", value };
  if (typeof value === "string" && scalarType === "bytes")
    return { $type: "bytes", value };
  if (typeof value === "string" && scalarType === "decimal")
    return { $type: "decimal", value };
  if (value instanceof Date)
    return { $type: "datetime", value: value.toISOString() };
  if (value instanceof Uint8Array)
    return { $type: "bytes", value: Buffer.from(value).toString("base64") };
  if (
    value !== null &&
    typeof value === "object" &&
    "toFixed" in value &&
    typeof value.toFixed === "function"
  )
    return { $type: "decimal", value: String(value) };
  return value;
}

function decodeValue(value: unknown): unknown {
  if (value === null || typeof value !== "object" || !("$type" in value))
    return value;
  const typed = value as { $type: string; value: string };
  switch (typed.$type) {
    case "bytes":
      return new Uint8Array(Buffer.from(typed.value, "base64"));
    case "datetime":
      return typed.value;
    case "bigint":
    case "decimal":
      return typed.value;
    default:
      return value;
  }
}

function columnType(type: string) {
  const value = type.toUpperCase();
  if (value.includes("BIGINT")) return ColumnTypeEnum.Int64;
  if (/^(TINYINT|SMALLINT|MEDIUMINT|INT|INTEGER|YEAR)([ (]|$)/.test(value))
    return ColumnTypeEnum.Int32;
  if (value.includes("DOUBLE")) return ColumnTypeEnum.Double;
  if (value.includes("FLOAT") || value === "REAL") return ColumnTypeEnum.Float;
  if (value.includes("DECIMAL") || value.includes("NUMERIC"))
    return ColumnTypeEnum.Numeric;
  if (value.includes("BOOL")) return ColumnTypeEnum.Boolean;
  if (value.includes("DATETIME") || value.includes("TIMESTAMP"))
    return ColumnTypeEnum.DateTime;
  if (value.includes("DATE")) return ColumnTypeEnum.Date;
  if (value.includes("TIME")) return ColumnTypeEnum.Time;
  if (value.includes("JSON")) return ColumnTypeEnum.Json;
  if (value.includes("ENUM")) return ColumnTypeEnum.Enum;
  if (value.includes("BLOB") || value.includes("BINARY"))
    return ColumnTypeEnum.Bytes;
  if (value.startsWith("CHAR(")) return ColumnTypeEnum.Character;
  if (
    value.includes("TEXT") ||
    value.includes("STRING") ||
    value.includes("VARCHAR")
  )
    return ColumnTypeEnum.Text;
  return ColumnTypeEnum.UnknownNumber;
}

class EmbeddedAdapter implements SqlDriverAdapter {
  readonly provider = "mysql" as const;
  readonly adapterName = "@source-explainer/adapter-dolt-embedded";
  private readonly process: EmbeddedDoltProcess;

  constructor(dataDir: string) {
    this.process = new EmbeddedDoltProcess(dataDir);
  }

  async connect() {
    await this.process.request("ping");
  }

  async queryRaw(query: SqlQuery, tx = ""): Promise<SqlResultSet> {
    const raw = await this.process.request<RawResultSet>("query", {
      sql: query.sql,
      args: query.args.map((value, index) =>
        encodeValue(value, query.argTypes[index]?.scalarType),
      ),
      tx,
    });
    return {
      columnNames: raw.columnNames,
      columnTypes: raw.columnTypes.map(columnType),
      rows: raw.rows.map((row) => row.map(decodeValue)),
    };
  }

  async executeRaw(query: SqlQuery, tx = ""): Promise<number> {
    return this.process.request("execute", {
      sql: query.sql,
      args: query.args.map((value, index) =>
        encodeValue(value, query.argTypes[index]?.scalarType),
      ),
      tx,
    });
  }

  executeScript(script: string) {
    return this.process.request<void>("script", { sql: script });
  }

  getConnectionInfo(): ConnectionInfo {
    return {
      schemaName: "source_explainer",
      maxBindValues: 65_535,
      supportsRelationJoins: false,
    };
  }

  async startTransaction(
    isolationLevel?: IsolationLevel,
  ): Promise<Transaction> {
    const id = randomUUID();
    await this.process.request("begin", { tx: id, isolation: isolationLevel });
    const queryRaw = (query: SqlQuery) => this.queryRaw(query, id);
    const executeRaw = (query: SqlQuery) => this.executeRaw(query, id);
    return {
      provider: this.provider,
      adapterName: this.adapterName,
      options: { usePhantomQuery: true },
      queryRaw,
      executeRaw,
      commit: async () => {
        await this.process.request("commit", { tx: id });
      },
      rollback: async () => {
        await this.process.request("rollback", { tx: id });
      },
    };
  }

  dispose() {
    return this.process.close();
  }
}

class EmbeddedAdapterFactory implements SqlDriverAdapterFactory {
  readonly provider = "mysql" as const;
  readonly adapterName = "@source-explainer/adapter-dolt-embedded";

  constructor(private readonly dataDir: string) {}

  async connect() {
    const adapter = new EmbeddedAdapter(this.dataDir);
    try {
      await adapter.connect();
      return adapter;
    } catch (error) {
      await adapter.dispose();
      throw error;
    }
  }
}

export function embeddedAdapter(dataDir: string) {
  return new EmbeddedAdapterFactory(dataDir);
}
