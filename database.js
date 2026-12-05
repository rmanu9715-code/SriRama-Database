
const Database = require("better-sqlite3");
const path = require("path");

// Connect to SQLite database
const dbPath = path.join(__dirname, "srirama.db");
const db = new Database(dbPath);

// Enable foreign key relationships
db.pragma("foreign_keys = ON");

// Create all required tables
db.exec(`

  -- 1. Customers Table
  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT,
    notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  -- 2. Rentals Table
  CREATE TABLE IF NOT EXISTS rentals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    issued_date TEXT NOT NULL,
    total_rent REAL DEFAULT 0,
    FOREIGN KEY (customer_id)
      REFERENCES customers(id) ON DELETE CASCADE
  );

  -- 3. Rental Poles Table
  CREATE TABLE IF NOT EXISTS rental_poles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rental_id INTEGER NOT NULL,
    pole_size REAL NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity > 0),
    FOREIGN KEY (rental_id)
      REFERENCES rentals(id) ON DELETE CASCADE
  );

  -- 4. Returns Table
  CREATE TABLE IF NOT EXISTS returns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rental_id INTEGER NOT NULL,
    returned_quantity INTEGER NOT NULL CHECK(returned_quantity > 0),
    return_date TEXT NOT NULL,
    FOREIGN KEY (rental_id)
      REFERENCES rentals(id) ON DELETE CASCADE
  );

  -- 5. Payments Table
  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rental_id INTEGER NOT NULL,
    amount REAL NOT NULL CHECK(amount > 0),
    payment_method TEXT,
    payment_type TEXT DEFAULT 'Payment',
    payment_date TEXT NOT NULL,
    FOREIGN KEY (rental_id)
      REFERENCES rentals(id) ON DELETE CASCADE
  );

`);

// Create indexes for faster database searches
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_rentals_customer
  ON rentals(customer_id);

  CREATE INDEX IF NOT EXISTS idx_poles_rental
  ON rental_poles(rental_id);

  CREATE INDEX IF NOT EXISTS idx_returns_rental
  ON returns(rental_id);

  CREATE INDEX IF NOT EXISTS idx_payments_rental
  ON payments(rental_id);
`);

console.log("==================================");
console.log("Sri Rama SQLite Database Connected!");
console.log("Database:", dbPath);
console.log("All 5 tables created successfully!");
console.log("==================================");

// Export database connection
module.exports = db;
