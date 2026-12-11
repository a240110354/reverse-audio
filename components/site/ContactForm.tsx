"use client";

// The contact form: the page's one working channel. Posts to the site's own
// Worker (/api/_site/contact), which stores the message in its D1 table and
// answers; the status line reports whether the message was stored.
// Every word comes from lib/ui-strings.ts via the `strings` prop.

import { useState, type FormEvent } from "react";
import type { UiStrings } from "@/lib/ui-strings";

type SendState = "idle" | "sending" | "ok" | "error" | "invalid";

export function ContactForm({ strings: t }: { strings: UiStrings }) {
  const [sendState, setSendState] = useState<SendState>("idle");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "").trim();
    const message = String(data.get("message") ?? "").trim();
    if (!email || !message) {
      setSendState("invalid");
      return;
    }
    setSendState("sending");
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          message,
          name: String(data.get("name") ?? "").trim(),
          page: "contact",
        }),
      });
      setSendState(response.ok ? "ok" : "error");
      if (response.ok) form.reset();
    } catch {
      setSendState("error");
    }
  }

  const statusText =
    sendState === "ok"
      ? t.contactStatusOk
      : sendState === "error"
        ? t.contactStatusError
        : sendState === "invalid"
          ? t.contactStatusInvalid
          : sendState === "sending"
            ? t.contactSending
            : "";

  return (
    <form className="contact-form" data-shipsite-contact onSubmit={onSubmit}>
      <h2 className="contact-form-title">{t.contactFormTitle}</h2>
      <label className="field">
        <span>{t.contactName}</span>
        <input type="text" name="name" autoComplete="name" />
      </label>
      <label className="field">
        <span>{t.contactEmail}</span>
        <input type="email" name="email" autoComplete="email" required />
      </label>
      <label className="field">
        <span>{t.contactMessage}</span>
        <textarea name="message" rows={7} required placeholder={t.contactMessagePlaceholder} />
      </label>
      <button
        type="submit"
        className="ss-primary contact-send"
        aria-busy={sendState === "sending"}
        disabled={sendState === "sending"}
      >
        {sendState === "sending" ? t.contactSending : t.contactSend}
      </button>
      <p className="contact-status" data-shipsite-status role="status" aria-live="polite">
        {statusText}
      </p>
    </form>
  );
}
