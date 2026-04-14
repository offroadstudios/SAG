const express = require('express');
const path = require('path');
const db = require('./db');

const app = express();
const PORT = 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// ============ DASHBOARD ============
app.get('/', (req, res) => {
  const totalPlots = db.prepare('SELECT COUNT(*) as c FROM plots').get().c;
  const soldPlots = db.prepare("SELECT COUNT(*) as c FROM plots WHERE status='Sold'").get().c;
  const availablePlots = db.prepare("SELECT COUNT(*) as c FROM plots WHERE status='Available'").get().c;
  const totalBuyers = db.prepare('SELECT COUNT(*) as c FROM buyers').get().c;
  const totalRevenue = db.prepare('SELECT COALESCE(SUM(total_price),0) as s FROM sales').get().s;
  const totalCollected = db.prepare("SELECT COALESCE(SUM(paid_amount),0) as s FROM installments WHERE status='Paid'").get().s;
  const downPayments = db.prepare('SELECT COALESCE(SUM(down_payment),0) as s FROM sales').get().s;
  const totalCollectedAll = totalCollected + downPayments;
  const pendingAmount = totalRevenue - totalCollectedAll;
  const overdueCount = db.prepare("SELECT COUNT(*) as c FROM installments WHERE status='Overdue'").get().c;
  const overdueAmount = db.prepare("SELECT COALESCE(SUM(amount - paid_amount),0) as s FROM installments WHERE status='Overdue'").get().s;

  const recentSales = db.prepare(`
    SELECT s.*, p.plot_number, p.size_marla, b.name as buyer_name
    FROM sales s
    JOIN plots p ON s.plot_id = p.id
    JOIN buyers b ON s.buyer_id = b.id
    ORDER BY s.sale_date DESC LIMIT 5
  `).all();

  const blockStats = db.prepare(`
    SELECT bl.name,
      COUNT(p.id) as total,
      SUM(CASE WHEN p.status='Sold' THEN 1 ELSE 0 END) as sold,
      SUM(CASE WHEN p.status='Available' THEN 1 ELSE 0 END) as available
    FROM blocks bl
    LEFT JOIN plots p ON p.block_id = bl.id
    GROUP BY bl.id
  `).all();

  res.render('dashboard', {
    totalPlots, soldPlots, availablePlots, totalBuyers,
    totalRevenue, totalCollectedAll, pendingAmount,
    overdueCount, overdueAmount, recentSales, blockStats,
    page: 'dashboard'
  });
});

// ============ BLOCKS ============
app.get('/blocks', (req, res) => {
  const blocks = db.prepare(`
    SELECT bl.*,
      COUNT(p.id) as plot_count,
      SUM(CASE WHEN p.status='Sold' THEN 1 ELSE 0 END) as sold_count,
      SUM(CASE WHEN p.status='Available' THEN 1 ELSE 0 END) as available_count
    FROM blocks bl
    LEFT JOIN plots p ON p.block_id = bl.id
    GROUP BY bl.id
  `).all();
  res.render('blocks', { blocks, page: 'blocks' });
});

// ============ PLOTS ============
app.get('/plots', (req, res) => {
  const { block, status, search } = req.query;
  let query = `
    SELECT p.*, bl.name as block_name
    FROM plots p
    JOIN blocks bl ON p.block_id = bl.id
    WHERE 1=1
  `;
  const params = [];
  if (block) { query += ' AND p.block_id = ?'; params.push(block); }
  if (status) { query += ' AND p.status = ?'; params.push(status); }
  if (search) { query += ' AND p.plot_number LIKE ?'; params.push(`%${search}%`); }
  query += ' ORDER BY p.plot_number';

  const plots = db.prepare(query).all(...params);
  const blocks = db.prepare('SELECT * FROM blocks').all();
  res.render('plots', { plots, blocks, filters: { block, status, search }, page: 'plots' });
});

app.get('/plots/:id', (req, res) => {
  const plot = db.prepare(`
    SELECT p.*, bl.name as block_name
    FROM plots p JOIN blocks bl ON p.block_id = bl.id
    WHERE p.id = ?
  `).get(req.params.id);
  if (!plot) return res.status(404).send('Plot not found');

  let sale = null, installments = [];
  if (plot.status === 'Sold') {
    sale = db.prepare(`
      SELECT s.*, b.name as buyer_name, b.cnic, b.phone, b.email
      FROM sales s JOIN buyers b ON s.buyer_id = b.id
      WHERE s.plot_id = ?
    `).get(plot.id);
    if (sale) {
      installments = db.prepare('SELECT * FROM installments WHERE sale_id = ? ORDER BY installment_no').all(sale.id);
    }
  }
  res.render('plot-detail', { plot, sale, installments, page: 'plots' });
});

// ============ BUYERS ============
app.get('/buyers', (req, res) => {
  const { search } = req.query;
  let query = `
    SELECT b.*, COUNT(s.id) as total_purchases,
      COALESCE(SUM(s.total_price), 0) as total_invested
    FROM buyers b
    LEFT JOIN sales s ON s.buyer_id = b.id
  `;
  const params = [];
  if (search) {
    query += ' WHERE b.name LIKE ? OR b.cnic LIKE ? OR b.phone LIKE ?';
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  query += ' GROUP BY b.id ORDER BY b.name';
  const buyers = db.prepare(query).all(...params);
  res.render('buyers', { buyers, search, page: 'buyers' });
});

app.get('/buyers/:id', (req, res) => {
  const buyer = db.prepare('SELECT * FROM buyers WHERE id = ?').get(req.params.id);
  if (!buyer) return res.status(404).send('Buyer not found');

  const sales = db.prepare(`
    SELECT s.*, p.plot_number, p.size_marla, bl.name as block_name
    FROM sales s
    JOIN plots p ON s.plot_id = p.id
    JOIN blocks bl ON p.block_id = bl.id
    WHERE s.buyer_id = ?
  `).all(buyer.id);

  for (const sale of sales) {
    sale.installments = db.prepare('SELECT * FROM installments WHERE sale_id = ? ORDER BY installment_no').all(sale.id);
    sale.paidCount = sale.installments.filter(i => i.status === 'Paid').length;
    sale.totalPaid = sale.installments.reduce((s, i) => s + i.paid_amount, 0) + sale.down_payment;
  }

  res.render('buyer-detail', { buyer, sales, page: 'buyers' });
});

// ============ SALES ============
app.get('/sales', (req, res) => {
  const sales = db.prepare(`
    SELECT s.*, p.plot_number, p.size_marla, bl.name as block_name, b.name as buyer_name
    FROM sales s
    JOIN plots p ON s.plot_id = p.id
    JOIN blocks bl ON p.block_id = bl.id
    JOIN buyers b ON s.buyer_id = b.id
    ORDER BY s.sale_date DESC
  `).all();

  for (const sale of sales) {
    const inst = db.prepare(`
      SELECT
        COALESCE(SUM(paid_amount),0) as paid,
        COUNT(CASE WHEN status='Overdue' THEN 1 END) as overdue_count
      FROM installments WHERE sale_id = ?
    `).get(sale.id);
    sale.totalPaid = inst.paid + sale.down_payment;
    sale.overdueCount = inst.overdue_count;
    sale.remaining = sale.total_price - sale.totalPaid;
  }
  res.render('sales', { sales, page: 'sales' });
});

// ============ INSTALLMENTS ============
app.get('/installments', (req, res) => {
  const { status, search } = req.query;
  let query = `
    SELECT i.*, s.id as sale_id, p.plot_number, b.name as buyer_name, b.phone
    FROM installments i
    JOIN sales s ON i.sale_id = s.id
    JOIN plots p ON s.plot_id = p.id
    JOIN buyers b ON s.buyer_id = b.id
    WHERE 1=1
  `;
  const params = [];
  if (status) { query += ' AND i.status = ?'; params.push(status); }
  if (search) { query += ' AND (p.plot_number LIKE ? OR b.name LIKE ?)'; params.push(`%${search}%`, `%${search}%`); }
  query += ' ORDER BY i.due_date DESC LIMIT 200';

  const installments = db.prepare(query).all(...params);

  const summary = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status='Paid' THEN 1 ELSE 0 END) as paid,
      SUM(CASE WHEN status='Pending' THEN 1 ELSE 0 END) as pending,
      SUM(CASE WHEN status='Overdue' THEN 1 ELSE 0 END) as overdue,
      COALESCE(SUM(CASE WHEN status='Paid' THEN paid_amount ELSE 0 END),0) as paid_amount,
      COALESCE(SUM(CASE WHEN status='Overdue' THEN amount - paid_amount ELSE 0 END),0) as overdue_amount
    FROM installments
  `).get();

  res.render('installments', { installments, summary, filters: { status, search }, page: 'installments' });
});

// ============ MARK INSTALLMENT PAID ============
app.post('/installments/:id/pay', (req, res) => {
  const inst = db.prepare('SELECT * FROM installments WHERE id = ?').get(req.params.id);
  if (!inst) return res.status(404).json({ error: 'Not found' });

  const today = new Date().toISOString().split('T')[0];
  db.prepare("UPDATE installments SET status = 'Paid', paid_amount = amount, paid_date = ? WHERE id = ?").run(today, inst.id);
  res.json({ success: true });
});

// ============ SOCIETY MAP ============
app.get('/map', (req, res) => {
  const blocks = db.prepare('SELECT * FROM blocks ORDER BY id').all();
  const plots = db.prepare(`
    SELECT p.*, bl.name as block_name,
      s.buyer_id, s.total_price as sale_price, s.down_payment, s.installment_months, s.sale_date,
      b.name as buyer_name, b.phone as buyer_phone, b.cnic as buyer_cnic
    FROM plots p
    JOIN blocks bl ON p.block_id = bl.id
    LEFT JOIN sales s ON s.plot_id = p.id
    LEFT JOIN buyers b ON s.buyer_id = b.id
    ORDER BY p.block_id, p.plot_number
  `).all();

  // For sold plots, get installment summary
  const soldPlotIds = plots.filter(p => p.status === 'Sold').map(p => p.id);
  const installmentData = {};
  for (const pid of soldPlotIds) {
    const row = db.prepare(`
      SELECT
        COALESCE(SUM(i.paid_amount), 0) as total_paid,
        COUNT(CASE WHEN i.status='Paid' THEN 1 END) as paid_count,
        COUNT(CASE WHEN i.status='Overdue' THEN 1 END) as overdue_count,
        COUNT(*) as total_installments
      FROM installments i
      JOIN sales s ON i.sale_id = s.id
      WHERE s.plot_id = ?
    `).get(pid);
    installmentData[pid] = row;
  }

  // Group plots by block
  const blockMap = {};
  for (const b of blocks) {
    blockMap[b.id] = { ...b, plots: [] };
  }
  for (const p of plots) {
    if (blockMap[p.block_id]) {
      p.instData = installmentData[p.id] || null;
      blockMap[p.block_id].plots.push(p);
    }
  }

  const summary = {
    total: plots.length,
    sold: plots.filter(p => p.status === 'Sold').length,
    available: plots.filter(p => p.status === 'Available').length
  };

  res.render('map', { blocks: Object.values(blockMap), summary, page: 'map' });
});

// ============ REPORTS ============
app.get('/reports', (req, res) => {
  const monthlyCollection = db.prepare(`
    SELECT strftime('%Y-%m', paid_date) as month, SUM(paid_amount) as total
    FROM installments WHERE status='Paid' AND paid_date IS NOT NULL
    GROUP BY month ORDER BY month DESC LIMIT 12
  `).all();

  const blockRevenue = db.prepare(`
    SELECT bl.name, SUM(s.total_price) as revenue, COUNT(s.id) as sales_count
    FROM blocks bl
    JOIN plots p ON p.block_id = bl.id
    JOIN sales s ON s.plot_id = p.id
    GROUP BY bl.id
  `).all();

  const topBuyers = db.prepare(`
    SELECT b.name, b.phone, COUNT(s.id) as purchases, SUM(s.total_price) as total_value
    FROM buyers b JOIN sales s ON s.buyer_id = b.id
    GROUP BY b.id ORDER BY total_value DESC LIMIT 10
  `).all();

  res.render('reports', { monthlyCollection, blockRevenue, topBuyers, page: 'reports' });
});

app.listen(PORT, () => {
  console.log(`\n  SA Gardens Portal running at http://localhost:${PORT}\n`);
});
