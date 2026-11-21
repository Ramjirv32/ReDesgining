import { isSeatMapEvent, layoutSections } from '../src/lib/layout';

const layout = JSON.stringify({
  elements: [
    { type: 'section', sectionType: 'class', name: 'Gold', price: 2500, capacity: 100, available: 80 },
    { type: 'section', sectionType: 'class', name: 'Silver', price: 1500, capacity: 200 },
    { type: 'section', sectionType: 'stage', name: 'Stage' },
    { type: 'text', content: 'All sales final' },
    { type: 'section', sectionType: 'class', capacity: 10 },
  ],
});

describe('layoutSections', () => {
  it('returns only class sections with their price and capacity', () => {
    const sections = layoutSections(layout);
    expect(sections).toHaveLength(3);
    expect(sections[0]).toEqual({
      name: 'Gold',
      price: 2500,
      capacity: 100,
      available: 80,
    });
    expect(sections[1]).toEqual({
      name: 'Silver',
      price: 1500,
      capacity: 200,
      available: undefined,
    });
  });

  it('names an unnamed section instead of dropping it', () => {
    const sections = layoutSections(layout);
    expect(sections[2].name).toBe('Unnamed Section');
  });

  it('tolerates missing or malformed layout json', () => {
    expect(layoutSections(undefined)).toEqual([]);
    expect(layoutSections('')).toEqual([]);
    expect(layoutSections('not json')).toEqual([]);
    expect(layoutSections('{"elements":null}')).toEqual([]);
  });
});

describe('isSeatMapEvent', () => {
  it('is true only when the event has no categories but a layout', () => {
    expect(isSeatMapEvent({ ticket_categories: [], is_layout_based: true })).toBe(true);
    expect(
      isSeatMapEvent({
        ticket_categories: [{ name: 'GA', price: 500, capacity: 10 }],
        is_layout_based: true,
      }),
    ).toBe(false);
    expect(isSeatMapEvent({ ticket_categories: [], is_layout_based: false })).toBe(false);
  });
});
