/**
 * The labels examples are filtered by. An example file lists the ones that fit it in `styles`, and the
 * countries it visits in `countries` (in Hebrew, as shown). Add a label here before using it in a file.
 */
export const EXAMPLE_STYLES: { id: string; label: string }[] = [
  { id: 'family', label: 'משפחה' },
  { id: 'couple', label: 'זוג' },
  { id: 'friends', label: 'חברים' },
  { id: 'solo', label: 'לבד' },
  { id: 'nature', label: 'טבע' },
  { id: 'city', label: 'עיר' },
  { id: 'culture', label: 'תרבות והיסטוריה' },
  { id: 'food', label: 'אוכל' },
  { id: 'adventure', label: 'אקסטרים ופעילויות' },
  { id: 'relaxed', label: 'רגוע' },
  { id: 'packed', label: 'עמוס' },
  { id: 'car', label: 'ברכב' },
  { id: 'transit', label: 'תחבורה ציבורית' },
  { id: 'shabbat', label: 'שומרי שבת' },
];

export const styleLabel = (id: string) => EXAMPLE_STYLES.find((s) => s.id === id)?.label ?? id;
