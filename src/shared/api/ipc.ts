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

/** An error whose message is written for users and safe to show as-is. */
export class UserError extends Error {}

const GENERIC = "Something went wrong. Please try again.";

export async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (err) {
    if (err && typeof err === "object" && "message" in err && "kind" in err) {
      throw new AppError(err as AppErrorPayload);
    }
    // Errors from Tauri itself (permissions, bad arguments) are developer-facing.
    console.error(`[${command}]`, err);
    throw new AppError({ kind: "internal", message: GENERIC });
  }
}

/** A message that's always fine to show a user. Anything technical is logged instead. */
export function errorMessage(err: unknown): string {
  if (err instanceof AppError || err instanceof UserError) return err.message;
  console.error(err);
  return GENERIC;
}
