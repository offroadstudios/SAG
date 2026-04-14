const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(path.join(__dirname, 'sa_gardens.db'));

// Enable WAL mode for better performance
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// --- Schema ---
db.exec(`
  CREATE TABLE IF NOT EXISTS blocks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    total_plots INTEGER NOT NULL DEFAULT 0,
    description TEXT
  );

  CREATE TABLE IF NOT EXISTS plots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    block_id INTEGER NOT NULL,
    plot_number TEXT NOT NULL UNIQUE,
    size_marla REAL NOT NULL,
    type TEXT NOT NULL DEFAULT 'Residential',
    price REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'Available',
    FOREIGN KEY (block_id) REFERENCES blocks(id)
  );

  CREATE TABLE IF NOT EXISTS buyers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    cnic TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL,
    email TEXT,
    address TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plot_id INTEGER NOT NULL UNIQUE,
    buyer_id INTEGER NOT NULL,
    sale_date TEXT NOT NULL,
    total_price REAL NOT NULL,
    down_payment REAL NOT NULL DEFAULT 0,
    installment_months INTEGER NOT NULL DEFAULT 1,
    monthly_installment REAL NOT NULL DEFAULT 0,
    notes TEXT,
    FOREIGN KEY (plot_id) REFERENCES plots(id),
    FOREIGN KEY (buyer_id) REFERENCES buyers(id)
  );

  CREATE TABLE IF NOT EXISTS installments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER NOT NULL,
    installment_no INTEGER NOT NULL,
    due_date TEXT NOT NULL,
    amount REAL NOT NULL,
    paid_amount REAL NOT NULL DEFAULT 0,
    paid_date TEXT,
    status TEXT NOT NULL DEFAULT 'Pending',
    FOREIGN KEY (sale_id) REFERENCES sales(id)
  );
`);

module.exports = db;
