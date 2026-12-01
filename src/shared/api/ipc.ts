/**
 * Typed bridge to the Rust backend. Every backend call goes through `call` so
 * errors are normalized and there's one place to add logging or tracing.
 */
import { invoke } from "@tauri-apps/api/core";

export interface AppErrorPayload {
  kind: string;
  message: string;
}

export class AppError extends Error {
  kind: string;
  constructor(payload: AppErrorPayload) {
    super(payload.message);
    this.kind = payload.kind;
  }
}

export async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (err) {
    if (err && typeof err === "object" && "message" in err) {
      throw new AppError(err as AppErrorPayload);
    }
    throw new AppError({ kind: "unknown", message: String(err) });
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
