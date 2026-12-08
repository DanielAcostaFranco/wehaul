import { useEffect, useMemo, useRef, useState } from 'react';
import { FAQ_SECTIONS, QUICK_REPLIES, supportReply } from '../services/support.js';
import Sheet from './Sheet.jsx';
import Icon from './Icon.jsx';

// Support tab: searchable FAQ and a demo chat that answers automatically.
export default function SupportPage({ user }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState('');
  const [chatOpen, setChatOpen] = useState(false);
  const role = user.role === 'driver' ? 'driver' : 'customer';
  const sections = useMemo(() => {
    const words = query.trim().toLowerCase();
    return FAQ_SECTIONS.filter((section) => section.roles.includes(role))
      .map((section) => ({ ...section, items: section.items.filter(([question, answer]) => !words || `${question} ${answer}`.toLowerCase().includes(words)) }))
      .filter((section) => section.items.length);
  }, [query, role]);

  return <div className="support-page">
    <section className="support-hero">
      <div><h2>How can we help?</h2><p>Search the answers below or chat with us.</p></div>
      <label className="support-search"><Icon name="search" size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search help (cancel, payment, stairs…)" aria-label="Search help" /></label>
    </section>
    <button type="button" className="support-chat-card" onClick={() => setChatOpen(true)}>
      <span className="support-chat-icon"><Icon name="chat" size={22} /></span>
      <span><strong>Chat with WeHaul Support</strong><small>Usually replies right away · demo chat</small></span>
      <Icon name="chevron" size={18} />
    </button>
    {sections.length === 0 && <p className="support-empty">No answers match “{query}”. <button type="button" className="link-button" onClick={() => setChatOpen(true)}>Ask us in the chat</button></p>}
    {sections.map((section) => <section key={section.id} className="support-section">
      <h3>{section.title}</h3>
      <div className="faq-accordion">{section.items.map(([question, answer]) => {
        const id = `${section.id}-${question}`;
        const expanded = open === id || Boolean(query.trim());
        return <div key={id} className={`faq-item ${expanded ? 'is-open' : ''}`}>
          <button type="button" aria-expanded={expanded} onClick={() => setOpen(open === id ? '' : id)}><span>{question}</span><Icon name="chevron" size={16} /></button>
          {expanded && <p>{answer}</p>}
        </div>;
      })}</div>
    </section>)}
    <SupportChat user={user} open={chatOpen} onClose={() => setChatOpen(false)} />
  </div>;
}

function greeting(user) {
  return { from: 'agent', text: `Hi ${user.full_name?.split(' ')[0] || 'there'}! I’m the WeHaul support assistant. How can I help?`, at: Date.now() };
}

function SupportChat({ user, open, onClose }) {
  const storageKey = `wehaul_support_chat_${user.id}`;
  const [messages, setMessages] = useState(() => {
    try { return JSON.parse(localStorage.getItem(storageKey)) || [greeting(user)]; } catch { return [greeting(user)]; }
  });
  const [draft, setDraft] = useState('');
  const [typing, setTyping] = useState(false);
  const list = useRef(null);
  const timer = useRef(null);

  useEffect(() => { localStorage.setItem(storageKey, JSON.stringify(messages.slice(-50))); }, [messages, storageKey]);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' }); }, [messages, typing, open]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function send(text) {
    const clean = text.trim().slice(0, 500);
    if (!clean || typing) return;
    setMessages((current) => [...current, { from: 'me', text: clean, at: Date.now() }]);
    setDraft('');
    setTyping(true);
    timer.current = window.setTimeout(() => {
      setMessages((current) => [...current, { from: 'agent', text: supportReply(clean), at: Date.now() }]);
      setTyping(false);
    }, 900 + Math.min(clean.length * 15, 900));
  }

  return <Sheet open={open} onClose={onClose} labelledBy="support-chat-title" className="support-chat-sheet" historyKey="support-chat">
    <div className="support-chat">
      <header><span className="support-agent-avatar">W</span><div><h2 id="support-chat-title">WeHaul Support</h2><small><i className="online-dot" /> Demo chat · automatic replies</small></div><button type="button" className="link-button" onClick={() => setMessages([greeting(user)])}>Clear</button></header>
      <div className="chat-messages" ref={list} aria-live="polite">
        {messages.map((message, index) => <div key={`${message.at}-${index}`} className={`chat-bubble from-${message.from}`}><p>{message.text}</p><time>{new Date(message.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time></div>)}
        {typing && <div className="chat-bubble from-agent is-typing" aria-label="Support is typing"><span /><span /><span /></div>}
      </div>
      <div className="chat-quick">{QUICK_REPLIES.map((reply) => <button type="button" key={reply} onClick={() => send(reply)} disabled={typing}>{reply}</button>)}</div>
      <form className="chat-composer" onSubmit={(event) => { event.preventDefault(); send(draft); }}>
        <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Type a message…" aria-label="Message" maxLength={500} />
        <button className="primary-button" disabled={!draft.trim() || typing} aria-label="Send">Send</button>
      </form>
    </div>
  </Sheet>;
}
