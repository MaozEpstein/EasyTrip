import { lodgingSlots, openItems, type OpenItem } from '../../shared/plan';
import type { Trip } from '../../shared/types';

/** The chip that goes on to the next open thing. Answered here, without an assistant. */
export const NEXT_OPEN = 'לדבר הבא שפתוח';

/** What to do about one open thing, in a sentence, and the answers worth a tap. */
function howTo(item: OpenItem, trip: Trip): { text: string; chips: string[] } {
  switch (item.stage) {
    case 'flight':
      return { text: 'פתחתי את שלב הטיסה. אחרי שמזמינים, מסמנים שם "הוזמן", או כותבים לי כאן את הפרטים מהכרטיס.', chips: [] };
    case 'frame':
      return { text: 'פתחתי את שלב המסגרת. אפשר לסמן שם, או פשוט לכתוב לי כאן.', chips: [] };
    case 'skeleton':
      return { text: 'פתחתי את שלב השלד. אפשר לקבוע שם, או לבקש ממני הצעה.', chips: ['תציע לי איפה להיות בימים האלה'] };
    case 'lodging': {
      const slot = lodgingSlots(trip).find((s) => s.id === item.night);
      if (slot?.status === 'review') return { text: 'פתחתי את הלינה הזו. אם זה בכוונה, אפשר להשאיר; אם לא, כדאי לבחור מקום קרוב יותר או להזיז את הבסיס.', chips: [] };
      if (slot?.status === 'area') return { text: 'האזור כבר נבחר, ונשאר למצוא מקום. בכרטיס שפתחתי יש כפתורי חיפוש עם התאריכים שלכם. כשסגרתם, כתבו לי את שם המקום והמחיר ואני ארשום.', chips: ['המלץ על אזור אחר'] };
      return { text: 'פתחתי את הלינה הזו. אני יכול להמליץ על אזור, ואם כבר סגרתם מקום, כתבו לי את שמו ואת המחיר.', chips: ['המלץ לי על אזור'] };
    }
    case 'attractions':
      return /למלא/.test(item.text)
        ? { text: 'פתחתי את שלב האטרקציות. אני יכול למלא את הימים האלה, ואפשר גם להשאיר יום חופשי.', chips: ['מלא גם את הימים הריקים'] }
        : { text: 'פתחתי את שלב האטרקציות. אם הנסיעה הארוכה בכוונה, אפשר להשאיר כך.', chips: [] };
    default:
      return { text: '', chips: [] };
  }
}

/**
 * The answer to "help me close what is open": read off the board, so it is right every time and needs no assistant.
 * seen = what was already gone through in this round.
 */
export function closingStep(trip: Trip, seen: string[]): { text: string; chips: string[]; item: OpenItem | null } {
  const items = openItems(trip);
  if (!items.length) return { text: 'הכול סגור, לא נשאר שום דבר פתוח. אפשר לייצא את הטיול ל-PDF מהסיכום.', chips: [], item: null };
  const left = items.filter((i) => !seen.includes(i.text));
  const item = left[0];
  if (!item) {
    return { text: `עברנו על הכול. עדיין פתוח:\n${items.map((i) => `- ${i.text}`).join('\n')}\n\nאפשר לחזור לזה מתי שנוח, הרשימה נשארת בסיכום.`, chips: [], item: null };
  }
  const { text, chips } = howTo(item, trip);
  const head = seen.length
    ? `הבא: **${item.text}**.`
    : items.length === 1
      ? `נשאר דבר אחד פתוח: **${item.text}**.`
      : `נשארו ${items.length} דברים פתוחים:\n${items.map((i, n) => `${n + 1}. ${i.text}`).join('\n')}\n\nמתחילים מהראשון.`;
  return { text: `${head}\n\n${text}`, chips: [...chips, ...(left.length > 1 ? [NEXT_OPEN] : [])], item };
}
