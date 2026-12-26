"use client";
/** What a friend sees after opening a group link: a name, their allergies, and the menu. */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { CartItem } from "@/commerce/cart";
import { ALLERGENS, dietAllows, type Diet } from "@/commerce/guardrails";
import { api, rupees } from "./api";
import { VegMark } from "./icons";
import { DishPhoto } from "./food/DishPhoto";
import { useSky } from "./sky";
import { photoFor } from "./food/photos";
import { Backdrop } from "./stage/Backdrop";
import { lookFor } from "./stage/looks";
import { Stage3D } from "./stage/Stage3D";

interface MenuDish { id: string; name: string; price: number; veg_type: "veg" | "egg" | "nonveg"; jain_friendly: boolean; allergens: string[]; spice_level: number; rating: number }
interface Group { host: string; city: string; cart: { items: CartItem[]; total: number; restaurant: { id: string; name: string; cuisine: string } | null }; menu: MenuDish[] }

export function GroupOrder({ code }: { code: string }) {
  useSky();
  const [group, setGroup] = useState<Group | null>(null);
  const [problem, setProblem] = useState("");
  const [note, setNote] = useState("");
  const [name, setName] = useState("");
  const [diet, setDiet] = useState<Diet>("nonveg");
  const [allergens, setAllergens] = useState<string[]>([]);

  const load = useCallback(() => api<Group>(`/api/group/${code}`).then(setGroup, (error) => setProblem(error.message)), [code]);
  useEffect(() => {
    void load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [load]);

  const change = async (dish: MenuDish, quantity: number) => {
    if (!name.trim()) return setNote("Add your name first, so everyone knows whose dish it is.");
    try {
      setGroup(await api<Group>(`/api/group/${code}`, { body: { name: name.trim(), diet, allergens, dish_id: dish.id, quantity } }));
      setNote("");
    } catch (error) {
      setNote((error as Error).message);
    }
  };

  const dishes = useMemo(() => (group?.cart.items ?? []).map((i) => ({ key: i.dish_id + i.added_by, name: i.name, hot: photoFor(i.name)?.hot ?? false })), [group]);
  const safe = group?.menu.filter((dish) => dietAllows(diet, dish) && !dish.allergens.some((a) => allergens.includes(a))) ?? [];

  const palette = dishes.length ? lookFor(dishes[dishes.length - 1].name).palette : "saffron";

  if (problem) return <main className="group"><h1>{problem}</h1><p><a className="button" href="/">Start your own order</a></p></main>;
  if (!group) return <main className="group" aria-busy="true" />;
  return (
    <main className="group" data-palette={palette}>
      <Backdrop palette={palette} road={false} />
      <div className="group-plate"><Stage3D scene={{ wide: true, vessel: "plate", dishes }} label="The dishes so far" /></div>
      <div className="group-body">
        <h1>Add your dish to {group.host === "Guest" ? "the" : `${group.host}'s`} order</h1>
        {group.cart.restaurant ? <p className="hello-note">From {group.cart.restaurant.name}. {rupees(group.cart.total)} so far, and the host pays.</p> : <p className="hello-note">The host hasn&apos;t picked a restaurant yet. This page updates by itself.</p>}
        <form className="group-me" onSubmit={(e) => e.preventDefault()}>
          <label>Your name<input value={name} maxLength={24} autoComplete="given-name" onChange={(e) => setName(e.target.value)} /></label>
          <label>I eat
            <select value={diet} onChange={(e) => setDiet(e.target.value as Diet)}>
              <option value="nonveg">Everything</option><option value="eggetarian">Veg and egg</option><option value="veg">Veg</option><option value="jain">Jain</option>
            </select>
          </label>
        </form>
        <div className="chips" role="group" aria-label="My allergies">
          {ALLERGENS.map((a) => (
            <label key={a} className="chip choice danger"><input type="checkbox" checked={allergens.includes(a)} onChange={() => setAllergens(allergens.includes(a) ? allergens.filter((x) => x !== a) : [...allergens, a])} />No {a.replace("_", " ")}</label>
          ))}
        </div>
        {note && <p className="form-problem" role="alert">{note}</p>}
        <ul className="group-menu">
          {safe.map((dish) => {
            const mine = group.cart.items.find((i) => i.dish_id === dish.id && i.added_by === name.trim())?.quantity ?? 0;
            return (
              <li key={dish.id}>
                <DishPhoto name={dish.name} size={64} />
                <span className="cart-name"><VegMark type={dish.veg_type} /> {dish.name}<em>{rupees(dish.price)}, {dish.rating} stars{dish.spice_level >= 4 ? ", very spicy" : ""}</em></span>
                {mine > 0 ? (
                  <span className="stepper"><button aria-label={`One less ${dish.name}`} onClick={() => change(dish, mine - 1)}>−</button><output>{mine}</output><button aria-label={`One more ${dish.name}`} onClick={() => change(dish, mine + 1)}>+</button></span>
                ) : <button className="button small" onClick={() => change(dish, 1)}>Add</button>}
              </li>
            );
          })}
        </ul>
      </div>
    </main>
  );
}
