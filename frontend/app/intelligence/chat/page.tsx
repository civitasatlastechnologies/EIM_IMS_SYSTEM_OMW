"use client";
export const dynamic = "force-dynamic";
// Civi AI Chat Assistant — full-page layout
// Built by Civitas Atlas Technologies Pvt. Ltd., Pune
import { useState, useRef, useEffect } from "react";
import AppShell from "@/components/AppShell";
import { Send, Loader2, ArrowLeft, User, Sparkles, AlertCircle } from "lucide-react";
import CiviAIIcon from "@/components/CiviAIIcon";
import { useRouter } from "next/navigation";

interface Message {
  role:      "user" | "assistant";
  content:   string;
  timestamp: Date;
}

const STARTERS = [
  "What EV components are critically low in stock?",
  "Can we assemble a Li-ion battery pack right now?",
  "Which electric vehicle products are ready to manufacture?",
  "Give me this week's replenishment plan",
  "What is the current stock of lithium cells?",
  "Show BOM requirements for the electric truck",
  "Which items have the highest 30-day consumption rate?",
  "Summarise today's inventory health for EIM",
];

function TypingIndicator() {
  return (
    <div className="flex items-center gap-2 px-5 py-4">
      {[0, 1, 2].map(i => (
        <div key={i} className="w-2.5 h-2.5 rounded-full bg-purple-400"
          style={{ animation: "bounce 1.4s infinite ease-in-out", animationDelay: `${i * 0.18}s` }} />
      ))}
      <span className="text-sm text-gray-400 ml-1">Civi AI is thinking...</span>
    </div>
  );
}

export default function CiviAIChatPage() {
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>([
    {
      role:      "assistant",
      content:   "Hello! I'm **Civi AI**, the inventory intelligence assistant for **Energy in Motion Limited (EIM)**, Talegaon, Pune - India's leading integrated heavy electric mobility ecosystem company.\n\nI'm built by **Civitas Atlas Technologies Pvt. Ltd.** and connected live to EIM's inventory: EV components, battery packs, finished vehicles, manufacture readiness, reorder alerts, and replenishment plans.\n\nAsk me anything about EIM's inventory, production capacity, or procurement.",
      timestamp: new Date(),
    },
  ]);
  const [input,   setInput]   = useState("");
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef  = useRef<HTMLInputElement>(null);

  const token = typeof window !== "undefined" ? localStorage.getItem("s2r2_token") || "" : "";

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  async function sendMessage(text: string) {
    if (!text.trim() || loading) return;
    const userMsg: Message = { role: "user", content: text.trim(), timestamp: new Date() };
    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/intelligence/chat", {
        method:  "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          message: text.trim(),
          history: messages.slice(-8).map(m => ({ role: m.role, content: m.content })),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Server error ${res.status}`);
      }
      const data = await res.json();
      setMessages(prev => [...prev, {
        role:      "assistant",
        content:   data.reply || "I could not generate a response.",
        timestamp: new Date(),
      }]);
    } catch (err: unknown) {
      setError((err as Error).message || "Connection failed");
    } finally {
      setLoading(false);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }

  function renderContent(text: string) {
    const lines = text.split("\n");
    return lines.map((line, i) => {
      const trimmed = line.trim();
      if (!trimmed) return <div key={i} className="h-2" />;

      if (/^###\s/.test(trimmed)) {
        return (
          <p key={i} className="text-base font-bold text-purple-700 dark:text-purple-300 mt-3 mb-1">
            {trimmed.replace(/^###\s/, "").replace(/\*\*/g, "")}
          </p>
        );
      }
      if (/^##\s/.test(trimmed)) {
        return (
          <p key={i} className="text-lg font-bold text-purple-800 dark:text-purple-200 mt-3 mb-1">
            {trimmed.replace(/^##\s/, "").replace(/\*\*/g, "")}
          </p>
        );
      }
      if (/^\*\*(.+)\*\*$/.test(trimmed)) {
        return (
          <p key={i} className="text-base font-bold text-purple-700 dark:text-purple-300 mt-2">
            {trimmed.replace(/\*\*/g, "")}
          </p>
        );
      }
      if (/^[-*]\s/.test(trimmed)) {
        const clean = trimmed.replace(/^[-*]\s/, "");
        const parts = clean.split(/(\*\*.*?\*\*)/g);
        return (
          <div key={i} className="flex items-start gap-2.5 text-base leading-relaxed">
            <span className="mt-2 w-1.5 h-1.5 rounded-full bg-purple-400 shrink-0" />
            <span>
              {parts.map((p, pi) =>
                p.startsWith("**") && p.endsWith("**")
                  ? <strong key={pi} className="font-semibold">{p.slice(2, -2)}</strong>
                  : p
              )}
            </span>
          </div>
        );
      }
      const parts = trimmed.split(/(\*\*.*?\*\*)/g);
      return (
        <p key={i} className="text-base leading-relaxed">
          {parts.map((p, pi) =>
            p.startsWith("**") && p.endsWith("**")
              ? <strong key={pi} className="font-semibold">{p.slice(2, -2)}</strong>
              : p
          )}
        </p>
      );
    });
  }

  return (
    <AppShell>
      <div className="flex flex-col w-full h-[calc(100vh-5.5rem)]">

        {/* Header */}
        <div className="shrink-0 rounded-2xl overflow-hidden mb-3"
          style={{ background: "linear-gradient(135deg, #3b0764 0%, #581c87 45%, #7c3aed 100%)" }}>
          <div className="px-5 py-4 flex items-center gap-4">
            <button onClick={() => router.back()}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white transition shrink-0">
              <ArrowLeft size={18} />
            </button>
            <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <CiviAIIcon size={24} animated />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-white text-lg leading-tight">Civi AI Assistant</p>
              <p className="text-purple-200 text-sm">Inventory Intelligence · Energy in Motion Limited · Civitas Atlas</p>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/20 text-white text-sm font-semibold shrink-0">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Live
            </div>
          </div>
        </div>

        {/* Disclaimer */}
        <div className="shrink-0 mb-3 flex items-center gap-2.5 px-4 py-2.5 rounded-xl
                        bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800">
          <AlertCircle size={14} className="text-purple-500 shrink-0" />
          <p className="text-sm text-purple-700 dark:text-purple-300">
            AI responses are for evaluation only. Verify with actual data before making operational decisions.
          </p>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1 mb-3">
          {messages.map((msg, idx) => (
            <div key={idx}
              className={`flex items-end gap-3 ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}>

              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                msg.role === "assistant"
                  ? "bg-gradient-to-br from-purple-600 to-purple-900 shadow-md"
                  : "bg-gray-200 dark:bg-gray-700"
              }`}>
                {msg.role === "assistant"
                  ? <CiviAIIcon size={18} animated={false} />
                  : <User size={16} className="text-gray-600 dark:text-gray-300" />}
              </div>

              <div className={`rounded-2xl px-5 py-4 shadow-sm ${
                msg.role === "user"
                  ? "max-w-[55%] rounded-br-sm text-white"
                  : "flex-1 rounded-bl-sm text-gray-800 dark:text-gray-100 bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700"
              }`}
                style={msg.role === "user"
                  ? { background: "linear-gradient(135deg, #581c87, #7c3aed)" }
                  : {}}>
                {msg.role === "assistant"
                  ? <div className="space-y-1">{renderContent(msg.content)}</div>
                  : <p className="text-base">{msg.content}</p>}
                <p className={`text-xs mt-2 ${msg.role === "user" ? "text-purple-200 text-right" : "text-gray-400"}`}>
                  {msg.timestamp.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                </p>
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex items-end gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-600 to-purple-900 flex items-center justify-center shadow-md">
                <CiviAIIcon size={18} animated />
              </div>
              <div className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-2xl rounded-bl-sm shadow-sm">
                <TypingIndicator />
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2.5 p-3 rounded-xl bg-red-50 dark:bg-red-900/20
                            border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-400">
              <AlertCircle size={15} className="shrink-0" />
              {error}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Quick prompts */}
        {messages.length <= 1 && !loading && (
          <div className="shrink-0 mb-4">
            <p className="text-sm text-gray-400 mb-3 text-center font-medium">Quick questions to get started</p>
            <div className="flex flex-wrap gap-2 justify-center">
              {STARTERS.map((s, i) => (
                <button key={i} onClick={() => sendMessage(s)}
                  className="text-sm px-4 py-2 rounded-full border border-purple-200 dark:border-purple-700
                             text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-900/20
                             hover:bg-purple-100 dark:hover:bg-purple-900/40 transition font-medium">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Input */}
        <form onSubmit={e => { e.preventDefault(); sendMessage(input); }}
          className="shrink-0 flex items-center gap-3 px-5 py-3.5 rounded-2xl
                     bg-white dark:bg-gray-800 border-2 border-purple-200 dark:border-purple-700
                     shadow-lg focus-within:border-purple-500 dark:focus-within:border-purple-500 transition-colors">
          <Sparkles size={20} className="text-purple-400 shrink-0" />
          <input
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="Ask about EIM inventory, production, or procurement..."
            disabled={loading}
            autoFocus
            className="flex-1 bg-transparent text-base text-gray-800 dark:text-gray-200
                       placeholder-gray-400 dark:placeholder-gray-500 outline-none"
          />
          <button type="submit" disabled={!input.trim() || loading}
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0
                       disabled:opacity-40 transition-all hover:scale-105 active:scale-95 shadow-sm"
            style={{ background: "linear-gradient(135deg, #581c87, #7c3aed)" }}>
            {loading
              ? <Loader2 size={18} className="text-white animate-spin" />
              : <Send    size={18} className="text-white" />}
          </button>
        </form>

      </div>
    </AppShell>
  );
}