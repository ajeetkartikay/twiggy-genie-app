import { photoFor } from "./photos";

/** The small round photo beside a dish in a list. */
export function DishPhoto({ name, size = 72 }: { name: string; size?: number }) {
  const photo = photoFor(name);
  return <span className="dish-photo" style={{ width: size, height: size }}>{photo && <img src={photo.small} alt="" width={size} height={size} loading="lazy" decoding="async" />}</span>;
}
