import { newId } from "../domain/ids.js";
export class InProcessEventBus {
    handlers = new Map();
    published = [];
    async publish(event) {
        const full = { ...event, eventId: event.eventId ?? newId("evt") };
        this.published.push(full);
        for (const h of this.handlers.get(full.eventType) ?? []) {
            await h(full);
        }
    }
    subscribe(eventType, handler) {
        const list = this.handlers.get(eventType) ?? [];
        const wrapped = handler;
        list.push(wrapped);
        this.handlers.set(eventType, list);
        return () => {
            const idx = list.indexOf(wrapped);
            if (idx >= 0)
                list.splice(idx, 1);
        };
    }
    /** Audit: all events published so far. */
    history() {
        return [...this.published];
    }
}
//# sourceMappingURL=event-bus.js.map