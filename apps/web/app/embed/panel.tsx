"use client";

import { APP_NAME, MAX_CHAT_MESSAGE_LENGTH, widgetConfigSchema, type WidgetConfig } from "@askwell/shared";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { getVisitorId, notifyParent } from "./protocol";
import styles from "./panel.module.css";

type Message = { role: "visitor" | "bot"; text: string };
type Props = { publicKey: string | null; parentOrigin: string | null };

const preferredHeight = 540;
const replyDelay = 900;

export function EmbedPanel(props: Props) {
  // A change of project starts a fresh chat and cancels any in-flight reply.
  return <ChatPanel key={props.publicKey} {...props} />;
}

function ChatPanel({ publicKey, parentOrigin }: Props) {
  const [config, setConfig] = useState<WidgetConfig>();
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [typing, setTyping] = useState(false);
  const visitorId = useRef<string | null>(null);
  const timer = useRef<number | null>(null);
  const unread = useRef(0);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    visitorId.current ??= getVisitorId();
    notifyParent(parentOrigin, { type: "askwell:resize", height: preferredHeight });

    function markRead() {
      if (!unread.current) return;
      unread.current = 0;
      notifyParent(parentOrigin, { type: "askwell:unread", count: 0 });
    }

    window.addEventListener("focus", markRead);
    return () => window.removeEventListener("focus", markRead);
  }, [parentOrigin]);

  useEffect(() => {
    if (!publicKey) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ key: publicKey });

    async function loadConfig() {
      try {
        const response = await fetch(`/api/widget/config?${query}`, {
          credentials: "omit",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Widget config unavailable");
        const effectiveConfig = widgetConfigSchema.parse(await response.json());
        if (!controller.signal.aborted) setConfig(effectiveConfig);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }

    void loadConfig();
    return () => controller.abort();
  }, [publicKey]);

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, typing]);

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!config || !visitorId.current || !text || text.length > MAX_CHAT_MESSAGE_LENGTH || timer.current !== null) return;

    setMessages((current) => [...current, { role: "visitor", text }]);
    setDraft("");
    setTyping(true);

    timer.current = window.setTimeout(() => {
      timer.current = null;
      setTyping(false);
      setMessages((current) => [
        ...current,
        { role: "bot", text: "Thanks for your message! This is a sample reply." },
      ]);
      if (!document.hasFocus()) {
        unread.current += 1;
        notifyParent(parentOrigin, { type: "askwell:unread", count: unread.current });
      }
    }, replyDelay);
  }

  function close() {
    notifyParent(parentOrigin, { type: "askwell:close" });
  }

  return (
    <main className={styles.panel} aria-labelledby="embed-heading" onKeyDown={(event) => {
      if (event.key === "Escape") close();
    }}>
      <header className={styles.header}>
        <h1 id="embed-heading">{config?.headerText ?? "Chat"}</h1>
        {parentOrigin && (
          <button className={styles.close} type="button" aria-label="Close chat" onClick={close}>
            <span aria-hidden="true">×</span>
          </button>
        )}
      </header>
      <div className={styles.log} role="log" aria-label="Chat messages" ref={log} tabIndex={0}>
        {!publicKey || failed ? (
          <p role="alert" className={styles.notice}>Chat is unavailable right now.</p>
        ) : !config ? (
          <p role="status" className={styles.notice}>Loading chat…</p>
        ) : messages.length === 0 ? (
          <p className={styles.notice}>How can we help?</p>
        ) : (
          messages.map(({ role, text }, index) => (
            <p key={index} className={role === "visitor" ? styles.visitor : styles.bot}>
              <span className={styles.srOnly}>{role === "visitor" ? "You: " : "Support: "}</span>{text}
            </p>
          ))
        )}
        {typing && <p role="status" className={styles.notice}>Typing…</p>}
      </div>
      {config && (
        <footer className={styles.footer}>
          <form className={styles.composer} onSubmit={sendMessage}>
            <label htmlFor="embed-message" className={styles.srOnly}>Message</label>
            <input
              id="embed-message"
              placeholder="Write a message…"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={MAX_CHAT_MESSAGE_LENGTH}
            />
            <button type="submit" disabled={typing || !draft.trim()}>Send</button>
          </form>
          {config.showBadge && <p className={styles.badge}>Powered by {APP_NAME}</p>}
        </footer>
      )}
    </main>
  );
}
