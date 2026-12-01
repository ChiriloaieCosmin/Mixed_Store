const express = require('express');
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const db = require('../db/pool');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

router.get('/dashboard', async (req, res, next) => {
  try {
    const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 365);

    const [kpiRes, topQtyRes, slowestRes, topRevRes, lowStockRes, creditRes, dailyRes] =
      await Promise.all([
        db.query(
          `SELECT
             (SELECT COUNT(*)::int FROM products WHERE is_active = TRUE) AS active_products,
             (SELECT COUNT(*)::int FROM v_low_stock) AS low_stock_count,
             (SELECT COALESCE(SUM(credit_total), 0)::float8 FROM v_customer_credit) AS total_debt,
             (SELECT COUNT(*)::int FROM sales WHERE status = 'completed' AND sold_at >= date_trunc('day', now())) AS today_sales_count,
             (SELECT COALESCE(SUM(total), 0)::float8 FROM sales WHERE status = 'completed' AND sold_at >= date_trunc('day', now())) AS today_revenue,
             (SELECT COUNT(*)::int FROM sales WHERE status = 'completed' AND sold_at >= now() - make_interval(days => $1)) AS period_sales_count,
             (SELECT COALESCE(SUM(total), 0)::float8 FROM sales WHERE status = 'completed' AND sold_at >= now() - make_interval(days => $1)) AS period_revenue`,
          [days]
        ),
        db.query(
          'SELECT product_name, qty_sold::float8, revenue::float8 FROM top_selling_products($1, 8)',
          [days]
        ),
        db.query(
          'SELECT product_name, qty_sold::float8, stock::float8 FROM slowest_selling_products($1, 8)',
          [days]
        ),
        db.query(
          'SELECT product_name, revenue::float8, profit::float8 FROM top_revenue_products($1, 8)',
          [days]
        ),
        db.query(
          `SELECT product_id, name, category_name, unit, stock::float8, min_stock::float8, deficit::float8
           FROM v_low_stock
           ORDER BY deficit DESC`
        ),
        db.query(
          `SELECT customer_id, name, phone, credit_limit::float8, credit_total::float8, available_credit::float8
           FROM v_customer_credit
           WHERE credit_total > 0
           ORDER BY credit_total DESC`
        ),
        db.query(
          `SELECT sale_date, num_sales::int, total_revenue::float8,
                  cash_total::float8, card_total::float8, credit_total::float8
           FROM v_daily_sales_summary
           LIMIT 14`
        )
      ]);

    return res.json({
      days,
      kpis: kpiRes.rows[0],
      topSelling: topQtyRes.rows,
      slowestSelling: slowestRes.rows,
      topRevenue: topRevRes.rows,
      lowStock: lowStockRes.rows,
      customerCredits: creditRes.rows,
      dailySales: dailyRes.rows
    });
  } catch (err) {
    return next(err);
  }
});

async function buildReportData(type, days) {
  if (type === 'sales') {
    const { rows } = await db.query(
      `SELECT s.id,
              to_char(s.sold_at AT TIME ZONE 'Europe/Bucharest', 'YYYY-MM-DD HH24:MI') AS sold_at,
              COALESCE(c.name, 'Client anonim') AS customer_name,
              u.full_name AS seller_name,
              s.payment_method,
              s.status,
              ROUND(s.total, 2)::float8 AS total
       FROM sales s
       LEFT JOIN customers c ON c.id = s.customer_id
       JOIN users u ON u.id = s.user_id
       WHERE s.sold_at >= now() - make_interval(days => $1)
       ORDER BY s.sold_at DESC`,
      [days]
    );
    return {
      title: `Raport Vanzari (ultimele ${days} zile)`,
      filenameBase: `raport-vanzari-${days}zile`,
      columns: [
        { key: 'id', header: 'ID Bon', width: 10 },
        { key: 'sold_at', header: 'Data/Ora', width: 18 },
        { key: 'customer_name', header: 'Client', width: 22 },
        { key: 'seller_name', header: 'Vanzator', width: 20 },
        { key: 'payment_method', header: 'Plata', width: 10 },
        { key: 'status', header: 'Status', width: 12 },
        { key: 'total', header: 'Total (lei)', width: 14, numeric: true }
      ],
      rows
    };
  }

  if (type === 'products') {
    const { rows } = await db.query(
      `SELECT st.product_id,
              st.product_name,
              p.unit,
              p.stock::float8 AS stock,
              ROUND(st.qty_sold, 3)::float8 AS qty_sold,
              ROUND(st.revenue, 2)::float8 AS revenue,
              ROUND(st.profit, 2)::float8 AS profit
       FROM product_sales_stats(now() - make_interval(days => $1), now()) st
       JOIN products p ON p.id = st.product_id
       ORDER BY st.revenue DESC, st.product_name ASC`,
      [days]
    );
    return {
      title: `Raport Performanta Produse (ultimele ${days} zile)`,
      filenameBase: `raport-produse-${days}zile`,
      columns: [
        { key: 'product_id', header: 'ID', width: 8 },
        { key: 'product_name', header: 'Produs', width: 28 },
        { key: 'unit', header: 'UM', width: 8 },
        { key: 'stock', header: 'Stoc curent', width: 13, numeric: true },
        { key: 'qty_sold', header: 'Cant. vanduta', width: 14, numeric: true },
        { key: 'revenue', header: 'Incasari (lei)', width: 15, numeric: true },
        { key: 'profit', header: 'Profit (lei)', width: 14, numeric: true }
      ],
      rows
    };
  }

  if (type === 'low_stock') {
    const { rows } = await db.query(
      `SELECT product_id, COALESCE(barcode, '-') AS barcode, name, category_name, unit,
              stock::float8 AS stock, min_stock::float8 AS min_stock, deficit::float8 AS deficit
       FROM v_low_stock
       ORDER BY deficit DESC, name ASC`
    );
    return {
      title: 'Raport Alerte Stoc Minim',
      filenameBase: 'raport-stoc-minim',
      columns: [
        { key: 'product_id', header: 'ID', width: 8 },
        { key: 'barcode', header: 'Cod bare', width: 16 },
        { key: 'name', header: 'Produs', width: 26 },
        { key: 'category_name', header: 'Categorie', width: 20 },
        { key: 'unit', header: 'UM', width: 8 },
        { key: 'stock', header: 'Stoc', width: 10, numeric: true },
        { key: 'min_stock', header: 'Minim', width: 10, numeric: true },
        { key: 'deficit', header: 'Deficit', width: 10, numeric: true }
      ],
      rows
    };
  }

  if (type === 'credits') {
    const { rows } = await db.query(
      `SELECT customer_id, name, COALESCE(phone, '-') AS phone,
              credit_limit::float8 AS credit_limit,
              total_credit::float8 AS total_credit,
              total_paid::float8 AS total_paid,
              credit_total::float8 AS credit_total,
              available_credit::float8 AS available_credit
       FROM v_customer_credit
       ORDER BY credit_total DESC, name ASC`
    );
    return {
      title: 'Raport Situatie Clienti si Datorii (Pe Caiet)',
      filenameBase: 'raport-datorii-caiet',
      columns: [
        { key: 'customer_id', header: 'ID', width: 8 },
        { key: 'name', header: 'Client', width: 22 },
        { key: 'phone', header: 'Telefon', width: 14 },
        { key: 'credit_limit', header: 'Limita (lei)', width: 13, numeric: true },
        { key: 'total_credit', header: 'Total credit', width: 13, numeric: true },
        { key: 'total_paid', header: 'Achitat', width: 12, numeric: true },
        { key: 'credit_total', header: 'Sold datorat', width: 14, numeric: true },
        { key: 'available_credit', header: 'Disponibil', width: 13, numeric: true }
      ],
      rows
    };
  }

  return null;
}

function escapeCsvValue(val) {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function sendCsv(res, report) {
  const headerLine = report.columns.map((c) => escapeCsvValue(c.header)).join(',');
  const dataLines = report.rows.map((row) =>
    report.columns.map((c) => escapeCsvValue(row[c.key])).join(',')
  );
  const csvContent = '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${report.filenameBase}.csv"`);
  return res.send(csvContent);
}

async function sendXlsx(res, report) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Magazin Mixt Rural - BD2';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Raport');
  sheet.addRow([report.title]);
  sheet.getRow(1).font = { bold: true, size: 14 };
  sheet.addRow([`Generat la: ${new Date().toLocaleString('ro-RO')}`]);
  sheet.addRow([]);

  const headerRow = sheet.addRow(report.columns.map((c) => c.header));
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E3A5F' }
  };

  for (const row of report.rows) {
    sheet.addRow(report.columns.map((c) => row[c.key] ?? ''));
  }

  report.columns.forEach((col, idx) => {
    const excelCol = sheet.getColumn(idx + 1);
    excelCol.width = col.width || 16;
    if (col.numeric) {
      excelCol.alignment = { horizontal: 'right' };
    }
  });

  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', `attachment; filename="${report.filenameBase}.xlsx"`);
  await workbook.xlsx.write(res);
  return res.end();
}

function sendPdf(res, report) {
  const doc = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${report.filenameBase}.pdf"`);
  doc.pipe(res);

  doc.fontSize(16).fillColor('#1E3A5F').text(report.title, { align: 'left' });
  doc
    .fontSize(9)
    .fillColor('#555555')
    .text(`Magazin Mixt Rural  |  Generat la: ${new Date().toLocaleString('ro-RO')}  |  Randuri: ${report.rows.length}`);
  doc.moveDown(0.8);

  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const totalWeight = report.columns.reduce((sum, c) => sum + (c.width || 12), 0);
  const colWidths = report.columns.map((c) => ((c.width || 12) / totalWeight) * pageWidth);

  const drawRow = (values, y, isHeader = false) => {
    let x = doc.page.margins.left;
    if (isHeader) {
      doc.rect(x, y - 3, pageWidth, 18).fill('#1E3A5F');
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5);
    } else {
      doc.fillColor('#111827').font('Helvetica').fontSize(8);
    }

    values.forEach((val, idx) => {
      const col = report.columns[idx];
      doc.text(String(val ?? ''), x + 4, y, {
        width: colWidths[idx] - 8,
        height: 14,
        ellipsis: true,
        align: !isHeader && col.numeric ? 'right' : 'left'
      });
      x += colWidths[idx];
    });
  };

  let y = doc.y;
  drawRow(report.columns.map((c) => c.header), y, true);
  y += 20;

  report.rows.slice(0, 300).forEach((row, idx) => {
    if (y > doc.page.height - doc.page.margins.bottom - 20) {
      doc.addPage();
      y = doc.page.margins.top;
      drawRow(report.columns.map((c) => c.header), y, true);
      y += 20;
    }
    if (idx % 2 === 1) {
      doc.rect(doc.page.margins.left, y - 2, pageWidth, 16).fill('#F3F4F6');
    }
    drawRow(
      report.columns.map((c) => row[c.key]),
      y,
      false
    );
    y += 16;
  });

  doc.end();
}

router.get('/export', async (req, res, next) => {
  try {
    const type = String(req.query.type || 'sales');
    const format = String(req.query.format || 'csv').toLowerCase();
    const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 365);

    const report = await buildReportData(type, days);
    if (!report) {
      return res.status(400).json({ error: 'Tip raport invalid (sales, products, low_stock, credits).' });
    }

    if (format === 'csv') return sendCsv(res, report);
    if (format === 'xlsx') return await sendXlsx(res, report);
    if (format === 'pdf') return sendPdf(res, report);

    return res.status(400).json({ error: 'Format invalid (csv, xlsx, pdf).' });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
