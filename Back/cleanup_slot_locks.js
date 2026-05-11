// MongoDB Script to clean up slot_locks collection with null values
// Run with: mongosh "mongodb+srv://ramji:Ramji23112005@cluster0.ln4g5.mongodb.net/ticpin?retryWrites=true&w=majority" < cleanup_slot_locks.js

console.log("=== CLEANING UP SLOT LOCKS COLLECTION ===\n");

// 1. Delete documents with null values that cause duplicate key errors
console.log("Deleting documents with null dining_id, date, or time_slot...");
const deleteResult = db.slot_locks.deleteMany({
  $or: [
    { dining_id: null },
    { time_slot: null },
    { play_id: null },
    { slot: null }
  ]
});
console.log(`✅ Deleted ${deleteResult.deletedCount} documents with null values\n`);

// 2. Drop all existing indexes to recreate them properly
console.log("Dropping all old indexes...");
try {
  db.slot_locks.dropIndexes();
  console.log("✅ All old indexes dropped\n");
} catch (e) {
  console.log("ℹ️ No indexes to drop: " + e.message + "\n");
}

// 3. Create UNIQUE index for play slots with partialFilterExpression
console.log("Creating UNIQUE index on (play_id, date, slot, court_name) for play...");
db.slot_locks.createIndex(
  { play_id: 1, date: 1, slot: 1, court_name: 1 },
  { unique: true, partialFilterExpression: { type: "play" } }
);
console.log("✅ Play UNIQUE index created\n");

// 4. Create UNIQUE index for dining slots with partialFilterExpression
console.log("Creating UNIQUE index on (dining_id, date, time_slot) for dining...");
db.slot_locks.createIndex(
  { dining_id: 1, date: 1, time_slot: 1 },
  { unique: true, partialFilterExpression: { type: "dining" } }
);
console.log("✅ Dining UNIQUE index created\n");

// 5. Create TTL index for auto-cleanup
console.log("Creating TTL index on expires_at...");
db.slot_locks.createIndex(
  { expires_at: 1 },
  { expireAfterSeconds: 0 }
);
console.log("✅ TTL index created\n");

// 6. Create index for efficient lock_key lookups
console.log("Creating index on lock_key...");
db.slot_locks.createIndex(
  { lock_key: 1, type: 1 }
);
console.log("✅ lock_key index created\n");

// 7. Create index for reference_id lookups
console.log("Creating index on reference_id...");
db.slot_locks.createIndex(
  { reference_id: 1, type: 1 }
);
console.log("✅ reference_id index created\n");

// 8. List all indexes
console.log("=== FINAL INDEXES ===");
const indexes = db.slot_locks.getIndexes();
indexes.forEach((idx, i) => {
  const keys = Object.keys(idx.key).map(k => k + ": " + idx.key[k]).join(", ");
  console.log((i + 1) + ". " + keys +
    (idx.unique ? " [UNIQUE]" : "") +
    (idx.expireAfterSeconds ? " [TTL: " + idx.expireAfterSeconds + "s]" : ""));
});

console.log("\n✅ Cleanup complete!");
