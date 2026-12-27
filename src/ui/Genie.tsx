"use client";
/** The whole ordering screen: the food in the middle, and the conversation beside it once it starts. */
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GenieEvent } from "@/agent/events";
import type { ChatLimits } from "@/agent/conversation";
import type { CartView } from "@/commerce/cart";
import type { PastOrder, Preview, TrackedOrder } from "@/commerce/orders";
import type { User } from "@/commerce/users";
import { api, rupees, streamGenie } from "./api";
import { DemoSheet, LoginSheet, NewChatSheet, PEOPLE, ProfileSheet, SignUpSheet, startDemo, type AccountSheet } from "./account";
import { CancelOrder } from "./CancelOrder";
import { CartPanel } from "./CartPanel";
import { ConnectSheet } from "./ConnectSheet";
import { Conversation } from "./Conversation";
import { Explore } from "./Explore";
import { Mic, NewChat, Person, Plug, Search, Send, Speaker } from "./icons";
import { photoFor } from "./food/photos";
import { OrderCard } from "./OrderCard";
import { OrderStory, STORY, storyWord } from "./OrderStory";
import { useSky } from "./sky";
import { Backdrop, BigWord, Sticker, useTurns } from "./stage/Backdrop";
import type { Scene, StageDish } from "./stage/FoodStage";
import { lookFor, plain, type BitName, type PaletteName } from "./stage/looks";
import { Stage3D } from "./stage/Stage3D";
import type { Entry, GenieEntry } from "./types";
import { useVoice } from "./useVoice";
import { asStars, readCommand, spoken } from "./voice";
import { TalkChoice, VoiceBar } from "./VoiceChat";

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
  const [limits, setLimits] = useState<ChatLimits | null>(null); // said in the chat, and about to be forgotten
  const [putAway, setPutAway] = useState(false); // the finished order's card, once the talk moves on
  const [view, setView] = useState<"story" | "map" | "chat">("story"); // what a running delivery shows
  const [watched, setWatched] = useState<string | null>(null); // the order whose delivery was seen here
  const [choosing, setChoosing] = useState(false); // how to talk
  const [mapWorks, setMapWorks] = useState(true);
  const [sky, nextSky] = useSky();
  const waiting = useRef(""); // a message typed before signing in
  const latestOrder = useRef(order);
  latestOrder.current = order;
  const bottom = useRef<HTMLDivElement>(null);

  const hear = useRef<(text: string) => void>(() => undefined);
  const voice = useVoice({ onHeard: (text) => hear.current(text), onWords: setDraft });
  const talker = useRef(voice);
  talker.current = voice;
  const lastSpoken = useRef("");
  const wantsStars = useRef(false); // Genie just asked for a rating out loud
  const say = useCallback((text: string) => { lastSpoken.current = text; talker.current.speak(text); }, []);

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
    if (!talker.current.chat) setView("chat"); // someone who types wants to see the answer
    setEntries((all) => [...all, { id: newId(), role: "user", text: message }, { id, role: "genie", text: "", steps: [], done: false }]);

    let reply = "";
    let placing = false; // "where is my order?" also brings an order back, and that answer belongs in the chat
    let shown: { preview?: Preview; options?: string[]; placed?: boolean } = {};
    const onEvent = (event: GenieEvent) => {
      switch (event.type) {
        case "tool": placing ||= event.name === "place_order"; return update((e) => ({ steps: [...e.steps, { id: event.id, label: event.label }] }));
        case "tool_done": return update((e) => ({ steps: e.steps.map((s) => (s.id === event.id ? { ...s, ok: event.ok, summary: event.summary, ms: event.ms, shielded: event.shielded } : s)) }));
        case "text": reply += event.delta; return update((e) => ({ text: e.text + event.delta }));
        case "options": shown.options = event.options; return update(() => ({ options: event.options }));
        case "cart": return setCart(event.cart);
        case "preview": shown.preview = event.preview; return update(() => ({ preview: event.preview, stage: event.stage }));
        case "order": shown = { placed: true }; setOrder(event.order); setPutAway(false); if (placing) setView("story"); return update(() => ({ order: event.order }));
        case "done": return update((e) => ({ done: true, brain: event.brain, ms: event.ms, ...(/above ₹2,000|₹2,000 se zyada/.test(e.text) && { stage: 2 as const }) }));
        case "error": reply = event.message; return update(() => ({ done: true, failed: true, text: event.message }));
      }
    };
    try {
      await streamGenie(message, onEvent);
    } catch (error) {
      reply = (error as Error).message;
      update(() => ({ failed: true, text: reply }));
    }
    update(() => ({ done: true }));
    setBusy(false);
    if (talker.current.speaks) say(spoken(reply, shown.preview, shown.options, shown.placed));
  }, [busy, user, say]);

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
    if (news) setEntries((all) => [...all, { id: newId(), role: "genie", text: news, steps: [], done: true }]);
    const { speaks, chat, state } = talker.current;
    const aloud = news ?? (chat && order.status === "PREPARING" ? `${order.restaurant.name} is cooking your ${order.items[0].name} now.` : null);
    if (!aloud || !speaks || state === "thinking" || draftNow.current) return; // never talk over someone
    wantsStars.current = chat && order.status === "DELIVERED";
    say(wantsStars.current ? `${aloud} How many stars would you give it, from one to five?` : aloud);
  }, [order, say]);
  const draftNow = useRef(draft);
  draftNow.current = draft;

  // --- small things ----------------------------------------------------------

  const orderIsUp = Boolean(order && cart.items.length === 0 && !putAway);
  const trackable = Boolean(moving && cart.items.length === 0 && mapWorks);
  useEffect(() => { if (moving && orderId) setWatched(orderId); }, [moving, orderId]);
  // The delivery fills the screen from the moment it is placed until the food has landed on the plate.
  const inStory = orderIsUp && order!.status !== "CANCELLED" && (moving || watched === orderId) && view !== "chat";
  const showMap = inStory && trackable && view === "map";
  const quiet = ready && entries.length === 0 && !orderIsUp;
  const landing = quiet && cart.items.length === 0;

  const lastEntry = entries[entries.length - 1];
  useEffect(() => {
    if (entries.length === 0 && !orderIsUp) return;
    // The order card stands below the chat. On a phone it would push the newest answer out of sight, so the question goes to the top instead.
    const question = orderIsUp && entries[entries.length - 2]?.role === "user" ? [...document.querySelectorAll(".thread > .you")].pop() : null;
    if (question) question.scrollIntoView({ behavior: "smooth", block: "start" });
    else bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [entries.length, lastEntry, orderIsUp, order?.status, inStory]);

  // --- what stands on the plate --------------------------------------------------

  const example = useTurns(6200, landing);
  const storyTurn = useTurns(4600, inStory && !showMap);
  const showcase = useMemo(() => (user && ideas?.suggestions.length ? ideas.suggestions.map((idea) => idea.dish) : EXAMPLES.map((e) => e.dish)), [user, ideas]);
  const line = EXAMPLES[example % EXAMPLES.length].say;
  const idea = user ? ideas?.suggestions[example % ideas.suggestions.length] : undefined;

  const items = cart.items.length > 0 ? cart.items : order && order.status !== "CANCELLED" && !(putAway && !moving && entries.length === 0) ? order.items : [];
  const current = items.length > 0 ? items[(moving && cart.items.length === 0 ? Math.floor(storyTurn / 2) : items.length - 1) % items.length].name : showcase[example % showcase.length];
  const cooking = moving && cart.items.length === 0;
  const scene: Scene = useMemo(() => {
    const wide = landing || inStory;
    const dish = (key: string, name: string): StageDish => ({ key, name, hot: photoFor(name)?.hot ?? false });
    if (items.length === 0) return { wide, vessel: "plate", dishes: [dish("showcase", current)] };
    if (!cooking) return { wide, vessel: "plate", dishes: items.map((item) => dish(item.dish_id + item.added_by, item.name)) };
    if (order!.status === "OUT_FOR_DELIVERY") return { wide, vessel: "box", dishes: [dish("box", current)] };
    if (order!.status === "PREPARING") return { wide, vessel: "pan", dishes: [dish("pan", current)] };
    const bits = [...new Set(items.flatMap((item) => lookFor(item.name).bits))].slice(0, 7) as BitName[];
    return { wide, vessel: "pan", dishes: [dish("pan", items[0].name)], raining: bits };
  }, [items, current, cooking, order, landing, inStory]);
  const upNext = landing ? showcase[(example + 1) % showcase.length] : undefined;

  const palette: PaletteName = inStory ? STORY[order!.status as keyof typeof STORY].palette : lookFor(current).palette;
  const word = inStory ? storyWord(order!.status as keyof typeof STORY, current, storyTurn) : lookFor(current).word;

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
  const clearChat = async () => {
    await api("/api/genie", { method: "DELETE" });
    setEntries([]);
    setLimits(null);
    setView("story");
    wantsStars.current = false;
  };
  const newChat = async () => {
    try {
      const said = (await api<{ limits: ChatLimits }>("/api/genie")).limits;
      if (said.allergens.length > 0 || said.diet) setLimits(said);
      else await clearChat();
    } catch (error) {
      setEntries((all) => [...all, { id: newId(), role: "genie", text: (error as Error).message, steps: [], done: true, failed: true }]);
    }
  };
  const demo = async () => {
    try { await openAccount(await startDemo(PEOPLE[0])); } catch (error) { say((error as Error).message); return; }
    if (!waiting.current) say(`You are ${PEOPLE[0].name} now, in Mumbai. What do you feel like eating?`);
  };

  // --- by voice --------------------------------------------------------------------

  hear.current = (text) => {
    setDraft("");
    if (!voice.chat) { void send(text); return; }
    const mustAnswer = Boolean(lastEntry?.role === "genie" && (lastEntry.preview || lastEntry.stage) && !lastEntry.order);
    const command = readCommand(text, mustAnswer);
    if (command === "end") return voice.stopChat("Okay, talk to you later.");
    if (command === "repeat") return say(lastSpoken.current);
    if (!user) {
      if (/\b(demo|yes|haan|sure|ok|okay|try)\b/i.test(text)) return void demo();
      waiting.current = text;
      return say("To order, I need to know who is eating. Say demo, and I will set you up as Kabir in Mumbai. Or sign up on the screen.");
    }
    if (command === "map" || command === "scene") {
      if (!trackable) return say("There is no delivery on its way right now.");
      setView(command === "map" ? "map" : "story");
      return say(command === "map" ? "Here is the map." : "Here is your food.");
    }
    if (command === "again") return order ? void reorder(order) : say("You have not ordered anything yet. What do you feel like eating?");
    const stars = wantsStars.current;
    wantsStars.current = false;
    void send(stars ? asStars(text) : text);
  };
  const startVoiceChat = () => {
    setChoosing(false);
    const greeting = entries.length > 0 || orderIsUp ? "I'm listening." : `Hi${user && user.name !== "Guest" ? ` ${user.name.split(" ")[0]}` : ""}, I'm Genie. What do you feel like eating?`;
    lastSpoken.current = greeting;
    voice.startChat(greeting);
  };
  const closeChoice = useCallback(() => setChoosing(false), []);
  const lastWords = lastEntry?.role === "genie" ? lastEntry.text : "";

  const accountSheet = { asking: waiting.current, onSwitch: setSheet, onClose: () => setSheet(null), onDone: (saved: User) => { setSheet(null); void openAccount(saved); } };
  const logout = async () => { await api("/api/auth/logout", { method: "POST" }); location.reload(); };
  const submit = (event: React.FormEvent) => { event.preventDefault(); void send(draft); };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(draft); }
  };

  return (
    <main className={`stage ${landing ? "is-landing" : ""} ${inStory ? "is-story" : ""} ${cart.items.length > 0 ? "has-cart" : ""} ${previewing ? "is-previewing" : ""} ${showMap ? "is-tracking" : ""}`}
      data-palette={palette} style={{ "--cart-rows": Math.min(cart.items.length, 4) } as React.CSSProperties}
    >
      <Backdrop palette={palette} road={cooking && order!.status === "OUT_FOR_DELIVERY" && !showMap} />
      <BigWord word={showMap ? "" : word} />
      <header className="bar">
        <button className="wordmark" onClick={() => document.querySelector(".talk")?.scrollTo({ top: 0, behavior: "smooth" })}>Twiggy Genie</button>
        <nav>
          <button className="sky" onClick={nextSky} aria-label={sky === "day" ? "Dim the lights" : "Turn the lights on"}><span /></button>
          {user && entries.length > 0 && <button className="bar-button new-chat" aria-label="New chat" disabled={busy} onClick={newChat}><NewChat /><span>New chat</span></button>}
          {user && <button className="bar-button" aria-label="Browse kitchens" onClick={() => setSheet("explore")}><Search /><span>Browse</span></button>}
          {user && <button className="bar-button" onClick={() => setSheet("connect")}><Plug /><span>Use in Claude</span></button>}
          {user && !user.email && <button className="demo-tag" onClick={() => setSheet("signup")}>Demo<span>: create an account</span></button>}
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
        {!showMap && <Stage3D scene={scene} upNext={upNext} label={`${current}. Tap to toss it, drag to turn it.`} />}
        {landing && <Sticker id={`tap-${current}`} className="sticker-right">{idea ? rupees(idea.price) : "Tap the plate"}</Sticker>}
        {landing && <Sticker id={`say-${current}`} className="sticker-left" onClick={() => send(idea ? idea.message : line)}>{idea ? idea.label : `“${line}”`}</Sticker>}
        {inStory && !showMap && <Sticker id={`dish-${current}`} className="sticker-right">{plain(current)}</Sticker>}
        {orderIsUp && !inStory && cooking && (
          <div className="watch">
            <CancelOrder quiet order={order!} busy={busy} onCancel={() => send("cancel my order")} />
            <button className="button small" onClick={() => setView("story")}>Watch your order</button>
          </div>
        )}
      </div>
      {showMap && <LiveMap order={order!} onFail={() => setMapWorks(false)} />}
      {showMap && <button className="button small map-back" onClick={() => setView("story")}>Back to the food</button>}

      {inStory && (
        <OrderStory
          order={order!} dish={current} busy={busy} onMap={trackable && !showMap ? () => setView("map") : undefined} onChat={() => setView("chat")}
          onCancel={() => send("cancel my order")} onRate={() => setView("chat")} onReorder={() => reorder(order!)}
        />
      )}

      <section className="talk" hidden={inStory}>
        {landing && (
          <div className="hello">
            {user ? (
              <>
                <div>
                  <h1>What are you hungry for{user.name === "Guest" ? "" : `, ${user.name.split(" ")[0]}`}?</h1>
                  {ideas?.weather && <p className="hello-note">{ideas.weather.temperature}° in {user.city} {ideas.day_part === "night" ? "tonight" : `this ${ideas.day_part}`}.</p>}
                  <button className="button browse-link" onClick={() => setSheet("explore")}>Browse kitchens</button>
                </div>
                <div className="ideas">
                  {ideas?.suggestions.map((one) => (
                    <button key={one.dish} onClick={() => send(one.message)}><span>{one.label}</span><strong>{one.dish}</strong><span>{rupees(one.price)}</span></button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div>
                  <h1>Say what you feel like eating.</h1>
                  <p className="hello-note">Genie finds it, checks it against your diet and allergies, and orders only after you say yes.</p>
                </div>
                {ready && (
                  <div className="start">
                    <button className="button" onClick={() => setSheet("signup")}>Create your account</button>
                    <button className="button quiet" onClick={() => setSheet("demo")}>Try the demo</button>
                    <Link className="photo-credits" href="/credits">Photo credits</Link>
                  </div>
                )}
              </>
            )}
          </div>
        )}
        {quiet && !landing && (
          <div className="filling">
            <h1>Your table is filling up.</h1>
            <p className="hello-note">Review your order when you are ready, or tell Genie what else you want.</p>
          </div>
        )}
        <Conversation entries={entries} busy={busy} cartTotal={cart.total} onSay={send} />
        {orderIsUp && (
          <OrderCard
            order={order!} busy={busy} onCancel={() => send("cancel my order")} onReviewed={setOrder} onReorder={() => reorder(order!)}
            onBrowse={() => { setPutAway(true); setSheet("explore"); }} onMap={trackable ? () => setView("map") : undefined}
          />
        )}
        <div ref={bottom} className="thread-end" />
      </section>

      {voice.chat ? (
        <VoiceBar
          state={voice.state} words={voice.state === "listening" ? draft : voice.state === "speaking" ? lastSpoken.current : ""} onInterrupt={voice.interrupt} onEnd={() => voice.stopChat()}
          hint={previewing ? "Say yes to order it, or what to change" : moving ? "Ask where your food is, or say “show map”" : !user ? `Try “${line}”` : order?.status === "DELIVERED" && !putAway ? "Say “five stars”, or “order again”" : "Say what you feel like, or “stop”"}
        />
      ) : (
        <form className="ask" onSubmit={submit}>
          {voice.problem && <p className="ask-note" role="alert">{voice.problem}</p>}
          {!voice.problem && inStory && busy === false && lastWords && <p className="ask-note">{lastWords}</p>}
          {choosing && <TalkChoice onChat={startVoiceChat} onDictate={() => { setChoosing(false); voice.dictate(); }} onClose={closeChoice} />}
          <textarea
            rows={1} value={draft} maxLength={500} enterKeyHint="send" aria-label="Message Genie"
            placeholder={voice.state === "dictating" ? "Listening" : "Message Genie"} onChange={(e) => { setDraft(e.target.value); voice.clearProblem(); }} onKeyDown={onKeyDown}
          />
          {voice.supported && <button type="button" className="round" aria-pressed={voice.speaks} aria-label={voice.speaks ? "Stop reading replies aloud" : "Read replies aloud"} onClick={() => voice.setSpeaking(!voice.speaks)}><Speaker on={voice.speaks} /></button>}
          {voice.supported && (
            <button type="button" className={`round ${voice.state === "dictating" ? "is-live" : ""}`} aria-expanded={choosing} aria-label={voice.state === "dictating" ? "Stop listening" : "Talk to Genie"}
              onClick={() => (voice.state === "dictating" ? voice.dictate() : setChoosing(!choosing))}><Mic /></button>
          )}
          <button className="round primary" disabled={busy || !draft.trim()} aria-label="Send"><Send /></button>
        </form>
      )}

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
      {limits && user && <NewChatSheet user={user} limits={limits} onSaved={setUser} onClear={clearChat} onClose={() => setLimits(null)} />}
      {sheet === "connect" && <ConnectSheet onClose={() => setSheet(null)} />}
    </main>
  );
}
