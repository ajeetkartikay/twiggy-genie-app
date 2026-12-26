"use client";
/** The chat: what the user said, what Genie did, and what Genie said back. */
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import type { Preview } from "@/commerce/orders";
import { rupees } from "./api";
import { Check, Cross, Shield, VegMark } from "./icons";
import type { Entry, GenieEntry, Step } from "./types";

const enter = { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { type: "spring" as const, stiffness: 260, damping: 28 } };

/** The tool-call trace. One line while Genie works, the full list on request. */
function Trace({ steps, done, brain, ms }: { steps: Step[]; done: boolean; brain?: string; ms?: number }) {
  const [open, setOpen] = useState(false);
  if (steps.length === 0) return done ? null : <p className="trace-now"><span className="pulse" />Thinking</p>;
  const latest = steps[steps.length - 1];
  const showAll = open || !done;
  return (
    <div className="trace">
      <button className="trace-toggle" aria-expanded={showAll} onClick={() => setOpen(!open)}>
        {done ? <><Check />{steps.length} {steps.length === 1 ? "step" : "steps"}{ms && ms >= 100 ? ` in ${(ms / 1000).toFixed(1)} s` : ""}{open ? ". Hide" : ". Show how"}</> : <><span className="pulse" />{latest.label}</>}
      </button>
      <AnimatePresence initial={false}>
        {showAll && (
          <motion.ol initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
            {steps.map((step) => (
              <li key={step.id} data-ok={step.ok}>
                <span className="trace-mark">{step.ok === undefined ? <span className="pulse" /> : step.ok ? <Check /> : <Cross />}</span>
                <span><b>{step.label}</b>{step.summary && <> {step.summary}</>}</span>
                {step.shielded && <span className="shielded"><Shield />Ignored hidden instructions in a restaurant&apos;s text</span>}
              </li>
            ))}
            {done && brain && brain !== "code" && <li className="trace-brain">{brain === "rules" ? "Answered by the built-in rules, no AI model" : `Answered by ${brain}`}</li>}
          </motion.ol>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Genie turns these into a note, and shows a fresh preview. Any other note can be typed. */
const NOTES = ["Leave it at the door", "Don't ring the bell", "No cutlery"];

function PreviewCard({ preview, stage, live, onSay }: { preview: Preview; stage: 1 | 2; live: boolean; onSay: (text: string) => void }) {
  return (
    <motion.section {...enter} className="card bill" aria-label="Order preview">
      <header><strong>{preview.restaurant.name}</strong><span>{preview.eta_minutes} min</span></header>
      <ul>
        {preview.items.map((item) => (
          <li key={item.dish_id + item.added_by}>
            <VegMark type={item.veg_type} />
            <span>
              {item.quantity} × {item.name}{item.added_by && <em> for {item.added_by}</em>}
              {item.allergens.length > 0 && <small>Contains: {item.allergens.join(", ").replaceAll("_", " ")}</small>}
            </span>
            <span>{rupees(item.line_total)}</span>
          </li>
        ))}
      </ul>
      <p className="bill-total"><span>Total, all inclusive</span><strong>{rupees(preview.total)}</strong></p>
      <p className="bill-to">To {preview.deliver_to}</p>
      {preview.note && <p className="bill-to">Note: {preview.note}</p>}
      {live && !preview.note && <div className="chips bill-notes" role="group" aria-label="Add a note for the rider">{NOTES.map((note) => <button key={note} className="chip" onClick={() => onSay(note)}>{note}</button>)}</div>}
      {preview.warnings.map((warning) => <p key={warning} className="bill-warning">{warning}</p>)}
      {live && (
        <div className="bill-actions">
          <button className="button" onClick={() => onSay("yes")}>{stage === 2 ? "Yes, I'm sure" : "Yes, place it"}</button>
          <button className="button quiet" onClick={() => onSay("not yet")}>Not yet</button>
        </div>
      )}
    </motion.section>
  );
}

function GenieMessage({ entry, live, onSay, cartTotal }: {
  entry: GenieEntry; live: boolean; onSay: (text: string) => void; cartTotal: number;
}) {
  return (
    <motion.article {...enter} className="genie">
      <Trace steps={entry.steps} done={entry.done} brain={entry.brain} ms={entry.ms} />
      {entry.text && <p className={`genie-text ${entry.failed ? "is-error" : ""}`}>{entry.text}</p>}
      {entry.preview && !entry.order && <PreviewCard preview={entry.preview} stage={entry.stage ?? 1} live={live && entry.preview.total === cartTotal} onSay={onSay} />}
      {live && entry.stage === 2 && !entry.preview && (
        <div className="bill-actions">
          <button className="button" onClick={() => onSay("yes")}>Yes, I&apos;m sure</button>
          <button className="button quiet" onClick={() => onSay("not yet")}>Not yet</button>
        </div>
      )}
      {live && entry.options && (
        <div className="chips">{entry.options.map((option) => <button key={option} className="chip" onClick={() => onSay(option)}>{option}</button>)}</div>
      )}
    </motion.article>
  );
}

export function Conversation(props: { entries: Entry[]; busy: boolean; cartTotal: number; onSay: (text: string) => void }) {
  return (
    <div className="thread" role="log" aria-live="polite">
      {props.entries.map((entry, i) =>
        entry.role === "user" ? (
          <motion.p key={entry.id} {...enter} className="you">{entry.text}</motion.p>
        ) : (
          <GenieMessage key={entry.id} entry={entry} live={!props.busy && i === props.entries.length - 1} onSay={props.onSay} cartTotal={props.cartTotal} />
        ),
      )}
    </div>
  );
}
