"use client";
/** The live cart, floating under the plate. */
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import type { CartItem, CartView } from "@/commerce/cart";
import { api, rupees } from "./api";
import { People, VegMark } from "./icons";

export function CartPanel({ cart, onChange, onReview, busy }: { cart: CartView; onChange: (cart: CartView) => void; onReview: () => void; busy: boolean }) {
  const [note, setNote] = useState("");
  const link = cart.share_code ? `${location.origin}/g/${cart.share_code}` : null;

  const change = async (item: CartItem, quantity: number) => {
    try {
      onChange(await api<CartView>("/api/cart", { method: "PATCH", body: { dish_id: item.dish_id, quantity, added_by: item.added_by } }));
      setNote("");
    } catch (error) {
      setNote((error as Error).message);
    }
  };

  const invite = async () => {
    try {
      const code = cart.share_code ?? (await api<{ share_code: string }>("/api/cart/share", { method: "POST" })).share_code;
      onChange({ ...cart, share_code: code });
      const url = `${location.origin}/g/${code}`;
      // Phones get the share sheet. Everything else gets the clipboard.
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "Add your dish to our Twiggy order", url });
      else await navigator.clipboard.writeText(url);
      setNote("Link ready to paste. Dishes your friends add will drop in here.");
    } catch (error) {
      if ((error as Error).name !== "AbortError") setNote("Copy the link below to share it.");
    }
  };

  return (
    <AnimatePresence>
      {cart.items.length > 0 && (
        <motion.section
          className="card cart" aria-label="Your cart"
          initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }}
          transition={{ type: "spring", stiffness: 240, damping: 28 }}
        >
          <header><strong>{cart.restaurant?.name}</strong><span>{cart.eta_minutes} min</span></header>
          <ul>
            <AnimatePresence initial={false}>
              {cart.items.map((item) => (
                <motion.li
                  key={item.dish_id + item.added_by} layout
                  initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }}
                >
                  <VegMark type={item.veg_type} />
                  <span className="cart-name">{item.name}{item.added_by && <em>{item.added_by}</em>}</span>
                  <span className="stepper">
                    <button aria-label={`One less ${item.name}`} disabled={busy} onClick={() => change(item, item.quantity - 1)}>−</button>
                    <output>{item.quantity}</output>
                    <button aria-label={`One more ${item.name}`} disabled={busy} onClick={() => change(item, item.quantity + 1)}>+</button>
                  </span>
                  <span className="cart-price">{rupees(item.line_total)}</span>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
          <footer>
            <button className="link" onClick={invite}><People />{link ? "Copy the group link" : "Order with friends"}</button>
            <button className="button" disabled={busy} onClick={onReview}>Review {rupees(cart.total)}</button>
          </footer>
          {note && <p className="cart-note" role="status">{note}</p>}
          {link && <input className="cart-link" readOnly value={link} aria-label="Group order link" onFocus={(e) => e.target.select()} />}
        </motion.section>
      )}
    </AnimatePresence>
  );
}
