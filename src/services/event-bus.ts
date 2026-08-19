// In-process EventBus (08-EVENTS-WORKFLOWS.md). Zero dependencies.
import type { EventBus } from "../contracts/providers.contract.js";
import type { HealthOSEvent } from "../domain/events.js";
import { newId } from "../domain/ids.js";

export class InProcessEventBus implements EventBus {
  private readonly handlers = new Map<string, Array<(event: HealthOSEvent) => void | Promise<void>>>();
  private readonly published: HealthOSEvent[] = [];

  async publish(event: HealthOSEvent): Promise<void> {
    const full: HealthOSEvent = { ...event, eventId: event.eventId ?? newId("evt") };
    this.published.push(full);
    for (const h of this.handlers.get(full.eventType) ?? []) {
      await h(full);
    }
  }

  subscribe<T = unknown>(eventType: string, handler: (event: HealthOSEvent<T>) => void | Promise<void>): () => void {
    const list = this.handlers.get(eventType) ?? [];
    const wrapped = handler as (event: HealthOSEvent) => void | Promise<void>;
    list.push(wrapped);
    this.handlers.set(eventType, list);
    return () => {
      const idx = list.indexOf(wrapped);
      if (idx >= 0) list.splice(idx, 1);
    };
  }

  /** Audit: all events published so far. */
  history(): HealthOSEvent[] {
    return [...this.published];
  }
}
