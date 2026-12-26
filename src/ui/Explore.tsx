"use client";
/** Browsing, for people who would rather look than talk: kitchens nearby, their menus and their reviews. */
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { CartView } from "@/commerce/cart";
import type { getMenu, searchRestaurants } from "@/commerce/catalog";
import type { RestaurantReviews } from "@/commerce/reviews";
import type { User } from "@/commerce/users";
import { api, ApiError, rupees } from "./api";
import { DishPhoto } from "./food/DishPhoto";
import { Heart, Star, VegMark } from "./icons";

type Results = Awaited<ReturnType<typeof searchRestaurants>>;
type Kitchen = Results["restaurants"][number];
type Menu = Awaited<ReturnType<typeof getMenu>>;
type MenuDish = Menu["dishes"][number];

const CUISINES = [
  ["Biryani", "Hyderabadi Chicken Biryani"], ["South Indian", "Masala Dosa"], ["North Indian", "Butter Chicken"], ["Street Food", "Pani Puri"],
  ["Chinese", "Veg Hakka Noodles"], ["Seafood", "Prawn Curry"], ["Healthy", "Quinoa Salad"], ["Desserts", "Gulab Jamun"],
];
const FILTERS = [
  { label: "Rating 4+", query: "min_rating=4" }, { label: "Under 30 min", query: "max_eta_minutes=30" }, { label: "Dishes under ₹200", query: "max_price=200" }, { label: "Veg dishes", query: "veg_only=true" },
];
const ago = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });

function Like({ on, name, onClick }: { on: boolean; name: string; onClick: () => void }) {
  return <motion.button whileTap={{ scale: 0.8 }} className="like" aria-pressed={on} aria-label={`${name} in your favourites`} onClick={onClick}><Heart /></motion.button>;
}

const facts = (kitchen: { rating: number; distance_km: number }, minutes?: number) =>
  <span className="facts"><span className="score"><Star />{kitchen.rating.toFixed(1)}</span>{minutes !== undefined && <span>{minutes} min</span>}<span>{kitchen.distance_km} km</span></span>;

function KitchenRow({ kitchen, liked, onOpen, onLike }: { kitchen: Kitchen; liked: boolean; onOpen: () => void; onLike: () => void }) {
  const names = [...new Set(kitchen.matching_dishes.map((dish) => dish.name.replace(/ \((Regular|Large|Special|Combo)\)$/, "")))];
  return (
    <motion.li layout initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} data-closed={!kitchen.is_open}>
      <button className="kitchen" onClick={onOpen}>
        <span className="kitchen-photos">{names.slice(0, 2).map((name) => <DishPhoto key={name} name={name} size={104} />)}</span>
        <span className="kitchen-words">
          <strong>{kitchen.name}</strong>
          {facts(kitchen, Math.min(...kitchen.matching_dishes.map((dish) => dish.eta_minutes)))}
          <span className="soft">{kitchen.is_open ? names.slice(0, 3).join(", ") : "Closed right now"}</span>
        </span>
      </button>
      <Like on={liked} name={kitchen.name} onClick={onLike} />
    </motion.li>
  );
}

function KitchenPage({ id, cart, liked, onLike, onCart, onBack }: { id: string; cart: CartView; liked: boolean; onLike: () => void; onCart: (cart: CartView) => void; onBack: () => void }) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [said, setSaid] = useState<RestaurantReviews | null>(null);
  const [problem, setProblem] = useState("");
  const [replace, setReplace] = useState<MenuDish | null>(null); // a dish that needs a new cart

  useEffect(() => {
    api<Menu>(`/api/restaurants/${id}/menu`).then(setMenu, (error) => setProblem(error.message));
    api<RestaurantReviews>(`/api/restaurants/${id}/reviews`).then(setSaid, () => undefined);
  }, [id]);

  const change = async (dish: MenuDish, quantity: number, newCart = false) => {
    setProblem("");
    setReplace(null);
    try {
      const inCart = cart.items.some((item) => item.dish_id === dish.id && !item.added_by);
      onCart(inCart
        ? await api<CartView>("/api/cart", { method: "PATCH", body: { dish_id: dish.id, quantity } })
        : await api<CartView>("/api/cart", { body: { dish_id: dish.id, quantity, replace_cart: newCart } }));
    } catch (error) {
      if (error instanceof ApiError && error.code === "different_restaurant") setReplace(dish);
      else setProblem((error as Error).message);
    }
  };

  if (!menu) return <p className="soft">{problem || "Opening the menu"}</p>;
  const { restaurant } = menu;
  return (
    <div className="kitchen-page">
      <button className="link" onClick={onBack}>All kitchens</button>
      <header>
        <div>
          <h2>{restaurant.name}</h2>
          {facts(restaurant)}
          <p className="soft">{restaurant.is_open ? restaurant.description : "Closed right now, so you can look but not order."}</p>
        </div>
        <Like on={liked} name={restaurant.name} onClick={onLike} />
      </header>
      {said && said.count > 0 && (
        <section className="said">
          <h3>What Twiggy diners say <span className="score"><Star />{said.average?.toFixed(1)}</span></h3>
          <ul>
            {said.reviews.map((review) => (
              <li key={review.created_at}>
                <strong>{review.name}, {review.food} out of 5</strong>
                {review.comment && <p>{review.comment}</p>}
                <span className="soft">{[...review.tags, `${review.dishes}, ${ago.format(new Date(review.created_at))}`].join(". ")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {replace && (
        <p className="swap-cart" role="alert">
          Your cart is from {cart.restaurant?.name}. Start a new one with {replace.name}?
          <button className="button small" onClick={() => change(replace, 1, true)}>Start a new cart</button>
          <button className="button small quiet" onClick={() => setReplace(null)}>Keep my cart</button>
        </p>
      )}
      {problem && <p className="form-problem" role="alert">{problem}</p>}
      <ul className="menu">
        {[...menu.dishes].sort((a, b) => Number(b.safe_for_you) - Number(a.safe_for_you)).map((dish) => {
          const count = cart.items.find((item) => item.dish_id === dish.id && !item.added_by)?.quantity ?? 0;
          return (
            <li key={dish.id} data-off={!dish.safe_for_you}>
              <DishPhoto name={dish.name} size={84} />
              <div>
                <strong>{dish.name}</strong>
                <span className="facts"><VegMark type={dish.veg_type} /><span>{rupees(dish.price)}</span><span className="score"><Star />{dish.rating.toFixed(1)}</span>{dish.spice_level >= 4 && <span>Very spicy</span>}</span>
                {!dish.safe_for_you && <span className="blocked">Not for you: {dish.blocked_reason}</span>}
              </div>
              {dish.safe_for_you && menu.deliverable && (count > 0 ? (
                <span className="stepper"><button aria-label={`One less ${dish.name}`} onClick={() => change(dish, count - 1)}>−</button><output>{count}</output><button aria-label={`One more ${dish.name}`} onClick={() => change(dish, count + 1)}>+</button></span>
              ) : <button className="button small" aria-label={`Add ${dish.name}`} onClick={() => change(dish, 1)}>Add</button>)}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function Explore({ user, cart, onCart, onReview, onClose }: { user: User; cart: CartView; onCart: (cart: CartView) => void; onReview: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [words, setWords] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [filters, setFilters] = useState<string[]>([]);
  const [onlyLiked, setOnlyLiked] = useState(false);
  const [found, setFound] = useState<Results | null>(null);
  const [liked, setLiked] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
    api<{ favourites: string[] }>("/api/favourites").then((r) => setLiked(r.favourites), () => undefined);
  }, []);
  useEffect(() => { dialog.current?.scrollTo({ top: 0 }); }, [open]);

  useEffect(() => {
    let old = false; // a slow answer to an earlier search must not replace a newer one
    const timer = setTimeout(async () => {
      const search = new URLSearchParams(filters.join("&"));
      search.set("limit", "20");
      search.set("include_closed", "true");
      if (!search.has("max_price")) search.set("max_price", "100000"); // browsing shows everything, not only what fits the usual budget
      if (words.trim()) search.set("query", words.trim());
      if (cuisine) search.set("cuisine", cuisine);
      try {
        const results = await api<Results>(`/api/restaurants?${search}`);
        if (!old) { setFound(results); setProblem(""); }
      } catch (error) {
        if (!old) setProblem((error as Error).message);
      }
    }, words ? 250 : 0);
    return () => { old = true; clearTimeout(timer); };
  }, [words, cuisine, filters]);

  const like = async (id: string) => {
    const now = !liked.includes(id);
    setLiked(now ? [id, ...liked] : liked.filter((other) => other !== id)); // shown at once, corrected if the server disagrees
    try { setLiked((await api<{ favourites: string[] }>("/api/favourites", { method: "PUT", body: { restaurant_id: id, liked: now } })).favourites); } catch { setLiked(liked); }
  };

  const kitchens = (found?.restaurants ?? []).filter((kitchen) => !onlyLiked || liked.includes(kitchen.id)).sort((a, b) => Number(b.is_open) - Number(a.is_open));

  return (
    <dialog ref={dialog} className="explore" onClose={onClose} aria-label="Browse kitchens">
      <div className="explore-body">
        <div className="explore-top">
          <h2>{open ? "" : `Kitchens near ${user.address.split(", ").slice(-2)[0]}`}</h2>
          <button className="link" onClick={() => dialog.current?.close()}>Back to Genie</button>
        </div>
        {open ? (
          <KitchenPage key={open} id={open} cart={cart} liked={liked.includes(open)} onLike={() => like(open)} onCart={onCart} onBack={() => setOpen(null)} />
        ) : (
          <>
            <input className="explore-search" type="search" value={words} maxLength={60} placeholder="Search a dish or a kitchen" aria-label="Search a dish or a kitchen" onChange={(e) => setWords(e.target.value)} />
            <div className="cuisines" role="group" aria-label="Cuisine">
              {CUISINES.map(([name, dish]) => (
                <button key={name} aria-pressed={cuisine === name} onClick={() => setCuisine(cuisine === name ? "" : name)}><DishPhoto name={dish} size={92} /><span>{name}</span></button>
              ))}
            </div>
            <div className="chips" role="group" aria-label="Filters">
              {FILTERS.map(({ label, query }) => (
                <button key={query} className="chip" aria-pressed={filters.includes(query)} onClick={() => setFilters(filters.includes(query) ? filters.filter((f) => f !== query) : [...filters, query])}>{label}</button>
              ))}
              <button className="chip" aria-pressed={onlyLiked} onClick={() => setOnlyLiked(!onlyLiked)}>Favourites</button>
            </div>
            {problem && <p className="form-problem" role="alert">{problem}</p>}
            {found && !found.exact_match && kitchens.length > 0 && <p className="soft">No exact match. These come closest.</p>}
            {found && kitchens.length === 0 && (
              <p className="nothing">{onlyLiked && liked.length === 0 ? "Tap the heart on a kitchen to keep it here." : found.hidden_for_safety[0] ? `${found.hidden_for_safety[0].name} ${found.hidden_for_safety[0].reason}, so it isn't shown to you.` : "Nothing matches. Try fewer filters."}</p>
            )}
            <ul className="kitchens"><AnimatePresence mode="popLayout" initial={false}>
              {kitchens.map((kitchen) => <KitchenRow key={kitchen.id} kitchen={kitchen} liked={liked.includes(kitchen.id)} onOpen={() => setOpen(kitchen.id)} onLike={() => like(kitchen.id)} />)}
            </AnimatePresence></ul>
          </>
        )}
      </div>
      <AnimatePresence>
        {cart.items.length > 0 && (
          <motion.div className="explore-cart" initial={{ y: 90 }} animate={{ y: 0 }} exit={{ y: 120 }}>
            <span><strong>{cart.item_count} {cart.item_count === 1 ? "dish" : "dishes"}, {rupees(cart.total)}</strong> from {cart.restaurant?.name}</span>
            <button className="button" onClick={onReview}>Review order</button>
          </motion.div>
        )}
      </AnimatePresence>
    </dialog>
  );
}
