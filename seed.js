const db = require('./db');

function seed() {
  // Check if data already exists
  const count = db.prepare('SELECT COUNT(*) as c FROM blocks').get().c;
  if (count > 0) {
    console.log('Database already seeded. Skipping.');
    return;
  }

  console.log('Seeding SA Gardens database...');

  // --- Blocks ---
  const insertBlock = db.prepare('INSERT INTO blocks (name, total_plots, description) VALUES (?, ?, ?)');
  const blocks = [
    ['Block A - Premium', 50, 'Premium residential block with park-facing plots'],
    ['Block B - Standard', 80, 'Standard residential plots with wide roads'],
    ['Block C - Commercial', 30, 'Commercial area near main boulevard'],
    ['Block D - Executive', 40, 'Executive class residential area'],
    ['Block E - Economy', 100, 'Affordable economy plots for budget buyers'],
  ];
  const blockIds = [];
  for (const b of blocks) {
    const info = insertBlock.run(...b);
    blockIds.push(info.lastInsertRowid);
  }

  // --- Plots ---
  const insertPlot = db.prepare('INSERT INTO plots (block_id, plot_number, size_marla, type, price, status) VALUES (?, ?, ?, ?, ?, ?)');
  const plotTypes = { 0: 'Residential', 1: 'Residential', 2: 'Commercial', 3: 'Residential', 4: 'Residential' };
  const plotSizes = { 0: [5, 7, 10], 1: [3, 5, 7], 2: [4, 8], 3: [10, 14, 20], 4: [3, 5] };
  const basePrices = { 0: 250000, 1: 150000, 2: 400000, 3: 350000, 4: 100000 };
  const blockLetters = ['A', 'B', 'C', 'D', 'E'];
  const plotCounts = [50, 80, 30, 40, 100];

  const allPlotIds = [];

  for (let bi = 0; bi < blockIds.length; bi++) {
    const blockId = blockIds[bi];
    for (let p = 1; p <= plotCounts[bi]; p++) {
      const sizes = plotSizes[bi];
      const size = sizes[p % sizes.length];
      const price = basePrices[bi] * size;
      const plotNum = `${blockLetters[bi]}-${String(p).padStart(3, '0')}`;
      const type = plotTypes[bi];
      const status = 'Available';
      const info = insertPlot.run(blockId, plotNum, size, type, price, status);
      allPlotIds.push({ id: info.lastInsertRowid, blockIdx: bi, plotNum, price, size });
    }
  }

  // --- Buyers (30 dummy buyers) ---
  const insertBuyer = db.prepare('INSERT INTO buyers (name, cnic, phone, email, address) VALUES (?, ?, ?, ?, ?)');
  const buyerNames = [
    'Ahmed Khan', 'Sara Ali', 'Muhammad Usman', 'Fatima Zahra', 'Hassan Raza',
    'Ayesha Siddiqui', 'Bilal Ahmed', 'Zainab Noor', 'Imran Shah', 'Hira Malik',
    'Tariq Mehmood', 'Nadia Bukhari', 'Kamran Yousuf', 'Sana Javed', 'Rizwan Aslam',
    'Amna Khalid', 'Fahad Iqbal', 'Maryam Hassan', 'Waqar Aziz', 'Rabia Tanveer',
    'Shahid Latif', 'Najma Bibi', 'Arslan Gill', 'Saima Perveen', 'Junaid Akram',
    'Lubna Rafiq', 'Adnan Sohail', 'Kiran Shehzad', 'Mohsin Ali', 'Noor Fatima'
  ];
  const buyerIds = [];
  for (let i = 0; i < buyerNames.length; i++) {
    const cnic = `35201-${String(1000000 + i * 137).padStart(7, '0')}-${i % 2 === 0 ? '1' : '2'}`;
    const phone = `03${String(100000000 + i * 98765).padStart(9, '0')}`;
    const email = buyerNames[i].toLowerCase().replace(/\s/g, '.') + '@email.com';
    const address = `House ${10 + i}, Street ${(i % 20) + 1}, Lahore`;
    const info = insertBuyer.run(buyerNames[i], cnic, phone, email, address);
    buyerIds.push(info.lastInsertRowid);
  }

  // --- Sales & Installments (sell ~60 plots) ---
  const insertSale = db.prepare('INSERT INTO sales (plot_id, buyer_id, sale_date, total_price, down_payment, installment_months, monthly_installment, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const updatePlot = db.prepare('UPDATE plots SET status = ? WHERE id = ?');
  const insertInstallment = db.prepare('INSERT INTO installments (sale_id, installment_no, due_date, amount, paid_amount, paid_date, status) VALUES (?, ?, ?, ?, ?, ?, ?)');

  // Pick 60 random plots to sell
  const soldPlotIndices = new Set();
  while (soldPlotIndices.size < 60) {
    soldPlotIndices.add(Math.floor(Math.random() * allPlotIds.length));
  }

  const soldArr = [...soldPlotIndices];
  const months = [12, 24, 36, 48];

  const transaction = db.transaction(() => {
    for (let si = 0; si < soldArr.length; si++) {
      const plot = allPlotIds[soldArr[si]];
      const buyerId = buyerIds[si % buyerIds.length];
      const totalPrice = plot.price;
      const downPayment = Math.round(totalPrice * 0.2);
      const installmentMonths = months[si % months.length];
      const remaining = totalPrice - downPayment;
      const monthlyInstallment = Math.round(remaining / installmentMonths);

      // Random sale date in 2024-2025
      const year = si % 2 === 0 ? 2024 : 2025;
      const month = (si % 12) + 1;
      const saleDate = `${year}-${String(month).padStart(2, '0')}-15`;

      const saleInfo = insertSale.run(plot.id, buyerId, saleDate, totalPrice, downPayment, installmentMonths, monthlyInstallment, `Sale of plot ${plot.plotNum}`);
      const saleId = saleInfo.lastInsertRowid;

      updatePlot.run('Sold', plot.id);

      // Generate installments
      const startDate = new Date(`${saleDate}T00:00:00`);
      for (let inst = 1; inst <= installmentMonths; inst++) {
        const dueDate = new Date(startDate);
        dueDate.setMonth(dueDate.getMonth() + inst);
        const dueDateStr = dueDate.toISOString().split('T')[0];

        // Mark some as paid (installments due before April 2026)
        const isDue = dueDate < new Date('2026-04-12');
        const paidChance = isDue ? 0.85 : 0;
        const isPaid = Math.random() < paidChance;

        let paidAmount = 0;
        let paidDate = null;
        let status = 'Pending';

        if (isPaid) {
          paidAmount = monthlyInstallment;
          const pd = new Date(dueDate);
          pd.setDate(pd.getDate() + Math.floor(Math.random() * 5));
          paidDate = pd.toISOString().split('T')[0];
          status = 'Paid';
        } else if (isDue) {
          status = 'Overdue';
        }

        insertInstallment.run(saleId, inst, dueDateStr, monthlyInstallment, paidAmount, paidDate, status);
      }
    }
  });

  transaction();
  console.log('Seeding complete!');
  console.log(`  Blocks: ${blocks.length}`);
  console.log(`  Plots: ${allPlotIds.length}`);
  console.log(`  Buyers: ${buyerNames.length}`);
  console.log(`  Sales: ${soldArr.length}`);
}

seed();
