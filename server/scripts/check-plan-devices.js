// Reads the plans' device limit (devices_max) from the database, read-only.
// The database link comes from MONGO_URI in server/.env: it is never written in this file or in git.
// Run: cd server; node scripts/check-plan-devices.js
import dotenv from "dotenv";
import mongoose from "mongoose";
import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "..", ".env"), quiet: true });

const uri = process.env.MONGO_URI;
if (!uri) {
    console.error("MONGO_URI is not set in server/.env");
    process.exit(1);
}

await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
try {
    const rows = await mongoose.connection.db
        .collection("planconfigs")
        .find({}, { projection: { key: 1, name: 1, devices_max: 1, is_public: 1, coming_soon: 1 } })
        .sort({ sort: 1 })
        .toArray();

    if (!rows.length) {
        console.log("No plan rows in the database (the first fill runs when the server starts).");
    } else {
        console.log("Plan            devices_max");
        for (const r of rows) {
            const shown = r.devices_max === -1 ? "no limit" : r.devices_max === 0 ? "not included" : r.devices_max;
            console.log(`${(r.name || r.key).padEnd(15)} ${shown}`);
        }
    }
} finally {
    await mongoose.disconnect();
}
