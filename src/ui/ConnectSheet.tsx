"use client";
/** Connect Claude Desktop, Cursor or any other MCP client to this account. */
import { useState } from "react";
import { api } from "./api";
import { Sheet } from "./Sheet";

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
