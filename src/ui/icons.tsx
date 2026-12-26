/** The few icons we use, drawn on one 24px grid with one stroke width. */
const Icon = ({ children, size = 20 }: { children: React.ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);
export const Mic = () => <Icon><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></Icon>;
export const Keyboard = () => <Icon><rect x="3" y="6" width="18" height="12" rx="2.5" /><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8" /></Icon>;
export const Send = () => <Icon><path d="M12 19V5M6 11l6-6 6 6" /></Icon>;
export const Speaker = ({ on }: { on: boolean }) => (
  <Icon><path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z" />{on ? <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}</Icon>
);
export const Shield = () => <Icon size={16}><path d="M12 3l7 3v5.5c0 4.3-2.9 7.6-7 9.5-4.1-1.9-7-5.2-7-9.5V6z" /><path d="M9 12l2.2 2.2L15.2 10" /></Icon>;
export const Check = () => <Icon size={16}><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>;
export const Cross = () => <Icon size={16}><path d="M6 6l12 12M18 6L6 18" /></Icon>;
export const Plug = () => <Icon><path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4" /></Icon>;
export const People = () => <Icon><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 19c.4-3.2 2.6-5 5.5-5s5.1 1.8 5.5 5M15.5 5.6a3.2 3.2 0 0 1 0 5.8M17.5 14.4c1.8.7 2.8 2.3 3 4.6" /></Icon>;
export const NewChat = () => <Icon><path d="M20 11.500a7.500 7.500 0 0 1-11 6.600L4 19.500l1.400-4.600A7.500 7.500 0 1 1 13 4.100M18.500 3v6M15.500 6h6" /></Icon>;
export const Search = () => <Icon><circle cx="11" cy="11" r="6.500" /><path d="M16 16l4.500 4.500" /></Icon>;
export const Heart = () => <Icon size={22}><path d="M12 20s-7.500-4.600-7.500-10.200A4.300 4.300 0 0 1 12 7.200a4.300 4.300 0 0 1 7.500 2.600C19.500 15.400 12 20 12 20z" /></Icon>;
export const Star = () => <svg className="star" viewBox="0 0 24 24" aria-hidden><path d="M12 2.800l2.850 5.900 6.450.88-4.700 4.500 1.150 6.420L12 17.400l-5.750 3.100 1.150-6.420-4.700-4.500 6.450-.88z" /></svg>;
export const Person = () => <Icon><circle cx="12" cy="8" r="3.6" /><path d="M5 20c.5-3.8 3.3-6 7-6s6.5 2.2 7 6" /></Icon>;

/** The square mark that Indian food labels carry: green dot for veg, brown triangle for non-veg. */
export function VegMark({ type }: { type: "veg" | "egg" | "nonveg" }) {
  const color = type === "veg" ? "#0b8a3e" : type === "egg" ? "#b98900" : "#a3341b";
  return (
    <svg className="vegmark" width="15" height="15" viewBox="0 0 15 15" role="img" aria-label={type === "veg" ? "Veg" : type === "egg" ? "Contains egg" : "Non-veg"}>
      <rect x="1" y="1" width="13" height="13" rx="2" fill="#fff" stroke={color} strokeWidth="1.6" />
      {type === "nonveg" ? <path d="M7.5 4l3.6 6.400H3.900z" fill={color} /> : <circle cx="7.5" cy="7.5" r="3.2" fill={color} />}
    </svg>
  );
}
