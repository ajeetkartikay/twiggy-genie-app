"use client";
/** Panels that slide over the page: who is eating, log in, and connect an assistant. */
import { useEffect, useRef, useState } from "react";
import { ALLERGENS } from "@/commerce/guardrails";
import { NEIGHBOURHOODS } from "@/commerce/places";
import type { User } from "@/commerce/users";
import { api } from "./api";

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []); // the browser traps focus and handles Escape
  return (
    <dialog ref={dialog} className="sheet" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current.close()} aria-label={title}>
      <div className="sheet-body">
        <header><h2>{title}</h2><button className="link" onClick={() => dialog.current?.close()}>Close</button></header>
        {children}
      </div>
    </dialog>
  );
}

const DIET_WORDS = { veg: "Veg", jain: "Jain", eggetarian: "Veg and egg", nonveg: "Everything" } as const;
const words = (allergen: string) => allergen.replace("_", " ").replace(/^./, (c) => c.toUpperCase());

/** Someone who just asked for chicken is not vegetarian. The choice stays on screen to change. */
const dietFor = (message: string) =>
  /chicken|mutton|prawn|fish|crab|rogan/i.test(message) ? "nonveg" : /\begg|\banda\b/i.test(message) ? "eggetarian" : "veg";

/** Used by guests, new accounts and people editing their profile, so the questions are always the same. */
export function ProfileSheet({ user, start, asking, onDone, onClose, onLogout }: {
  user: User | null; start: "guest" | "signup" | "login"; /** The message waiting to be sent. */ asking: string; onDone: (user: User) => void; onClose: () => void; onLogout?: () => void;
}) {
  const [mode, setMode] = useState(start);
  const [city, setCity] = useState(user?.city ?? "Mumbai");
  const [area, setArea] = useState(user?.address.split(", ").at(-2) ?? Object.keys(NEIGHBOURHOODS[city])[0]);
  const [address, setAddress] = useState(user && user.address.split(", ").length > 2 ? user.address.split(", ").slice(0, -2).join(", ") : "");
  const [diet, setDiet] = useState<string>(user?.diet ?? dietFor(asking));
  const [allergens, setAllergens] = useState<string[]>(user?.allergens ?? []);
  const [budget, setBudget] = useState(String(user ? user.budget ?? "" : 500));
  const [account, setAccount] = useState({ name: "", email: "", password: "" });
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setProblem("");
    const profile = { city, neighbourhood: area, address: address || undefined, diet, allergens, budget: budget ? Number(budget) : null };
    try {
      const { user: saved } = user
        ? await api<{ user: User }>("/api/me", { method: "PATCH", body: profile })
        : mode === "login"
          ? await api<{ user: User }>("/api/auth/login", { body: { email: account.email, password: account.password } })
          : mode === "signup"
            ? await api<{ user: User }>("/api/auth/signup", { body: { ...profile, ...account } })
            : await api<{ user: User }>("/api/auth/guest", { body: profile });
      onDone(saved);
    } catch (error) {
      setProblem((error as Error).message);
      setSaving(false);
    }
  };

  const field = (key: keyof typeof account, label: string, type: string, autoComplete: string) => (
    <label>{label}<input required type={type} autoComplete={autoComplete} minLength={key === "password" && mode === "signup" ? 8 : undefined} value={account[key]} onChange={(e) => setAccount({ ...account, [key]: e.target.value })} /></label>
  );

  return (
    <Sheet title={user ? "Your profile" : mode === "login" ? "Welcome back" : mode === "signup" ? "Create an account" : "Who's eating?"} onClose={onClose}>
      <form onSubmit={submit}>
        {!user && mode === "signup" && field("name", "Name", "text", "name")}
        {!user && mode !== "guest" && <>{field("email", "Email", "email", "email")}{field("password", "Password", "password", mode === "login" ? "current-password" : "new-password")}</>}
        {(user || mode !== "login") && (
          <>
            <div className="pair">
              <label>City
                <select value={city} onChange={(e) => { setCity(e.target.value); setArea(Object.keys(NEIGHBOURHOODS[e.target.value])[0]); }}>
                  {Object.keys(NEIGHBOURHOODS).map((name) => <option key={name}>{name}</option>)}
                </select>
              </label>
              <label>Area
                <select value={area} onChange={(e) => setArea(e.target.value)}>{Object.keys(NEIGHBOURHOODS[city]).map((name) => <option key={name}>{name}</option>)}</select>
              </label>
            </div>
            {(user || mode === "signup") && <label>Flat and street, optional<input value={address} maxLength={160} autoComplete="street-address" onChange={(e) => setAddress(e.target.value)} /></label>}
            <fieldset>
              <legend>I eat</legend>
              <div className="chips">
                {Object.entries(DIET_WORDS).map(([value, label]) => (
                  <label key={value} className="chip choice"><input type="radio" name="diet" checked={diet === value} onChange={() => setDiet(value)} />{label}</label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>I&apos;m allergic to</legend>
              <div className="chips">
                {ALLERGENS.map((name) => (
                  <label key={name} className="chip choice danger">
                    <input type="checkbox" checked={allergens.includes(name)} onChange={() => setAllergens(allergens.includes(name) ? allergens.filter((a) => a !== name) : [...allergens, name])} />{words(name)}
                  </label>
                ))}
              </div>
            </fieldset>
            <label>Usual budget per order, ₹<input inputMode="numeric" pattern="[0-9]*" value={budget} onChange={(e) => setBudget(e.target.value.replace(/\D/g, ""))} /></label>
          </>
        )}
        {problem && <p className="form-problem" role="alert">{problem}</p>}
        <button className="button wide" disabled={saving}>{user ? "Save" : mode === "login" ? "Log in" : mode === "signup" ? "Create account" : "Start ordering"}</button>
      </form>
      <p className="sheet-switch">
        {user ? <button className="link" onClick={onLogout}>Log out</button> : (
          <>
            {mode !== "guest" && <button className="link" onClick={() => setMode("guest")}>Try without an account</button>}
            {mode !== "signup" && <button className="link" onClick={() => setMode("signup")}>Create an account</button>}
            {mode !== "login" && <button className="link" onClick={() => setMode("login")}>Log in</button>}
          </>
        )}
      </p>
    </Sheet>
  );
}

export function ConnectSheet({ onClose }: { onClose: () => void }) {
  const [token, setToken] = useState("");
  const [client, setClient] = useState<"claude" | "cursor" | "inspector">("claude");
  const [note, setNote] = useState("");
  const url = `${location.origin}/mcp`;
  const key = token || "YOUR_TOKEN";
  const snippets = {
    claude: JSON.stringify({ mcpServers: { twiggy: { command: "npx", args: ["-y", "mcp-remote", url, "--header", "Authorization:${TWIGGY_AUTH}"], env: { TWIGGY_AUTH: `Bearer ${key}` } } } }, null, 2),
    cursor: JSON.stringify({ mcpServers: { twiggy: { url, headers: { Authorization: `Bearer ${key}` } } } }, null, 2),
    inspector: `npx @modelcontextprotocol/inspector --cli ${url} --transport http --header "Authorization: Bearer ${key}" --method tools/list`,
  };
  const where = {
    claude: "Paste into claude_desktop_config.json (Settings, Developer, Edit config), then restart Claude Desktop.",
    cursor: "Paste into .cursor/mcp.json in your project, or add it under Settings, MCP.",
    inspector: "Run this in a terminal.",
  };
  const create = () => api<{ token: string }>("/api/me/mcp-token", { method: "POST" }).then((r) => { setToken(r.token); setNote(""); }, (e) => setNote(e.message));
  const copy = () => navigator.clipboard.writeText(snippets[client]).then(() => setNote("Copied."), () => setNote("Select the text and copy it."));

  return (
    <Sheet title="Order from your own assistant" onClose={onClose}>
      <p>Claude Desktop, Cursor or any MCP client can order for you, with the same diet, allergy and confirmation rules.</p>
      {token ? <p className="form-ok">This token is shown once. Anyone who has it can order as you.</p> : <button className="button wide" onClick={create}>Create my token</button>}
      <div className="chips" role="tablist">
        {(["claude", "cursor", "inspector"] as const).map((name) => (
          <button key={name} role="tab" aria-selected={client === name} className="chip" onClick={() => setClient(name)}>{{ claude: "Claude Desktop", cursor: "Cursor", inspector: "MCP Inspector" }[name]}</button>
        ))}
      </div>
      <p>{where[client]}</p>
      <pre tabIndex={0}>{snippets[client]}</pre>
      <button className="button quiet" onClick={copy}>Copy</button>
      {note && <p role="status">{note}</p>}
    </Sheet>
  );
}
