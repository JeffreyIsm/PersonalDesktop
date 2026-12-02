import { UserError } from "@/shared/api/ipc";
/**
 * Reads what the user dropped or picked (a .zip, a folder, or loose PNGs and a
 * tickbit.json) into a flat list of files with their relative paths.
 */
import { filesFromZip, type PackFile } from "./importPack";

const MAX_TOTAL_BYTES = 64 * 1024 * 1024;

async function fromFile(file: File, path: string): Promise<PackFile[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (file.name.toLowerCase().endsWith(".zip")) return filesFromZip(bytes);
  return [{ path, bytes }];
}

function readEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve, reject) => reader.readEntries(resolve, reject));
}

async function fromEntry(entry: FileSystemEntry, prefix = ""): Promise<PackFile[]> {
  const path = prefix ? `${prefix}/${entry.name}` : entry.name;
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
    return fromFile(file, path);
  }
  if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    const out: PackFile[] = [];
    // readEntries returns results in batches; keep reading until empty.
    for (let batch = await readEntries(reader); batch.length; batch = await readEntries(reader)) {
      for (const child of batch) out.push(...(await fromEntry(child, path)));
    }
    return out;
  }
  return [];
}

function checkTotal(files: PackFile[]): PackFile[] {
  const total = files.reduce((n, f) => n + f.bytes.length, 0);
  if (total > MAX_TOTAL_BYTES) throw new UserError("That's too large to be a mascot pack (over 64 MB).");
  return files;
}

export async function filesFromDataTransfer(dt: DataTransfer): Promise<PackFile[]> {
  const entries = Array.from(dt.items)
    .map((item) => item.webkitGetAsEntry?.())
    .filter((e): e is FileSystemEntry => !!e);
  if (entries.length) {
    const out: PackFile[] = [];
    for (const e of entries) out.push(...(await fromEntry(e)));
    return checkTotal(out);
  }
  const out: PackFile[] = [];
  for (const f of Array.from(dt.files)) out.push(...(await fromFile(f, f.name)));
  return checkTotal(out);
}

export async function filesFromInput(list: FileList): Promise<PackFile[]> {
  const out: PackFile[] = [];
  for (const f of Array.from(list)) out.push(...(await fromFile(f, f.webkitRelativePath || f.name)));
  return checkTotal(out);
}
