// Append-only event log. Every mutation in the store calls appendEvent().
// Used for: auditing, future ML, debugging, eventual sync.
//
// Reads do NOT replay events — materialized tables (meals/sessions/etc.) are
// the source of truth for the UI. Events are an immutable audit trail next
// to them.

import { db, SCHEMA_VERSION, type EventType, type PhysioEvent } from "./db";

export function appendEvent(type: EventType, payload: unknown): void {
  // Fire-and-forget; failures shouldn't block UI updates.
  db.events
    .add({
      timestamp: Date.now(),
      type,
      payload,
      schemaVersion: SCHEMA_VERSION,
    })
    .catch((err) => console.warn("[events] append failed", type, err));
}

export async function getRecentEvents(limit = 100): Promise<PhysioEvent[]> {
  const all = await db.events.orderBy("timestamp").reverse().limit(limit).toArray();
  return all;
}

export async function getEventsByType(type: EventType, limit = 100): Promise<PhysioEvent[]> {
  return db.events.where("type").equals(type).reverse().limit(limit).toArray();
}
