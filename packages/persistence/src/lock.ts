import { mkdirSync, rmSync, statSync } from "node:fs";

export async function withFileLock<T>(file: string, action: () => Promise<T> | T): Promise<T> {
  const lock = `${file}.lock`;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    clearStale(lock);
    try {
      mkdirSync(lock);
      try {
        return await action();
      } finally {
        rmSync(lock, { recursive: true, force: true });
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }
  throw new Error(`timed out locking ${file}`);
}

function clearStale(lock: string) {
  try {
    if (Date.now() - statSync(lock).mtimeMs > 30_000) rmSync(lock, { recursive: true, force: true });
  } catch {
    return;
  }
}
