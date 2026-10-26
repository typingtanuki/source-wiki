import { spawn } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { access, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function embeddedDoltExecutable() {
  const arch = process.arch === "x64" ? "amd64" : process.arch;
  const platform = `${process.platform}-${arch}`;
  const moduleDirectory = dirname(fileURLToPath(import.meta.url));
  for (const root of [
    resolve(moduleDirectory, "../.."),
    resolve(moduleDirectory, ".."),
  ]) {
    const bundled = resolve(
      root,
      "vendor",
      "embedded-dolt",
      platform,
      "source-explainer-dolt",
    );
    try {
      accessSync(bundled, constants.X_OK);
      return bundled;
    } catch {}
  }
  throw new Error(
    `Embedded Dolt helper is missing for ${platform}; build the package on this host with Go and ICU installed`,
  );
}

function runHelper(args: string[], cwd: string) {
  return new Promise<void>((resolvePromise, reject) => {
    const child = spawn(embeddedDoltExecutable(), args, {
      stdio: "inherit",
      cwd,
      env: { ...process.env, DOLT_METRICS_DISABLED: "1" },
    });
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (signal) reject(new Error(`Embedded Dolt exited on signal ${signal}`));
      else if (code === 0) resolvePromise();
      else reject(new Error(`Embedded Dolt exited with status ${code}`));
    });
  });
}

export async function setupLocalDolt(projectDirectory = process.cwd()) {
  const dataDir = resolve(
    projectDirectory,
    process.env.DOLT_DATA_DIR ?? ".dolt",
  );
  const moduleDirectory = dirname(fileURLToPath(import.meta.url));
  const migrationDirs = [
    resolve(moduleDirectory, "../../prisma/migrations"),
    resolve(moduleDirectory, "../prisma/migrations"),
    resolve(projectDirectory, "prisma/migrations"),
  ];
  const migrationDir = await firstExistingDirectory(migrationDirs);
  await mkdir(dataDir, { recursive: true });
  await runHelper(["init", "--data-dir", dataDir], projectDirectory);
  await runHelper(
    ["migrate", "--data-dir", dataDir, "--migration-dir", migrationDir],
    projectDirectory,
  );
}

async function firstExistingDirectory(paths: string[]) {
  for (const path of paths) {
    try {
      await access(path);
      return path;
    } catch {}
  }
  throw new Error("Prisma migration files are missing from this package");
}
