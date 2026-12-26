"use client";
/** The whole ordering screen: conversation on one side, the plate on the other. */
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GenieEvent } from "@/agent/events";
import type { CartView } from "@/commerce/cart";
import type { PastOrder, TrackedOrder } from "@/commerce/orders";
import type { User } from "@/commerce/users";
import { api, rupees, streamGenie } from "./api";
import { DemoSheet, LoginSheet, ProfileSheet, SignUpSheet, type AccountSheet } from "./account";
import { CartPanel } from "./CartPanel";
import { ConnectSheet } from "./ConnectSheet";
import { Conversation } from "./Conversation";
import { Explore } from "./Explore";
import { Mic, Person, Plug, Search, Send, Speaker } from "./icons";
import { OrderCard } from "./OrderCard";
import { useSky } from "./sky";
import { Table, type TableDish } from "./Table";
import type { Entry, GenieEntry } from "./types";
import { useVoice } from "./useVoice";

const LiveMap = dynamic(() => import("./map/LiveMap"), { ssr: false });

interface Suggestions { day_part: string; weather: { temperature: number; sky: string } | null; suggestions: { label: string; dish: string; price: number; message: string }[] }

/** The homepage moves through these. Each line is something Genie really understands. */
const EXAMPLES = [
  { say: "Chicken biryani for two", dish: "Hyderabadi Chicken Biryani" },
  { say: "Masala dosa, as fast as you can", dish: "Masala Dosa" },
  { say: "Something spicy under ₹300, no peanuts", dish: "Chicken Kathi Roll" },
  { say: "Pani puri khana hai", dish: "Pani Puri" },
  { say: "Hakka noodles under ₹400", dish: "Veg Hakka Noodles" },
  { say: "Kuch halka, idli sambar", dish: "Idli Sambar" },
  { say: "I want prawn curry", dish: "Prawn Curry" },
  { say: "Vada pav, 30 minute mein", dish: "Vada Pav" },
];
const EMPTY_CART: CartView = { restaurant: null, items: [], item_count: 0, total: 0, eta_minutes: null, warnings: [], share_code: null, note: "" };
const isMoving = (order: TrackedOrder | null) => Boolean(order && order.status !== "DELIVERED" && order.status !== "CANCELLED");

const DAY_MS = 86_400_000;

let counter = 0;
const newId = () => `e${(counter += 1)}`;

export function Genie() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [cart, setCart] = useState<CartView>(EMPTY_CART);
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [ideas, setIdeas] = useState<Suggestions | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<AccountSheet | "profile" | "connect" | "explore" | null>(null);
  const [putAway, setPutAway] = useState(false); // the finished order's card, once the talk moves on
  const [view, setView] = useState<"food" | "map" | null>(null); // null means: whatever fits the moment
  const [mapWorks, setMapWorks] = useState(true);
  const [example, setExample] = useState(0);
  const [sky, nextSky] = useSky();
  const waiting = useRef(""); // a message typed before signing in
  const latestOrder = useRef(order);
  latestOrder.current = order;
  const bottom = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const voice = useVoice((text, final) => {
    setDraft(text);
    if (final) void send(text);
  });

  // --- talking to Genie ----------------------------------------------------

  const send = useCallback(async (text: string) => {
    const message = text.trim();
    if (!message || busy) return;
    if (!user) { waiting.current = message; setSheet("signup"); return; }

    const id = newId();
    const update = (change: (entry: GenieEntry) => Partial<GenieEntry>) =>
      setEntries((all) => all.map((e) => (e.id === id && e.role === "genie" ? { ...e, ...change(e) } : e)));
    setDraft("");
    setBusy(true);
    if (!isMoving(latestOrder.current)) setPutAway(true);
    setEntries((all) => [...all, { id: newId(), role: "user", text: message }, { id, role: "genie", text: "", steps: [], done: false }]);

    let reply = "";
    const onEvent = (event: GenieEvent) => {
      switch (event.type) {
        case "tool": return update((e) => ({ steps: [...e.steps, { id: event.id, label: event.label }] }));
        case "tool_done": return update((e) => ({ steps: e.steps.map((s) => (s.id === event.id ? { ...s, ok: event.ok, summary: event.summary, ms: event.ms, shielded: event.shielded } : s)) }));
        case "text": reply += event.delta; return update((e) => ({ text: e.text + event.delta }));
        case "options": return update(() => ({ options: event.options }));
        case "cart": return setCart(event.cart);
        case "preview": return update(() => ({ preview: event.preview, stage: event.stage }));
        case "order": setOrder(event.order); setPutAway(false); return update(() => ({ order: event.order }));
        case "done": return update((e) => ({ done: true, brain: event.brain, ms: event.ms, ...(/above ₹2,000|₹2,000 se zyada/.test(e.text) && { stage: 2 as const }) }));
        case "error": return update(() => ({ done: true, failed: true, text: event.message }));
      }
    };
    try {
      await streamGenie(message, onEvent);
    } catch (error) {
      update(() => ({ failed: true, text: (error as Error).message }));
    }
    update(() => ({ done: true }));
    setBusy(false);
    if (voice.speaks) voice.speak(reply);
  }, [busy, user, voice]);

  // --- loading what is already there ---------------------------------------

  const openAccount = useCallback(async (account: User) => {
    const [chat, currentCart, latest] = await Promise.all([
      api<{ history: { role: "user" | "assistant"; text: string }[] }>("/api/genie"),
      api<CartView>("/api/cart"),
      api<TrackedOrder | null>("/api/orders"),
    ]);
    setCart(currentCart);
    setOrder(latest);
    setPutAway(!isMoving(latest) && (latest?.rating != null || Date.now() - Date.parse(latest?.placed_at ?? "") > DAY_MS));
    const past: Entry[] = chat.history.map((turn) =>
      turn.role === "user" ? { id: newId(), role: "user", text: turn.text } : { id: newId(), role: "genie", text: turn.text, steps: [], done: true });
    setEntries(past);
    setUser(account); // last, because it releases the waiting message
    void api<Suggestions>("/api/suggestions").then(setIdeas, () => setIdeas(null));
  }, []);

  useEffect(() => {
    void api<{ user: User | null }>("/api/me").then(({ user: me }) => (me ? openAccount(me) : undefined)).catch(() => undefined).finally(() => setReady(true));
  }, [openAccount]);

  // Send the message that was typed before signing in.
  useEffect(() => {
    if (user && waiting.current && !busy) { const text = waiting.current; waiting.current = ""; void send(text); }
  }, [user, busy, send]);

  // --- live updates ----------------------------------------------------------

  const orderId = order?.order_id;
  const moving = isMoving(order);
  useEffect(() => {
    if (!orderId || !moving) return;
    const source = new EventSource(`/api/orders/${orderId}/stream`);
    source.onmessage = (event) => setOrder(JSON.parse(event.data));
    return () => source.close();
  }, [orderId, moving]);

  const groupOpen = Boolean(cart.share_code);
  useEffect(() => {
    if (!groupOpen) return;
    const source = new EventSource("/api/cart/stream");
    source.onmessage = (event) => setCart(JSON.parse(event.data));
    return () => source.close();
  }, [groupOpen]);

  // Genie speaks up when the food moves, without being asked.
  const lastStatus = useRef<string | undefined>(undefined);
  useEffect(() => {
    const before = lastStatus.current;
    lastStatus.current = order?.status;
    if (!order || !before || before === order.status) return;
    const news = order.status === "OUT_FOR_DELIVERY" ? `Your food just left ${order.restaurant.name}.` : order.status === "DELIVERED" ? "Your food is here. Enjoy!" : null;
    if (!news) return;
    setEntries((all) => [...all, { id: newId(), role: "genie", text: news, steps: [], done: true }]);
    if (voice.speaks) voice.speak(news);
  }, [order, voice]);

  // --- small things ----------------------------------------------------------

  const showOrder = Boolean(order && cart.items.length === 0 && !putAway);
  const landing = ready && entries.length === 0 && !showOrder;
  useEffect(() => {
    if (!landing) return;
    const timer = setInterval(() => setExample((n) => n + 1), 5200);
    return () => clearInterval(timer);
  }, [landing]);

  const lastEntry = entries[entries.length - 1];
  useEffect(() => { if (entries.length > 0 || showOrder) bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [entries.length, lastEntry, showOrder, order?.status]);

  const dishes: TableDish[] = useMemo(() => {
    if (cart.items.length > 0) return cart.items.map((i) => ({ key: i.dish_id + i.added_by, name: i.name, quantity: i.quantity }));
    if (order && order.status !== "CANCELLED") return order.items.map((i) => ({ key: i.dish_id + i.added_by, name: i.name, quantity: i.quantity }));
    // One dish at a time: today's ideas for someone we know, or the examples for a visitor. It stops changing once the talk starts.
    if (!ready || entries.length === 0 && showOrder) return [];
    const names = user ? (ideas?.suggestions ?? []).map((s) => s.dish) : EXAMPLES.map((e) => e.dish);
    return names.length ? [{ key: `show-${example}`, name: names[example % names.length], quantity: 1 }] : [];
  }, [cart.items, order, user, example, ideas, ready, entries.length, showOrder]);
  const upNext = landing ? (user ? ideas?.suggestions.map((s) => s.dish) : EXAMPLES.map((e) => e.dish))?.at((example + 1) % (user ? ideas?.suggestions.length || 1 : EXAMPLES.length)) : undefined;
  const showcase = cart.items.length === 0 && !order;
  const line = EXAMPLES[example % EXAMPLES.length].say;

  // The map takes over when the rider leaves, unless the person chose a view.
  const trackable = Boolean(moving && cart.items.length === 0 && mapWorks);
  const showMap = trackable && (view ?? (order!.status === "OUT_FOR_DELIVERY" ? "map" : "food")) === "map";
  useEffect(() => setView(null), [orderId]);

  const previewing = !busy && lastEntry?.role === "genie" && lastEntry.preview?.total === cart.total && !lastEntry.order;

  const reorder = async (past: Pick<PastOrder, "items">) => {
    setSheet(null);
    try {
      await api("/api/cart", { method: "DELETE" });
      for (const { dish_id, quantity } of past.items) setCart(await api<CartView>("/api/cart", { body: { dish_id, quantity } }));
      void send("checkout");
    } catch (error) {
      setEntries((all) => [...all, { id: newId(), role: "genie", text: (error as Error).message, steps: [], done: true, failed: true }]);
    }
  };
  const accountSheet = { asking: waiting.current, onSwitch: setSheet, onClose: () => setSheet(null), onDone: (saved: User) => { setSheet(null); void openAccount(saved); } };
  const logout = async () => { await api("/api/auth/logout", { method: "POST" }); location.reload(); };
  const submit = (event: React.FormEvent) => { event.preventDefault(); void send(draft); };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(draft); }
  };

  return (
    <main className={`stage ${landing ? "is-landing" : ""} ${cart.items.length > 0 ? "has-cart" : ""} ${previewing ? "is-previewing" : ""} ${showMap ? "is-tracking" : ""}`}
      style={{ "--cart-rows": Math.min(cart.items.length, 4) } as React.CSSProperties}
    >
      <header className="bar">
        <button className="wordmark" onClick={() => document.querySelector(".talk")?.scrollTo({ top: 0, behavior: "smooth" })}>Twiggy Genie</button>
        <nav>
          <button className="sky" onClick={nextSky} aria-label={`Colours: ${sky}. Change`}><span /></button>
          {user && <button className="bar-button" aria-label="Browse kitchens" onClick={() => setSheet("explore")}><Search /><span>Browse</span></button>}
          {user && <button className="bar-button" onClick={() => setSheet("connect")}><Plug /><span>Use in Claude</span></button>}
          {user && !user.email && <button className="demo-tag" onClick={() => setSheet("signup")}>Demo<span>. Create an account</span></button>}
          {user && <button className="bar-button" onClick={() => setSheet("profile")}><Person /><span>{user.name.split(" ")[0]}</span></button>}
          {ready && !user && (
            <>
              <button className="bar-text" onClick={() => setSheet("login")}>Log in</button>
              <button className="button small" onClick={() => setSheet("signup")}>Sign up</button>
            </>
          )}
        </nav>
      </header>

      <div className="plate">
        {showMap ? <LiveMap order={order!} onFail={() => setMapWorks(false)} /> : <Table dishes={dishes} showcase={showcase} order={moving && cart.items.length === 0 ? order : null} upNext={upNext} />}
        {trackable && (
          <div className="view-switch" role="group" aria-label="Show">
            <button aria-pressed={!showMap} onClick={() => setView("food")}>Food</button>
            <button aria-pressed={showMap} onClick={() => setView("map")}>Map</button>
          </div>
        )}
      </div>

      <section className="talk">
        {landing && (
          <div className="hello">
            {user ? (
              <>
                <h1>What are you hungry for{user.name === "Guest" ? "" : `, ${user.name.split(" ")[0]}`}?</h1>
                {ideas?.weather && <p className="hello-note">{ideas.weather.temperature}° in {user.city} {ideas.day_part === "night" ? "tonight" : `this ${ideas.day_part}`}.</p>}
                <div className="ideas">
                  {ideas?.suggestions.map((idea) => (
                    <button key={idea.dish} onClick={() => send(idea.message)}><span>{idea.label}</span><strong>{idea.dish}</strong><span>{rupees(idea.price)}</span></button>
                  ))}
                </div>
                <button className="link browse-link" onClick={() => setSheet("explore")}>Browse every kitchen nearby</button>
              </>
            ) : (
              <>
                <h1>Say what you feel like eating.</h1>
                <p className="hello-note">Genie finds it, checks it against your diet and allergies, and orders only after you say yes.</p>
                <button key={example} className="example" onClick={() => send(line)}>“{line}”</button>
                {ready && (
                  <div className="start">
                    <button className="button" onClick={() => setSheet("signup")}>Create your account</button>
                    <button className="button quiet" onClick={() => setSheet("demo")}>Try the demo</button>
                  </div>
                )}
              </>
            )}
            <Link className="photo-credits" href="/credits">Photo credits</Link>
          </div>
        )}
        <Conversation entries={entries} busy={busy} cartTotal={cart.total} onSay={send} />
        {showOrder && (
          <OrderCard
            order={order!} busy={busy} onCancel={() => send("cancel my order")} onReviewed={setOrder} onReorder={() => reorder(order!)}
            onBrowse={() => { setPutAway(true); setSheet("explore"); }} onMap={trackable && !showMap ? () => setView("map") : undefined}
          />
        )}
        <div ref={bottom} className="thread-end" />
      </section>

      <form className="ask" onSubmit={submit}>
        <textarea
          ref={input} rows={1} value={draft} maxLength={500} enterKeyHint="send" aria-label="Message Genie"
          placeholder={voice.listening ? "Listening" : "Message Genie"} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKeyDown}
        />
        {voice.supported && (
          <>
            <button type="button" className="round" aria-pressed={voice.speaks} aria-label={voice.speaks ? "Stop reading replies aloud" : "Read replies aloud"} onClick={() => voice.setSpeaking(!voice.speaks)}><Speaker on={voice.speaks} /></button>
            <button type="button" className={`round ${voice.listening ? "is-live" : ""}`} aria-pressed={voice.listening} aria-label="Speak your order" onClick={voice.toggle}><Mic /></button>
          </>
        )}
        <button className="round primary" disabled={busy || !draft.trim()} aria-label="Send"><Send /></button>
      </form>

      {user && <CartPanel cart={cart} busy={busy} onChange={setCart} onReview={() => send("checkout")} />}

      {sheet === "signup" && <SignUpSheet {...accountSheet} />}
      {sheet === "login" && <LoginSheet {...accountSheet} />}
      {sheet === "demo" && <DemoSheet {...accountSheet} />}
      {sheet === "profile" && user && (
        <ProfileSheet
          user={user} busy={busy} onClose={() => setSheet(null)} onLogout={logout} onReorder={reorder} onSignUp={() => setSheet("signup")}
          onSaved={(saved) => { setUser(saved); setSheet(null); void api<CartView>("/api/cart").then(setCart); }}
        />
      )}
      {sheet === "explore" && user && <Explore user={user} cart={cart} onCart={setCart} onClose={() => setSheet(null)} onReview={() => { setSheet(null); void send("checkout"); }} />}
      {sheet === "connect" && <ConnectSheet onClose={() => setSheet(null)} />}
    </main>
  );
}
