"use client";

import { useState, type FormEvent } from "react";
import { characterCount, MAX_MESSAGE_LENGTH } from "@/lib/demo-validation";

export function ChatComposer({ onSend, onTyping }: { onSend: (body: string) => Promise<void>; onTyping?: (typing: boolean) => void }) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const body = draft.trim();
    if (!body) return;
    if (characterCount(body) > MAX_MESSAGE_LENGTH) {
      setError("Messages can be up to 1,000 characters.");
      return;
    }
    setSending(true); setError("");
    try {
      await onSend(body);
      onTyping?.(false); setDraft("");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Message not confirmed. Try sending again."); }
    finally { setSending(false); }
  }

  return (
    <div className="chat-footer">
      {error && <p className="form-message form-error">{error}</p>}
      <form className="chat-composer" onSubmit={submit}>
        <input
          aria-label="Message"
          disabled={sending}
          onChange={(event) => {
            setDraft(event.target.value);
            onTyping?.(Boolean(event.target.value.trim()));
            setError("");
          }}
          placeholder="Message..."
          value={draft}
        />
        {draft.trim() && (
          <button className="chat-send" disabled={sending} type="submit">
            {sending ? "Sending…" : "Send"}
          </button>
        )}
      </form>
    </div>
  );
}
