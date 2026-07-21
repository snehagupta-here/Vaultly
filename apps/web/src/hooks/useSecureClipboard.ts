import { useCallback, useEffect, useRef, useState } from 'react';

const DEFAULT_CLEAR_DELAY_MS = 30_000;

export function useSecureClipboard(clearDelayMs = DEFAULT_CLEAR_DELAY_MS) {
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);
  const notificationTimer = useRef<number | null>(null);
  const clearTimers = useRef<number[]>([]);

  const copy = useCallback(async (value: string, label: string) => {
    if (!value) return;

    await navigator.clipboard.writeText(value);
    setCopiedLabel(label);

    if (notificationTimer.current !== null) {
      window.clearTimeout(notificationTimer.current);
    }
    notificationTimer.current = window.setTimeout(() => setCopiedLabel(null), 2_000);

    const timer = window.setTimeout(async () => {
      try {
        const currentClipboardValue = await navigator.clipboard.readText();
        if (currentClipboardValue === value) {
          await navigator.clipboard.writeText('');
        }
      } catch {
        // Clipboard reads can be blocked. Avoid clearing newer clipboard data.
      }
    }, clearDelayMs);

    clearTimers.current.push(timer);
  }, [clearDelayMs]);

  useEffect(() => () => {
    if (notificationTimer.current !== null) {
      window.clearTimeout(notificationTimer.current);
    }
    clearTimers.current.forEach((timer) => window.clearTimeout(timer));
  }, []);

  return { copy, copiedLabel };
}
