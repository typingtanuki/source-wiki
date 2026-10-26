import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function doltExecutable() {
  const arch = process.arch === "x64" ? "amd64" : process.arch;
  const platform = `${process.platform}-${arch}`;
  const moduleDirectory = dirname(fileURLToPath(import.meta.url));
  for (const root of [
    resolve(moduleDirectory, "../.."),
    resolve(moduleDirectory, ".."),
  ]) {
    const bundled = resolve(root, "vendor", "dolt", platform, "dolt");
    if (existsSync(bundled)) return bundled;
  }
  return "dolt";
}

export function runDolt(args: string[]) {
  const executable = doltExecutable();
  return new Promise<void>((resolvePromise, reject) => {
    const child = spawn(executable, args, { stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (signal) reject(new Error(`Dolt exited on signal ${signal}`));
      else if (code === 0) resolvePromise();
      else reject(new Error(`Dolt exited with status ${code}`));
    });
  });
}

export function setupLocalDolt(projectDirectory = process.cwd()) {
  const moduleDirectory = dirname(fileURLToPath(import.meta.url));
  const scripts = [
    resolve(moduleDirectory, "../../scripts/setup-local-dolt.sh"),
    resolve(moduleDirectory, "../scripts/setup-local-dolt.sh"),
  ];
  const script = scripts.find(existsSync);
  if (!script)
    throw new Error("Local Dolt setup script is missing from this build");
  return new Promise<void>((resolvePromise, reject) => {
    const child = spawn("bash", [script], {
      stdio: "inherit",
      cwd: projectDirectory,
    });
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (signal) reject(new Error(`Dolt setup exited on signal ${signal}`));
      else if (code === 0) resolvePromise();
      else reject(new Error(`Dolt setup exited with status ${code}`));
    });
  });
}

export function startDoltServer(projectDirectory = process.cwd()) {
  if (
    !existsSync(resolve(projectDirectory, ".dolt", "source_explainer", ".dolt"))
  ) {
    throw new Error(
      "Local Dolt database is not initialized; run pnpm dolt:setup first",
    );
  }
  return runDolt([
    "sql-server",
    `--data-dir=${resolve(projectDirectory, ".dolt")}`,
    "--host=127.0.0.1",
    "--port=3306",
  ]);
}
