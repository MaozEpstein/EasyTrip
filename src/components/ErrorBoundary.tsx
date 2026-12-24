import { Component, type ReactNode } from 'react';
import { clearSaved, repairSaved, savedText } from '../lib/recover';

interface State {
  error: Error | null;
  note: string | null;
  confirmClear: boolean;
}

/** When a screen breaks: a page with a way back, instead of a white one. The saved trip is never thrown away without a backup offered first. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null, note: null, confirmClear: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('screen error', error);
  }

  private backup = () => {
    const text = savedText();
    if (!text) return this.setState({ note: 'אין כאן נתונים שמורים לגבות.' });
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `easytrip-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    this.setState({ note: 'הגיבוי ירד למחשב.' });
  };

  private repair = () => {
    if (repairSaved()) window.location.reload();
    else this.setState({ note: 'לא נמצא טיול שמור לשחזר. אפשר לנסות שוב או לנקות.' });
  };

  render() {
    const { error, note, confirmClear } = this.state;
    if (!error) return this.props.children;
    const btn = 'h-11 rounded-full px-5 text-[14px] font-bold transition';
    return (
      <div dir="rtl" className="grid min-h-dvh place-items-center bg-sand-50 p-6 text-ink-900">
        <div role="alert" className="w-full max-w-md space-y-4 rounded-3xl bg-white p-6 shadow-card ring-1 ring-sand-200">
          <h1 className="text-[20px] font-extrabold">משהו השתבש במסך</h1>
          <p className="text-[14px] leading-relaxed text-ink-600">הטיול שלכם נשמר במכשיר ולא נמחק. אפשר לנסות לטעון את המסך שוב, או לשחזר את הטיול: האפליקציה מנקה ממנו נתונים שבורים ופותחת אותו מחדש.</p>
          <div className="flex flex-wrap gap-2">
            <button onClick={this.repair} className={`${btn} bg-brand-500 text-white shadow-card hover:bg-brand-600`}>שחזר את הטיול</button>
            <button onClick={() => window.location.reload()} className={`${btn} text-ink-700 ring-1 ring-sand-300 hover:bg-sand-50`}>נסו שוב</button>
          </div>
          <div className="space-y-2 border-t border-sand-200 pt-4">
            <p className="text-[13px] text-ink-500">אם זה חוזר, שמרו קודם גיבוי של הנתונים ורק אחר כך נקו.</p>
            <div className="flex flex-wrap gap-2">
              <button onClick={this.backup} className={`${btn} h-10 text-[13px] text-ink-700 ring-1 ring-sand-300 hover:bg-sand-50`}>הורדת גיבוי</button>
              {confirmClear ? (
                <button onClick={() => { clearSaved(); window.location.reload(); }} className={`${btn} h-10 bg-red-600 text-[13px] text-white`}>בטוחים? למחוק הכול</button>
              ) : (
                <button onClick={() => this.setState({ confirmClear: true })} className={`${btn} h-10 text-[13px] text-red-700 ring-1 ring-red-200 hover:bg-red-50`}>ניקוי הנתונים</button>
              )}
            </div>
          </div>
          {note && <p role="status" className="text-[13px] font-semibold text-brand-700">{note}</p>}
          <details className="text-[12px] text-ink-400">
            <summary className="cursor-pointer">פרטי השגיאה</summary>
            <pre dir="ltr" className="mt-2 overflow-auto whitespace-pre-wrap">{String(error.message).slice(0, 500)}</pre>
          </details>
        </div>
      </div>
    );
  }
}
