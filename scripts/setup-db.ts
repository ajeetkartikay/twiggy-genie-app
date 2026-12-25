/** Creates tables and seeds the dataset. Runs before every Vercel build and on demand. */
import { connect, setupDatabase } from "../src/db";

const db = await connect();
await setupDatabase(db);
const [counts] = await db.query(
  "SELECT (SELECT count(*) FROM restaurants)::int AS restaurants, (SELECT count(*) FROM dishes)::int AS dishes",
);
console.log(`Database ready: ${counts.restaurants} restaurants, ${counts.dishes} dishes.`);
process.exit(0);
