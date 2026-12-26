/** How each dish is staged: its big word, its colours, what it is served in, how tall it stands, and what flies around it. */
export type PaletteName = "saffron" | "leaf" | "chilli" | "teal" | "rose" | "cream";
export interface Look { word: string; palette: PaletteName; vessel: "plate" | "bowl"; height: number; bits: BitName[] }

/** Small cut-outs, with how plump each one is. */
export const BITS = { coriander: 0.1, anise: 0.4, cardamom: 0.8, chilli: 0.6, driedchilli: 0.5, cinnamon: 0.7, leaf: 0.06, curryleaf: 0.06, lemon: 0.14, tomato: 0.16, onion: 0.7, pistachio: 0.8, chocolate: 0.14 } as const;
export type BitName = keyof typeof BITS;

const LOOKS: Record<string, Look> = {
  "Hyderabadi Chicken Biryani": { word: "Biryani", palette: "saffron", vessel: "plate", height: 0.3, bits: ["anise", "cardamom", "cinnamon", "coriander"] },
  "Mutton Biryani": { word: "Mutton", palette: "chilli", vessel: "plate", height: 0.3, bits: ["anise", "cardamom", "cinnamon", "coriander"] },
  "Veg Dum Biryani": { word: "Dum Biryani", palette: "leaf", vessel: "plate", height: 0.2, bits: ["cardamom", "coriander", "tomato", "lemon"] },
  "Paneer Biryani": { word: "Paneer", palette: "saffron", vessel: "plate", height: 0.3, bits: ["cardamom", "cinnamon", "coriander", "leaf"] },
  "Egg Biryani": { word: "Egg Biryani", palette: "cream", vessel: "plate", height: 0.22, bits: ["anise", "lemon", "onion", "coriander"] },
  "Masala Dosa": { word: "Dosa", palette: "leaf", vessel: "plate", height: 0.12, bits: ["curryleaf", "driedchilli", "onion", "leaf"] },
  "Mysore Masala Dosa": { word: "Mysore", palette: "chilli", vessel: "plate", height: 0.12, bits: ["curryleaf", "driedchilli", "chilli", "onion"] },
  "Idli Sambar": { word: "Idli", palette: "teal", vessel: "plate", height: 0.2, bits: ["curryleaf", "driedchilli", "tomato", "leaf"] },
  "Medu Vada": { word: "Vada", palette: "leaf", vessel: "plate", height: 0.2, bits: ["curryleaf", "chilli", "leaf", "driedchilli"] },
  "Butter Chicken": { word: "Butter", palette: "saffron", vessel: "bowl", height: 0.08, bits: ["tomato", "coriander", "cardamom", "chilli"] },
  "Chettinad Chicken": { word: "Chettinad", palette: "cream", vessel: "bowl", height: 0.18, bits: ["anise", "driedchilli", "curryleaf", "cinnamon"] },
  "Rogan Josh": { word: "Rogan Josh", palette: "rose", vessel: "bowl", height: 0.12, bits: ["anise", "cinnamon", "cardamom", "driedchilli"] },
  "Paneer Butter Masala": { word: "Paneer", palette: "teal", vessel: "bowl", height: 0.12, bits: ["tomato", "coriander", "cardamom", "chilli"] },
  "Kadai Paneer": { word: "Kadai", palette: "saffron", vessel: "bowl", height: 0.14, bits: ["tomato", "onion", "coriander", "driedchilli"] },
  "Chilli Paneer": { word: "Chilli", palette: "chilli", vessel: "plate", height: 0.3, bits: ["chilli", "driedchilli", "onion", "coriander"] },
  "Paneer Tikka Salad": { word: "Tikka", palette: "leaf", vessel: "plate", height: 0.22, bits: ["onion", "lemon", "tomato", "coriander"] },
  "Pani Puri": { word: "Pani Puri", palette: "teal", vessel: "plate", height: 0.22, bits: ["coriander", "lemon", "chilli", "leaf"] },
  "Pav Bhaji": { word: "Pav Bhaji", palette: "chilli", vessel: "plate", height: 0.18, bits: ["tomato", "onion", "lemon", "coriander"] },
  "Vada Pav": { word: "Vada Pav", palette: "cream", vessel: "plate", height: 0.3, bits: ["chilli", "driedchilli", "coriander", "onion"] },
  "Dabeli": { word: "Dabeli", palette: "rose", vessel: "plate", height: 0.34, bits: ["coriander", "onion", "driedchilli", "chilli"] },
  "Chole Bhature": { word: "Chole", palette: "saffron", vessel: "plate", height: 0.2, bits: ["tomato", "onion", "chilli", "coriander"] },
  "Aloo Paratha": { word: "Paratha", palette: "teal", vessel: "plate", height: 0.1, bits: ["coriander", "chilli", "leaf", "onion"] },
  "Egg Fried Rice": { word: "Egg Rice", palette: "teal", vessel: "plate", height: 0.24, bits: ["chilli", "leaf", "onion", "coriander"] },
  "Schezwan Fried Rice": { word: "Schezwan", palette: "rose", vessel: "plate", height: 0.28, bits: ["driedchilli", "chilli", "onion", "leaf"] },
  "Veg Hakka Noodles": { word: "Hakka", palette: "leaf", vessel: "plate", height: 0.24, bits: ["chilli", "onion", "coriander", "driedchilli"] },
  "Veg Manchurian": { word: "Manchurian", palette: "saffron", vessel: "plate", height: 0.26, bits: ["chilli", "coriander", "onion", "driedchilli"] },
  "Kung Pao Chicken": { word: "Kung Pao", palette: "chilli", vessel: "plate", height: 0.24, bits: ["driedchilli", "coriander", "chilli", "onion"] },
  "Gulab Jamun": { word: "Gulab Jamun", palette: "rose", vessel: "plate", height: 0.3, bits: ["pistachio", "cardamom", "leaf"] },
  "Chocolate Brownie": { word: "Brownie", palette: "cream", vessel: "plate", height: 0.2, bits: ["chocolate"] },
  "Quinoa Salad": { word: "Quinoa", palette: "saffron", vessel: "plate", height: 0.22, bits: ["tomato", "lemon", "leaf"] },
  "Grilled Chicken Bowl": { word: "Grilled", palette: "leaf", vessel: "plate", height: 0.2, bits: ["lemon", "tomato", "chilli", "leaf"] },
  "Prawn Curry": { word: "Prawn", palette: "teal", vessel: "bowl", height: 0.2, bits: ["chilli", "curryleaf", "lemon", "coriander"] },
  "Crab Masala": { word: "Crab", palette: "rose", vessel: "bowl", height: 0.14, bits: ["driedchilli", "lemon", "curryleaf", "coriander"] },
  "Fish Fry": { word: "Fish Fry", palette: "leaf", vessel: "plate", height: 0.2, bits: ["lemon", "curryleaf", "driedchilli", "onion"] },
  "Veg Thali (Coastal)": { word: "Thali", palette: "saffron", vessel: "plate", height: 0.12, bits: ["curryleaf", "driedchilli", "lemon", "leaf"] },
  "Dal Makhani": { word: "Dal", palette: "cream", vessel: "bowl", height: 0.06, bits: ["tomato", "coriander", "cardamom", "driedchilli"] },
  "Rava Upma": { word: "Upma", palette: "rose", vessel: "plate", height: 0.24, bits: ["curryleaf", "driedchilli", "leaf", "chilli"] },
  "Millet Khichdi": { word: "Khichdi", palette: "chilli", vessel: "bowl", height: 0.1, bits: ["coriander", "chilli", "lemon", "leaf"] },
  "Bhel Puri": { word: "Bhel Puri", palette: "teal", vessel: "plate", height: 0.24, bits: ["tomato", "onion", "coriander", "lemon"] },
  "Jeera Rice": { word: "Jeera", palette: "chilli", vessel: "plate", height: 0.24, bits: ["coriander", "cardamom", "cinnamon", "leaf"] },
  "Lemon Rice": { word: "Lemon Rice", palette: "teal", vessel: "plate", height: 0.26, bits: ["lemon", "curryleaf", "driedchilli", "leaf"] },
  "Sprouts Chaat": { word: "Sprouts", palette: "saffron", vessel: "plate", height: 0.22, bits: ["tomato", "lemon", "coriander"] },
  "Fruit Custard": { word: "Custard", palette: "teal", vessel: "bowl", height: 0.14, bits: ["leaf", "cardamom"] },
  "Peanut Chikki": { word: "Chikki", palette: "rose", vessel: "plate", height: 0.12, bits: ["cardamom"] },
  "Chicken Kathi Roll": { word: "Kathi Roll", palette: "saffron", vessel: "plate", height: 0.34, bits: ["onion", "chilli", "coriander", "lemon"] },
  "Rasmalai": { word: "Rasmalai", palette: "teal", vessel: "bowl", height: 0.16, bits: ["pistachio", "cardamom", "leaf"] },
};

/** "Masala Dosa (Large)" is staged like "Masala Dosa". */
export const plain = (name: string) => name.replace(/ \((Regular|Large|Special|Combo)\)$/, "");
export const lookFor = (name: string): Look => LOOKS[plain(name)] ?? LOOKS["Hyderabadi Chicken Biryani"];
export const fileFor = (name: string) => (LOOKS[plain(name)] ? plain(name) : "Hyderabadi Chicken Biryani").toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
export const stagedDishes = Object.keys(LOOKS);
