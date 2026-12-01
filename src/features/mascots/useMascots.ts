import { useEffect, useState } from "react";
import { mascotsApi } from "./api";
import { decodeMascot, type Mascot } from "./engine/model";
import { useDataChanged } from "@/shared/api/events";

const cache = new Map<string, { updatedAt: string | undefined; mascot: Mascot }>();

/** Loads and decodes a mascot project, caching decoded results by id + updatedAt. */
export async function loadMascot(id: string, updatedAt?: string): Promise<Mascot> {
  const hit = cache.get(id);
  if (hit && updatedAt && hit.updatedAt === updatedAt) return hit.mascot;
  const mascot = decodeMascot(await mascotsApi.get(id));
  cache.set(id, { updatedAt: mascot.updatedAt, mascot });
  return mascot;
}

export function useMascot(id: string | null | undefined, updatedAt?: string) {
  const [mascot, setMascot] = useState<Mascot | null>(null);
  const [version, setVersion] = useState(0);
  useDataChanged(["mascots"], () => setVersion((v) => v + 1));
  useEffect(() => {
    if (!id) return setMascot(null);
    let alive = true;
    loadMascot(id, updatedAt)
      .then((m) => alive && setMascot(m))
      .catch(() => alive && setMascot(null));
    return () => {
      alive = false;
    };
  }, [id, updatedAt, version]);
  return mascot;
}
