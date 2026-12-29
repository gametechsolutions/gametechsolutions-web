/* GTS — Clave de intento persistente. No confundir con el folio público. */
import { createHash } from "node:crypto";

export function normalizeWebRequestKey(value) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !/^20\d{2}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw Object.assign(new Error("Clave de registro inválida."), { status: 400 });
  }
  return value.toLowerCase();
}

export function stableSelectionID(consoleCode, hasGames, key) {
  if (typeof consoleCode !== "string" || !/^[A-Za-z0-9_-]{1,32}$/.test(consoleCode)) {
    throw Object.assign(new Error("Código de consola inválido."), { status: 400 });
  }
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = createHash("sha256").update(key).digest();
  const suffix = Array.from(bytes.subarray(0, 6), b => alphabet[b % alphabet.length]).join("");
  return `${consoleCode}-${hasGames ? "GAMES" : "SVC"}-${key.slice(0, 4)}-${suffix}`;
}

async function airtableJSON(url, token, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  const data = await response.json();
  if (!response.ok) {
    console.error("Airtable request failed", response.status, data?.error?.type);
    throw Object.assign(new Error("Airtable no confirmó el registro."), { status: 502 });
  }
  return data;
}

async function findOne(url, token, field, value, idField) {
  // Los valores de búsqueda provienen de formatos restringidos; escapar también por seguridad.
  const literal = String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const params = new URLSearchParams({ filterByFormula: `{${field}}='${literal}'`, maxRecords: "2" });
  for (const name of new Set([idField, "webRequestKey"])) params.append("fields[]", name);
  const data = await airtableJSON(`${url}?${params}`, token);
  if (!Array.isArray(data.records)) throw new Error("Respuesta de consulta inválida.");
  if (data.records.length > 1) throw Object.assign(new Error("Hay referencias duplicadas; requiere revisión manual."), { status: 409 });
  return data.records[0] || null;
}

export async function registerOnce({ url, token, key, fields, idField }) {
  if (!token) throw new Error("Falta configuración de Airtable.");
  // Un reintento confirmado no actualiza el registro ni sus estados administrativos.
  const existing = await findOne(url, token, "webRequestKey", key, idField);
  if (existing) {
    const id = existing.fields?.[idField];
    if (typeof id !== "string" || !id) throw new Error("Folio existente no disponible.");
    return { id, reused: true };
  }
  // Mantener folios públicos antiguos sin sobreescribirlos ante una colisión.
  const collision = await findOne(url, token, idField, fields[idField], idField);
  if (collision) {
    if (collision.fields?.webRequestKey === key) return { id: collision.fields[idField], reused: true };
    throw Object.assign(new Error("El folio coincide con otro registro; requiere revisión manual."), { status: 409 });
  }
  const data = await airtableJSON(url, token, {
    method: "PATCH",
    body: JSON.stringify({ performUpsert: { fieldsToMergeOn: ["webRequestKey"] }, records: [{ fields: { ...fields, webRequestKey: key } }] }),
  });
  const id = data.records?.[0]?.fields?.[idField];
  if (typeof id !== "string" || !id) throw new Error("Airtable no devolvió el folio.");
  return { id, reused: Array.isArray(data.updatedRecords) && data.updatedRecords.length > 0 };
}
