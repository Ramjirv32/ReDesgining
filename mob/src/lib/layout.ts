import { asArray, asNumber, asOptionalString, asRecord, type TicketCategory } from './api/models';

/**
 * Layout-based events keep their inventory in `event.layout_json` as
 * `elements[]` of `{ type: "section", sectionType: "class", name, price,
 * capacity, available }`. The backend derives ticket categories from the same
 * structure (see `services/pricing/event_pricing.go`), so the app can offer
 * those sections as purchasable categories.
 */
export function layoutSections(layoutJson?: string): TicketCategory[] {
  if (!layoutJson) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(layoutJson);
  } catch {
    return [];
  }

  const sections: TicketCategory[] = [];
  for (const element of asArray(asRecord(parsed).elements)) {
    const record = asRecord(element);
    if (asOptionalString(record.type) !== 'section') continue;
    if (asOptionalString(record.sectionType) !== 'class') continue;

    const name = asOptionalString(record.name) ?? 'Unnamed Section';
    sections.push({
      name,
      price: asNumber(record.price),
      capacity: asNumber(record.capacity),
      available: record.available === undefined || record.available === null
        ? undefined
        : asNumber(record.available),
    });
  }
  return sections;
}

/** True when the event publishes no ticket categories but does publish a seat map. */
export function isSeatMapEvent(event: {
  ticket_categories: TicketCategory[];
  layout_json?: string;
  is_layout_based: boolean;
}): boolean {
  return event.ticket_categories.length === 0 && event.is_layout_based;
}
