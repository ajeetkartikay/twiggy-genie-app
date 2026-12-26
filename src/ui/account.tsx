"use client";
/** Everything about the person ordering: sign up, log in, the demo, and the profile. */
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { ALLERGENS } from "@/commerce/guardrails";
import type { ChatLimits } from "@/agent/conversation";
import type { PastOrder } from "@/commerce/orders";
import { CITIES, nearestArea, NEIGHBOURHOODS, type Point } from "@/commerce/places";
import type { User } from "@/commerce/users";
import { api, ApiError, rupees } from "./api";
import { Sheet } from "./Sheet";

const AddressPicker = dynamic(() => import("./map/AddressPicker"), { ssr: false }); // the map library loads only when a map is shown

export type AccountSheet = "signup" | "login" | "demo";

const DIET_WORDS = { veg: "Veg", jain: "Jain", eggetarian: "Veg and egg", nonveg: "Everything" } as const;
const words = (allergen: string) => allergen.replace("_", " ").replace(/^./, (c) => c.toUpperCase());

/** Someone who just asked for chicken is not vegetarian. The choice stays on screen to change. */
const dietFor = (message: string) =>
  /chicken|mutton|prawn|fish|crab|rogan/i.test(message) ? "nonveg" : /\begg|\banda\b/i.test(message) ? "eggetarian" : "veg";

// --- the two groups of questions, shared by sign-up and the profile ----------

interface Address { pin: Point; street: string }
interface Food { diet: string; allergens: string[]; budget: string }

const firstArea = (city: string) => Object.values(NEIGHBOURHOODS[city])[0];
const addressBody = ({ pin, street }: Address) => ({ lat: pin.lat, lng: pin.lng, address: street.trim() || undefined });
const foodBody = ({ diet, allergens, budget }: Food) => ({ diet, allergens, budget: budget ? Number(budget) : null });

/** The pin is the address. City and area follow it, and choosing them moves it. */
function AddressFields({ value, onChange }: { value: Address; onChange: (value: Address) => void }) {
  const near = nearestArea(value.pin);
  const move = (pin: Point) => onChange({ ...value, pin });
  return (
    <>
      <AddressPicker value={value.pin} onChange={move} />
      {!near && <p className="form-problem" role="alert">Twiggy doesn&apos;t deliver there yet. Choose one of its cities below.</p>}
      <div className="pair">
        <label>City
          <select value={near?.city ?? ""} onChange={(e) => move(firstArea(e.target.value))}>
            {!near && <option value="" disabled>Choose a city</option>}
            {CITIES.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>Nearest area
          <select value={near?.area ?? ""} disabled={!near} onChange={(e) => move(NEIGHBOURHOODS[near!.city][e.target.value])}>
            {near && Object.keys(NEIGHBOURHOODS[near.city]).map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
      </div>
      <label>Flat, building and street<input required value={value.street} maxLength={160} autoComplete="street-address" placeholder="Flat 12, Sea View, Hill Road" onChange={(e) => onChange({ ...value, street: e.target.value })} /></label>
    </>
  );
}

function FoodFields({ value, onChange }: { value: Food; onChange: (value: Food) => void }) {
  const { diet, allergens, budget } = value;
  return (
    <>
      <fieldset>
        <legend>I eat</legend>
        <div className="chips">
          {Object.entries(DIET_WORDS).map(([key, label]) => (
            <label key={key} className="chip choice"><input type="radio" name="diet" checked={diet === key} onChange={() => onChange({ ...value, diet: key })} />{label}</label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>I&apos;m allergic to</legend>
        <div className="chips">
          {ALLERGENS.map((name) => (
            <label key={name} className="chip choice danger">
              <input type="checkbox" checked={allergens.includes(name)} onChange={() => onChange({ ...value, allergens: allergens.includes(name) ? allergens.filter((a) => a !== name) : [...allergens, name] })} />{words(name)}
            </label>
          ))}
        </div>
      </fieldset>
      <label>Usual budget per order, ₹<input inputMode="numeric" value={budget} placeholder="No limit" onChange={(e) => onChange({ ...value, budget: e.target.value.replace(/\D/g, "").slice(0, 5) })} /></label>
    </>
  );
}

/** Runs a form's request, and keeps its error and its waiting state. */
function useSubmit() {
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const run = async (work: () => Promise<void>) => {
    setSaving(true);
    setProblem("");
    try { await work(); } catch (error) { setProblem((error as Error).message); throw error; } finally { setSaving(false); }
  };
  return { problem, saving, run };
}

// --- sign up, log in, demo -----------------------------------------------------

interface Props { asking: string; onDone: (user: User) => void; onClose: () => void; onSwitch: (to: AccountSheet) => void }

const STEPS = ["Create your account", "Where should food come?", "What do you eat?"];

export function SignUpSheet({ asking, onDone, onClose, onSwitch }: Props) {
  const [step, setStep] = useState(0);
  const [account, setAccount] = useState({ name: "", email: "", password: "" });
  const [address, setAddress] = useState<Address>({ pin: firstArea("Mumbai"), street: "" });
  const [food, setFood] = useState<Food>({ diet: dietFor(asking), allergens: [], budget: "500" });
  const { problem, saving, run } = useSubmit();

  const next = (event: React.FormEvent) => {
    event.preventDefault();
    if (step === 1 && !nearestArea(address.pin)) return;
    if (step < 2) return setStep(step + 1);
    run(async () => {
      const { user } = await api<{ user: User }>("/api/auth/signup", { body: { ...account, ...addressBody(address), ...foodBody(food) } });
      onDone(user);
    }).catch((error) => { if (error instanceof ApiError && error.code === "email_taken") setStep(0); });
  };

  return (
    <Sheet title={STEPS[step]} onClose={onClose}>
      <ol className="steps" aria-label={`Step ${step + 1} of 3`}>{STEPS.map((name, i) => <li key={name} data-done={i <= step} />)}</ol>
      <form onSubmit={next} key={step}>
        {step === 0 && (
          <>
            <label>Name<input required autoFocus autoComplete="name" maxLength={60} value={account.name} onChange={(e) => setAccount({ ...account, name: e.target.value })} /></label>
            <label>Email<input required type="email" autoComplete="email" value={account.email} onChange={(e) => setAccount({ ...account, email: e.target.value })} /></label>
            <label>Password<input required type="password" autoComplete="new-password" minLength={8} placeholder="8 characters or more" value={account.password} onChange={(e) => setAccount({ ...account, password: e.target.value })} /></label>
          </>
        )}
        {step === 1 && <AddressFields value={address} onChange={setAddress} />}
        {step === 2 && <FoodFields value={food} onChange={setFood} />}
        {problem && <p className="form-problem" role="alert">{problem}</p>}
        <div className="form-actions">
          {step > 0 && <button type="button" className="button quiet" onClick={() => setStep(step - 1)}>Back</button>}
          <button className="button" disabled={saving}>{step < 2 ? "Continue" : "Create account"}</button>
        </div>
      </form>
      {step === 0 && (
        <p className="sheet-switch">
          <button className="link" onClick={() => onSwitch("login")}>I have an account</button>
          <button className="link" onClick={() => onSwitch("demo")}>Try the demo instead</button>
        </p>
      )}
    </Sheet>
  );
}

export function LoginSheet({ onDone, onClose, onSwitch }: Props) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { problem, saving, run } = useSubmit();
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    run(async () => onDone((await api<{ user: User }>("/api/auth/login", { body: { email, password } })).user)).catch(() => undefined);
  };
  return (
    <Sheet title="Welcome back" onClose={onClose}>
      <form onSubmit={submit}>
        <label>Email<input required autoFocus type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Password<input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {problem && <p className="form-problem" role="alert">{problem}</p>}
        <button className="button wide" disabled={saving}>Log in</button>
      </form>
      <p className="sheet-switch">
        <button className="link" onClick={() => onSwitch("signup")}>Create an account</button>
        <button className="link" onClick={() => onSwitch("demo")}>Try the demo instead</button>
      </p>
    </Sheet>
  );
}

/** Three invented people, so a visitor can see the safety rules change with the person. */
export const PEOPLE = [
  { name: "Kabir", about: "Eats everything. Lives in Bandra West, Mumbai.", body: { city: "Mumbai", neighbourhood: "Bandra West", address: "Flat 12, Hill Road", diet: "nonveg", allergens: [], budget: 800 } },
  { name: "Meera", about: "Vegetarian with a peanut allergy. Lives in Koramangala, Bengaluru.", body: { city: "Bengaluru", neighbourhood: "Koramangala", address: "No. 7, 5th Block", diet: "veg", allergens: ["peanuts"], budget: 500 } },
  { name: "Asha", about: "Jain, so no onion, garlic or root vegetables. Lives in Kothrud, Pune.", body: { city: "Pune", neighbourhood: "Kothrud", address: "A-4, Paud Road", diet: "jain", allergens: [], budget: 600 } },
];

export const startDemo = async ({ name, body }: (typeof PEOPLE)[number]) => (await api<{ user: User }>("/api/auth/guest", { body: { name, ...body } })).user;

export function DemoSheet({ onDone, onClose, onSwitch }: Props) {
  const { problem, saving, run } = useSubmit();
  const start = (person: (typeof PEOPLE)[number]) => run(async () => onDone(await startDemo(person))).catch(() => undefined);
  return (
    <Sheet title="Try the demo" onClose={onClose}>
      <p>Pick who is ordering. Everything works like a real account, and nothing asks for your details.</p>
      <div className="people">
        {PEOPLE.map((person) => (
          <button key={person.name} disabled={saving} onClick={() => start(person)}><strong>{person.name}</strong><span>{person.about}</span></button>
        ))}
      </div>
      {problem && <p className="form-problem" role="alert">{problem}</p>}
      <p className="sheet-switch"><button className="link" onClick={() => onSwitch("signup")}>Create a real account</button></p>
    </Sheet>
  );
}

// --- a new chat ------------------------------------------------------------------

/** Clearing the chat also clears "I'm allergic to peanuts", so that is offered to the profile first. */
export function NewChatSheet({ user, limits, onSaved, onClear, onClose }: { user: User; limits: ChatLimits; onSaved: (user: User) => void; onClear: () => Promise<void>; onClose: () => void }) {
  const { problem, saving, run } = useSubmit();
  const said = [...limits.allergens.map((name) => `no ${name.replaceAll("_", " ")}`), ...(limits.diet ? [`only ${limits.diet} food`] : [])].join(", ");
  const save = () => run(async () => {
    const body = { allergens: [...user.allergens, ...limits.allergens], ...(limits.diet && { diet: limits.diet }) };
    onSaved((await api<{ user: User }>("/api/me", { method: "PATCH", body })).user);
    await onClear();
  }).catch(() => undefined);
  return (
    <Sheet title="Keep this for next time?" onClose={onClose}>
      <p>In this chat you said: <strong>{said}</strong>. A new chat forgets it, unless you save it to your profile. Your cart stays as it is.</p>
      {problem && <p className="form-problem" role="alert">{problem}</p>}
      <div className="form-actions">
        <button className="button quiet" disabled={saving} onClick={() => run(onClear).catch(() => undefined)}>Forget it</button>
        <button className="button" disabled={saving} onClick={save}>Save to my profile</button>
      </div>
    </Sheet>
  );
}

// --- the profile -----------------------------------------------------------------

const PAST_WORDS: Partial<Record<PastOrder["status"], string>> = { DELIVERED: "Delivered", CANCELLED: "Cancelled" };
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function ProfileSheet({ user, busy, onSaved, onClose, onLogout, onReorder, onSignUp }: {
  user: User; busy: boolean; onSaved: (user: User) => void; onClose: () => void; onLogout: () => void; onReorder: (order: PastOrder) => void; onSignUp: () => void;
}) {
  const parts = user.address.split(", "); // "street, area, city"
  const [name, setName] = useState(user.name);
  const [address, setAddress] = useState<Address>({ pin: { lat: user.lat, lng: user.lng }, street: parts.slice(0, -2).join(", ") });
  const [food, setFood] = useState<Food>({ diet: user.diet, allergens: user.allergens, budget: String(user.budget ?? "") });
  const [past, setPast] = useState<PastOrder[] | null>(null);
  const { problem, saving, run } = useSubmit();

  useEffect(() => { api<{ orders: PastOrder[] }>("/api/orders/history").then((r) => setPast(r.orders), () => setPast([])); }, []);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!nearestArea(address.pin)) return;
    run(async () => onSaved((await api<{ user: User }>("/api/me", { method: "PATCH", body: { name, ...addressBody(address), ...foodBody(food) } })).user)).catch(() => undefined);
  };

  return (
    <Sheet title={user.name} onClose={onClose}>
      {user.email ? <p>{user.email}</p> : <p>This is a demo account. <button className="link" onClick={onSignUp}>Create your own</button></p>}
      <section className="past">
        <h3>Your orders</h3>
        {past?.length === 0 && <p>Nothing yet. Your first order will show here.</p>}
        <ul>
          {past?.map((order) => (
            <li key={order.order_id}>
              <div>
                <strong>{order.restaurant}</strong>
                <span>{order.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</span>
                <span>{rupees(order.total)}, {day.format(new Date(order.placed_at))}. {PAST_WORDS[order.status] ?? "On its way"}{order.rating && `, you gave ${order.rating} out of 5`}</span>
              </div>
              {PAST_WORDS[order.status] && <button className="button quiet small" disabled={busy} onClick={() => onReorder(order)}>Order again</button>}
            </li>
          ))}
        </ul>
      </section>
      <form onSubmit={submit}>
        <h3>Your details</h3>
        <label>Name<input required maxLength={60} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <AddressFields value={address} onChange={setAddress} />
        <FoodFields value={food} onChange={setFood} />
        {problem && <p className="form-problem" role="alert">{problem}</p>}
        <button className="button wide" disabled={saving}>Save changes</button>
      </form>
      <p className="sheet-switch"><button className="link" onClick={onLogout}>Log out</button></p>
    </Sheet>
  );
}
