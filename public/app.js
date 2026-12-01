const state = {
  user: null,
  currentPage: 'dashboard',
  categories: [],
  products: [],
  customers: [],
  cart: []
};

const PAGES = [
  { id: 'dashboard', label: 'Dashboard', subtitle: 'Statistici și alerte magazin', roles: ['admin', 'vanzator', 'gestionar'] },
  { id: 'pos', label: 'Casierie (POS)', subtitle: 'Înregistrare vânzări rapide', roles: ['admin', 'vanzator'] },
  { id: 'sales', label: 'Istoric Vânzări', subtitle: 'Bonuri emise și anulări', roles: ['admin', 'vanzator'] },
  { id: 'products', label: 'Produse', subtitle: 'Catalog, prețuri și stocuri', roles: ['admin', 'gestionar', 'vanzator'] },
  { id: 'categories', label: 'Categorii', subtitle: 'Organizare raioane', roles: ['admin', 'gestionar'] },
  { id: 'receipts', label: 'Recepții Marfă', subtitle: 'Intrări de la furnizori', roles: ['admin', 'gestionar'] },
  { id: 'customers', label: 'Clienți & Caiet', subtitle: 'Vânzări pe credit și încasări', roles: ['admin', 'vanzator'] },
  { id: 'reports', label: 'Rapoarte Export', subtitle: 'Export PDF, CSV și Excel', roles: ['admin', 'vanzator', 'gestionar'] },
  { id: 'users', label: 'Utilizatori', subtitle: 'Administrare conturi și roluri', roles: ['admin'] }
];

const $ = (id) => document.getElementById(id);

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function money(val) {
  return `${Number(val || 0).toFixed(2)} lei`;
}

function formatDate(iso) {
  if (!iso) return '-';
  return new Date(iso).toLocaleString('ro-RO', { dateStyle: 'short', timeStyle: 'short' });
}

let toastTimer = null;
function showToast(message, type = 'success') {
  const el = $('toast');
  el.textContent = message;
  el.className = `toast ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3500);
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Eroare HTTP ${res.status}`);
  }
  return data;
}

function openModal(title, html) {
  $('modal-title').textContent = title;
  $('modal-body').innerHTML = html;
  $('modal-backdrop').classList.remove('hidden');
}

function closeModal() {
  $('modal-backdrop').classList.add('hidden');
  $('modal-body').innerHTML = '';
}

$('modal-close').addEventListener('click', closeModal);
$('modal-backdrop').addEventListener('click', (e) => {
  if (e.target === $('modal-backdrop')) closeModal();
});

// ---------------- AUTH ----------------
document.querySelectorAll('.demo-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    $('login-username').value = btn.dataset.user;
    $('login-password').value = btn.dataset.pass;
  });
});

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('login-error').classList.add('hidden');
  try {
    const data = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: $('login-username').value,
        password: $('login-password').value
      })
    });
    state.user = data.user;
    enterApp();
  } catch (err) {
    $('login-error').textContent = err.message;
    $('login-error').classList.remove('hidden');
  }
});

$('logout-btn').addEventListener('click', async () => {
  await api('/api/auth/logout', { method: 'POST' });
  state.user = null;
  state.cart = [];
  $('app-shell').classList.add('hidden');
  $('login-screen').classList.remove('hidden');
});

async function bootstrap() {
  try {
    const data = await api('/api/auth/me');
    state.user = data.user;
    enterApp();
  } catch {
    $('login-screen').classList.remove('hidden');
  }
}

function enterApp() {
  $('login-screen').classList.add('hidden');
  $('app-shell').classList.remove('hidden');
  $('user-name').textContent = state.user.full_name;
  $('user-role').textContent = state.user.role;
  renderNav();
  navigateTo('dashboard');
}

function renderNav() {
  const allowed = PAGES.filter((p) => p.roles.includes(state.user.role));
  $('nav-menu').innerHTML = allowed
    .map(
      (p) =>
        `<button class="nav-item ${state.currentPage === p.id ? 'active' : ''}" data-page="${p.id}">
          <span>${escapeHtml(p.label)}</span>
        </button>`
    )
    .join('');

  $('nav-menu').querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.page));
  });
}

async function navigateTo(pageId) {
  const page = PAGES.find((p) => p.id === pageId && p.roles.includes(state.user.role)) || PAGES[0];
  state.currentPage = page.id;
  $('page-title').textContent = page.label;
  $('page-subtitle').textContent = page.subtitle;
  $('topbar-actions').innerHTML = '';
  renderNav();

  try {
    if (page.id === 'dashboard') await renderDashboard();
    else if (page.id === 'pos') await renderPos();
    else if (page.id === 'sales') await renderSales();
    else if (page.id === 'products') await renderProducts();
    else if (page.id === 'categories') await renderCategories();
    else if (page.id === 'receipts') await renderReceipts();
    else if (page.id === 'customers') await renderCustomers();
    else if (page.id === 'reports') renderReports();
    else if (page.id === 'users') await renderUsers();
  } catch (err) {
    $('view-container').innerHTML = `<div class="card alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

// ---------------- DASHBOARD ----------------
async function renderDashboard() {
  const data = await api('/api/reports/dashboard?days=30');
  const k = data.kpis;

  $('view-container').innerHTML = `
    <div class="kpi-grid">
      <div class="card">
        <div class="kpi-label">Încasări Azi</div>
        <div class="kpi-value">${money(k.today_revenue)}</div>
        <div class="kpi-sub">${k.today_sales_count} bonuri finalizate</div>
      </div>
      <div class="card">
        <div class="kpi-label">Încasări Ultimele 30 zile</div>
        <div class="kpi-value">${money(k.period_revenue)}</div>
        <div class="kpi-sub">${k.period_sales_count} bonuri finalizate</div>
      </div>
      <div class="card">
        <div class="kpi-label">Total Datorii „Pe Caiet”</div>
        <div class="kpi-value" style="color:var(--accent)">${money(k.total_debt)}</div>
        <div class="kpi-sub">${data.customerCredits.length} clienți cu sold</div>
      </div>
      <div class="card">
        <div class="kpi-label">Alerte Stoc Minim</div>
        <div class="kpi-value" style="color:${k.low_stock_count > 0 ? 'var(--danger)' : 'var(--success)'}">${k.low_stock_count}</div>
        <div class="kpi-sub">din ${k.active_products} produse active</div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header"><span class="card-title">Top Produse Vândute (30 zile)</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Produs</th><th class="num">Cantitate</th><th class="num">Încasări</th></tr></thead>
            <tbody>
              ${data.topSelling.map((r) => `<tr><td>${escapeHtml(r.product_name)}</td><td class="num">${r.qty_sold}</td><td class="num">${money(r.revenue)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Fără date</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><span class="card-title">Top Profitabilitate (30 zile)</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Produs</th><th class="num">Încasări</th><th class="num">Profit</th></tr></thead>
            <tbody>
              ${data.topRevenue.map((r) => `<tr><td>${escapeHtml(r.product_name)}</td><td class="num">${money(r.revenue)}</td><td class="num">${money(r.profit)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Fără date</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><span class="card-title">Produse Sub Stoc Minim (v_low_stock)</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Produs</th><th class="num">Stoc</th><th class="num">Minim</th><th class="num">Deficit</th></tr></thead>
            <tbody>
              ${data.lowStock.map((r) => `<tr><td>${escapeHtml(r.name)}</td><td class="num"><span class="badge badge-danger">${r.stock} ${escapeHtml(r.unit)}</span></td><td class="num">${r.min_stock}</td><td class="num">${r.deficit}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Toate produsele au stoc suficient.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><span class="card-title">Produse Greu Vandabile (stoc blocat)</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Produs</th><th class="num">Vândut (30z)</th><th class="num">Stoc curent</th></tr></thead>
            <tbody>
              ${data.slowestSelling.map((r) => `<tr><td>${escapeHtml(r.product_name)}</td><td class="num">${r.qty_sold}</td><td class="num">${r.stock}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Fără date</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

// ---------------- POS ----------------
async function renderPos() {
  const [products, customers] = await Promise.all([
    api('/api/products?activeOnly=true'),
    api('/api/customers')
  ]);
  state.products = products;
  state.customers = customers;

  $('view-container').innerHTML = `
    <div class="pos-layout">
      <div class="card">
        <div class="toolbar">
          <input id="pos-search" type="text" placeholder="Caută produs sau cod de bare..." />
        </div>
        <div id="pos-products" class="pos-products-grid"></div>
      </div>

      <div class="card">
        <div class="card-header"><span class="card-title">Bon Curent</span><button id="pos-clear" class="btn btn-outline btn-sm">Golește</button></div>
        <div id="pos-cart"></div>
        <div class="form-stack" style="margin-top:14px">
          <div class="field">
            <label>Metodă de plată</label>
            <select id="pos-payment">
              <option value="cash">Numerar (Cash)</option>
              <option value="card">Card bancar</option>
              <option value="credit">Pe caiet (Credit client)</option>
            </select>
          </div>
          <div id="pos-customer-wrap" class="field hidden">
            <label>Client (pentru caiet)</label>
            <select id="pos-customer">
              <option value="">-- Alege client --</option>
              ${customers.map((c) => `<option value="${c.id}">${escapeHtml(c.name)} (disponibil: ${money(c.available_credit)})</option>`).join('')}
            </select>
          </div>
          <button id="pos-checkout" class="btn btn-success btn-full">Finalizează Vânzarea</button>
        </div>
      </div>
    </div>
  `;

  const renderGrid = () => {
    const q = $('pos-search').value.trim().toLowerCase();
    const filtered = state.products.filter(
      (p) => p.name.toLowerCase().includes(q) || (p.barcode && p.barcode.toLowerCase().includes(q))
    );
    $('pos-products').innerHTML = filtered
      .map(
        (p) => `
        <button class="pos-item" data-id="${p.id}" ${p.stock <= 0 ? 'disabled' : ''}>
          <div class="pos-item-name">${escapeHtml(p.name)}</div>
          <div class="pos-item-price">${money(p.sale_price)} / ${escapeHtml(p.unit)}</div>
          <div class="pos-item-stock">Stoc: ${p.stock} ${escapeHtml(p.unit)}</div>
        </button>`
      )
      .join('');

    $('pos-products').querySelectorAll('.pos-item').forEach((btn) => {
      btn.addEventListener('click', () => addToCart(Number(btn.dataset.id)));
    });
  };

  $('pos-search').addEventListener('input', renderGrid);
  $('pos-payment').addEventListener('change', () => {
    $('pos-customer-wrap').classList.toggle('hidden', $('pos-payment').value !== 'credit');
  });
  $('pos-clear').addEventListener('click', () => {
    state.cart = [];
    renderCart();
  });
  $('pos-checkout').addEventListener('click', submitSale);

  renderGrid();
  renderCart();
}

function addToCart(productId) {
  const product = state.products.find((p) => p.id === productId);
  if (!product) return;
  const existing = state.cart.find((c) => c.product_id === productId);
  const step = product.unit === 'kg' ? 0.5 : 1;
  if (existing) {
    if (existing.quantity + step > product.stock) {
      return showToast('Stoc insuficient!', 'error');
    }
    existing.quantity = Math.round((existing.quantity + step) * 1000) / 1000;
  } else {
    state.cart.push({
      product_id: product.id,
      name: product.name,
      unit: product.unit,
      sale_price: product.sale_price,
      max_stock: product.stock,
      quantity: step
    });
  }
  renderCart();
}

function renderCart() {
  if (state.cart.length === 0) {
    $('pos-cart').innerHTML = '<p class="muted">Selectează produse din stânga pentru a crea un bon.</p>';
    return;
  }
  const total = state.cart.reduce((s, i) => s + i.quantity * i.sale_price, 0);
  $('pos-cart').innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Produs</th><th>Cant.</th><th class="num">Total</th><th></th></tr></thead>
        <tbody>
          ${state.cart
            .map(
              (item, idx) => `
              <tr>
                <td>${escapeHtml(item.name)}<div class="muted">${money(item.sale_price)}/${escapeHtml(item.unit)}</div></td>
                <td><input type="number" step="${item.unit === 'kg' ? '0.05' : '1'}" min="0.05" max="${item.max_stock}" value="${item.quantity}" data-idx="${idx}" class="cart-qty" style="width:78px" /></td>
                <td class="num">${money(item.quantity * item.sale_price)}</td>
                <td><button class="btn btn-outline btn-sm cart-rem" data-idx="${idx}">&times;</button></td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
    <div class="cart-total"><span>Total de plată</span><span>${money(total)}</span></div>
  `;

  $('pos-cart').querySelectorAll('.cart-qty').forEach((inp) => {
    inp.addEventListener('change', () => {
      const idx = Number(inp.dataset.idx);
      const val = Number(inp.value);
      if (val > 0 && val <= state.cart[idx].max_stock) {
        state.cart[idx].quantity = val;
      } else {
        showToast('Cantitate invalidă sau peste stocul disponibil.', 'error');
      }
      renderCart();
    });
  });

  $('pos-cart').querySelectorAll('.cart-rem').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.cart.splice(Number(btn.dataset.idx), 1);
      renderCart();
    });
  });
}

async function submitSale() {
  if (state.cart.length === 0) return showToast('Bonul este gol.', 'error');
  const payment_method = $('pos-payment').value;
  const customer_id = payment_method === 'credit' ? Number($('pos-customer').value) || null : null;
  try {
    const sale = await api('/api/sales', {
      method: 'POST',
      body: JSON.stringify({
        payment_method,
        customer_id,
        items: state.cart.map((c) => ({ product_id: c.product_id, quantity: c.quantity }))
      })
    });
    state.cart = [];
    showToast(`Bon #${sale.id} înregistrat (${money(sale.total)})!`);
    await renderPos();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ---------------- SALES ----------------
async function renderSales() {
  const sales = await api('/api/sales?limit=150');
  const isAdmin = state.user.role === 'admin';

  $('view-container').innerHTML = `
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>#Bon</th><th>Data</th><th>Client</th><th>Vânzător</th><th>Plată</th><th>Status</th><th class="num">Total</th><th>Acțiuni</th></tr>
          </thead>
          <tbody>
            ${sales
              .map(
                (s) => `
              <tr>
                <td>#${s.id}</td>
                <td>${formatDate(s.sold_at)}</td>
                <td>${escapeHtml(s.customer_name || 'Client anonim')}</td>
                <td>${escapeHtml(s.seller_name)}</td>
                <td><span class="badge badge-info">${escapeHtml(s.payment_method)}</span></td>
                <td><span class="badge ${s.status === 'completed' ? 'badge-success' : 'badge-danger'}">${escapeHtml(s.status)}</span></td>
                <td class="num"><strong>${money(s.total)}</strong></td>
                <td class="actions-cell">
                  <button class="btn btn-outline btn-sm view-sale" data-id="${s.id}">Detalii</button>
                  ${isAdmin && s.status === 'completed' ? `<button class="btn btn-danger btn-sm cancel-sale" data-id="${s.id}">Anulează</button>` : ''}
                </td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.querySelectorAll('.view-sale').forEach((b) =>
    b.addEventListener('click', async () => {
      const data = await api(`/api/sales/${b.dataset.id}`);
      openModal(
        `Bon #${data.sale.id} — ${money(data.sale.total)}`,
        `<p class="muted" style="margin-bottom:12px">Client: ${escapeHtml(data.sale.customer_name || 'Anonim')} | Plată: ${escapeHtml(data.sale.payment_method)} | Data: ${formatDate(data.sale.sold_at)}</p>
        <table><thead><tr><th>Produs</th><th class="num">Cant.</th><th class="num">Preț</th><th class="num">Subtotal</th></tr></thead>
        <tbody>${data.items.map((i) => `<tr><td>${escapeHtml(i.product_name)}</td><td class="num">${i.quantity} ${escapeHtml(i.unit)}</td><td class="num">${money(i.unit_price)}</td><td class="num">${money(i.line_total)}</td></tr>`).join('')}</tbody></table>`
      );
    })
  );

  document.querySelectorAll('.cancel-sale').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!confirm(`Sigur anulezi bonul #${b.dataset.id}? Stocul produselor va fi restaurat.`)) return;
      try {
        await api(`/api/sales/${b.dataset.id}/cancel`, { method: 'POST' });
        showToast('Vânzare anulată și stoc restaurat.');
        await renderSales();
      } catch (err) {
        showToast(err.message, 'error');
      }
    })
  );
}

// ---------------- PRODUCTS ----------------
async function renderProducts() {
  const canEdit = ['admin', 'gestionar'].includes(state.user.role);
  const [products, categories] = await Promise.all([api('/api/products'), api('/api/categories')]);
  state.products = products;
  state.categories = categories;

  if (canEdit) {
    $('topbar-actions').innerHTML = `<button id="add-prod-btn" class="btn btn-primary">+ Produs Nou</button>`;
    $('add-prod-btn').addEventListener('click', () => openProductModal(null));
  }

  $('view-container').innerHTML = `
    <div class="card">
      <div class="toolbar">
        <input id="prod-search" type="text" placeholder="Caută după nume / cod bare..." />
        <select id="prod-cat">
          <option value="">Toate categoriile</option>
          ${categories.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}
        </select>
        <label style="display:flex;align-items:center;gap:6px;font-size:0.88rem">
          <input id="prod-low" type="checkbox" style="width:auto" /> Doar sub stoc minim
        </label>
      </div>
      <div id="prod-table" class="table-wrap"></div>
    </div>
  `;

  const draw = () => {
    const q = $('prod-search').value.trim().toLowerCase();
    const cat = $('prod-cat').value;
    const low = $('prod-low').checked;
    const rows = state.products.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q) && !(p.barcode || '').toLowerCase().includes(q)) return false;
      if (cat && String(p.category_id) !== cat) return false;
      if (low && !(p.is_active && p.stock < p.min_stock)) return false;
      return true;
    });

    $('prod-table').innerHTML = `
      <table>
        <thead>
          <tr><th>Produs</th><th>Categorie</th><th class="num">Achiziție</th><th class="num">Vânzare</th><th class="num">Stoc</th><th class="num">Minim</th><th>Status</th>${canEdit ? '<th>Acțiuni</th>' : ''}</tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (p) => `
            <tr>
              <td><strong>${escapeHtml(p.name)}</strong><div class="muted">${escapeHtml(p.barcode || 'Fără cod bare')}</div></td>
              <td>${escapeHtml(p.category_name)}</td>
              <td class="num">${money(p.purchase_price)}</td>
              <td class="num">${money(p.sale_price)}</td>
              <td class="num"><span class="badge ${p.stock < p.min_stock ? 'badge-danger' : 'badge-success'}">${p.stock} ${escapeHtml(p.unit)}</span></td>
              <td class="num">${p.min_stock}</td>
              <td><span class="badge ${p.is_active ? 'badge-info' : 'badge-warning'}">${p.is_active ? 'Activ' : 'Arhivat'}</span></td>
              ${canEdit ? `<td class="actions-cell"><button class="btn btn-outline btn-sm edit-prod" data-id="${p.id}">Editează</button><button class="btn btn-danger btn-sm del-prod" data-id="${p.id}">Șterge</button></td>` : ''}
            </tr>`
            )
            .join('')}
        </tbody>
      </table>
    `;

    if (canEdit) {
      document.querySelectorAll('.edit-prod').forEach((b) =>
        b.addEventListener('click', () => openProductModal(state.products.find((x) => x.id === Number(b.dataset.id))))
      );
      document.querySelectorAll('.del-prod').forEach((b) =>
        b.addEventListener('click', async () => {
          if (!confirm('Ștergi / arhivezi acest produs?')) return;
          try {
            const res = await api(`/api/products/${b.dataset.id}`, { method: 'DELETE' });
            showToast(res.message);
            await renderProducts();
          } catch (err) {
            showToast(err.message, 'error');
          }
        })
      );
    }
  };

  $('prod-search').addEventListener('input', draw);
  $('prod-cat').addEventListener('change', draw);
  $('prod-low').addEventListener('change', draw);
  draw();
}

function openProductModal(prod) {
  openModal(
    prod ? `Editează: ${prod.name}` : 'Produs Nou',
    `<form id="prod-form" class="form-grid">
      <div class="field full"><label>Nume produs</label><input name="name" required value="${escapeHtml(prod?.name || '')}" /></div>
      <div class="field"><label>Cod de bare</label><input name="barcode" value="${escapeHtml(prod?.barcode || '')}" /></div>
      <div class="field"><label>Categorie</label>
        <select name="category_id">${state.categories.map((c) => `<option value="${c.id}" ${prod?.category_id === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}</select>
      </div>
      <div class="field"><label>Unitate</label>
        <select name="unit">${['buc', 'kg', 'l', 'm'].map((u) => `<option value="${u}" ${prod?.unit === u ? 'selected' : ''}>${u}</option>`).join('')}</select>
      </div>
      <div class="field"><label>TVA (%)</label><input name="vat_rate" type="number" step="0.01" value="${prod?.vat_rate ?? 11}" /></div>
      <div class="field"><label>Preț achiziție</label><input name="purchase_price" type="number" step="0.01" required value="${prod?.purchase_price ?? 0}" /></div>
      <div class="field"><label>Preț vânzare</label><input name="sale_price" type="number" step="0.01" required value="${prod?.sale_price ?? 0}" /></div>
      <div class="field"><label>Stoc curent</label><input name="stock" type="number" step="0.001" required value="${prod?.stock ?? 0}" /></div>
      <div class="field"><label>Stoc minim alertă</label><input name="min_stock" type="number" step="0.001" required value="${prod?.min_stock ?? 5}" /></div>
      <div class="field full"><button class="btn btn-primary btn-full" type="submit">Salvează Produs</button></div>
    </form>`
  );

  $('prod-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    try {
      if (prod) {
        await api(`/api/products/${prod.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        showToast('Produs actualizat.');
      } else {
        await api('/api/products', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Produs adăugat.');
      }
      closeModal();
      await renderProducts();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

// ---------------- CATEGORIES ----------------
async function renderCategories() {
  const cats = await api('/api/categories');
  $('topbar-actions').innerHTML = `<button id="add-cat-btn" class="btn btn-primary">+ Categorie Nouă</button>`;
  $('add-cat-btn').addEventListener('click', () => openCategoryModal(null));

  $('view-container').innerHTML = `
    <div class="card">
      <table>
        <thead><tr><th>ID</th><th>Denumire Categorie</th><th class="num">Produse active</th><th>Acțiuni</th></tr></thead>
        <tbody>
          ${cats
            .map(
              (c) => `
            <tr>
              <td>#${c.id}</td>
              <td><strong>${escapeHtml(c.name)}</strong></td>
              <td class="num">${c.product_count}</td>
              <td class="actions-cell">
                <button class="btn btn-outline btn-sm edit-cat" data-id="${c.id}" data-name="${escapeHtml(c.name)}">Redenumește</button>
                <button class="btn btn-danger btn-sm del-cat" data-id="${c.id}">Șterge</button>
              </td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  document.querySelectorAll('.edit-cat').forEach((b) =>
    b.addEventListener('click', () => openCategoryModal({ id: b.dataset.id, name: b.dataset.name }))
  );
  document.querySelectorAll('.del-cat').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!confirm('Ștergi această categorie?')) return;
      try {
        await api(`/api/categories/${b.dataset.id}`, { method: 'DELETE' });
        showToast('Categorie ștearsă.');
        await renderCategories();
      } catch (err) {
        showToast(err.message, 'error');
      }
    })
  );
}

function openCategoryModal(cat) {
  openModal(
    cat ? 'Redenumește Categorie' : 'Categorie Nouă',
    `<form id="cat-form" class="form-stack">
      <div class="field"><label>Nume categorie</label><input name="name" required value="${escapeHtml(cat?.name || '')}" /></div>
      <button class="btn btn-primary" type="submit">Salvează</button>
    </form>`
  );
  $('cat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = new FormData(e.target).get('name');
    try {
      if (cat) await api(`/api/categories/${cat.id}`, { method: 'PUT', body: JSON.stringify({ name }) });
      else await api('/api/categories', { method: 'POST', body: JSON.stringify({ name }) });
      closeModal();
      showToast('Categorie salvată.');
      await renderCategories();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

// ---------------- RECEIPTS ----------------
async function renderReceipts() {
  const [receipts, products] = await Promise.all([api('/api/receipts'), api('/api/products?activeOnly=true')]);
  const isAdmin = state.user.role === 'admin';

  $('topbar-actions').innerHTML = `<button id="add-rec-btn" class="btn btn-primary">+ Recepție Marfă</button>`;
  $('add-rec-btn').addEventListener('click', () => {
    openModal(
      'Înregistrare Recepție Marfă (NIR)',
      `<form id="rec-form" class="form-grid">
        <div class="field full"><label>Produs</label>
          <select name="product_id" required>${products.map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (stoc: ${p.stock} ${escapeHtml(p.unit)})</option>`).join('')}</select>
        </div>
        <div class="field"><label>Furnizor</label><input name="supplier_name" required placeholder="ex. AgroDistrib SRL" /></div>
        <div class="field"><label>Nr. Factură / Aviz</label><input name="invoice_no" placeholder="FAC-2026-..." /></div>
        <div class="field"><label>Cantitate intrată</label><input name="quantity" type="number" step="0.001" min="0.01" required /></div>
        <div class="field"><label>Preț achiziție / unitate</label><input name="purchase_price" type="number" step="0.01" min="0" required /></div>
        <div class="field full"><label>Observații</label><input name="notes" /></div>
        <div class="field full"><button class="btn btn-primary btn-full" type="submit">Salvează Recepție &amp; Crește Stoc</button></div>
      </form>`
    );

    $('rec-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = Object.fromEntries(new FormData(e.target).entries());
      try {
        await api('/api/receipts', { method: 'POST', body: JSON.stringify(payload) });
        closeModal();
        showToast('Recepție înregistrată și stoc actualizat!');
        await renderReceipts();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  $('view-container').innerHTML = `
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>Data</th><th>Produs</th><th>Furnizor</th><th>Factură</th><th class="num">Cantitate</th><th class="num">Preț achiz.</th><th>Gestionar</th>${isAdmin ? '<th>Acțiuni</th>' : ''}</tr></thead>
          <tbody>
            ${receipts
              .map(
                (r) => `
              <tr>
                <td>${formatDate(r.received_at)}</td>
                <td><strong>${escapeHtml(r.product_name)}</strong></td>
                <td>${escapeHtml(r.supplier_name)}</td>
                <td>${escapeHtml(r.invoice_no || '-')}</td>
                <td class="num"><span class="badge badge-success">+${r.quantity} ${escapeHtml(r.unit)}</span></td>
                <td class="num">${money(r.purchase_price)}</td>
                <td>${escapeHtml(r.user_name)}</td>
                ${isAdmin ? `<td><button class="btn btn-danger btn-sm del-rec" data-id="${r.id}">Șterge</button></td>` : ''}
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  if (isAdmin) {
    document.querySelectorAll('.del-rec').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('Ștergi recepția și scazi cantitatea din stoc?')) return;
        try {
          await api(`/api/receipts/${b.dataset.id}`, { method: 'DELETE' });
          showToast('Recepție ștearsă.');
          await renderReceipts();
        } catch (err) {
          showToast(err.message, 'error');
        }
      })
    );
  }
}

// ---------------- CUSTOMERS ----------------
async function renderCustomers() {
  const customers = await api('/api/customers');
  state.customers = customers;
  const isAdmin = state.user.role === 'admin';

  $('topbar-actions').innerHTML = `<button id="add-cust-btn" class="btn btn-primary">+ Client Nou</button>`;
  $('add-cust-btn').addEventListener('click', () => openCustomerModal(null));

  $('view-container').innerHTML = `
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>Client</th><th>Telefon / Adresă</th><th class="num">Limită credit</th><th class="num">Achitat</th><th class="num">Sold datorat</th><th class="num">Disponibil</th><th>Acțiuni</th></tr></thead>
          <tbody>
            ${customers
              .map(
                (c) => `
              <tr>
                <td><strong>${escapeHtml(c.name)}</strong></td>
                <td>${escapeHtml(c.phone || '-')}<div class="muted">${escapeHtml(c.address || '')}</div></td>
                <td class="num">${money(c.credit_limit)}</td>
                <td class="num">${money(c.total_paid)}</td>
                <td class="num"><span class="badge ${c.credit_total > 0 ? 'badge-warning' : 'badge-success'}">${money(c.credit_total)}</span></td>
                <td class="num">${money(c.available_credit)}</td>
                <td class="actions-cell">
                  ${c.credit_total > 0 ? `<button class="btn btn-success btn-sm pay-cust" data-id="${c.id}">Încasează</button>` : ''}
                  <button class="btn btn-outline btn-sm hist-cust" data-id="${c.id}">Fișă</button>
                  <button class="btn btn-outline btn-sm edit-cust" data-id="${c.id}">Editează</button>
                  ${isAdmin ? `<button class="btn btn-danger btn-sm del-cust" data-id="${c.id}">Șterge</button>` : ''}
                </td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.querySelectorAll('.edit-cust').forEach((b) =>
    b.addEventListener('click', () => openCustomerModal(state.customers.find((x) => x.id === Number(b.dataset.id))))
  );

  document.querySelectorAll('.pay-cust').forEach((b) =>
    b.addEventListener('click', () => {
      const cust = state.customers.find((x) => x.id === Number(b.dataset.id));
      openModal(
        `Încasare Datorie — ${cust.name}`,
        `<p class="muted" style="margin-bottom:12px">Sold datorat curent: <strong>${money(cust.credit_total)}</strong></p>
        <form id="pay-form" class="form-stack">
          <div class="field"><label>Sumă încasată (lei)</label><input name="amount" type="number" step="0.01" min="0.01" max="${cust.credit_total}" value="${cust.credit_total}" required /></div>
          <div class="field"><label>Metodă</label><select name="payment_method"><option value="cash">Cash</option><option value="card">Card</option></select></div>
          <div class="field"><label>Observații</label><input name="notes" placeholder="ex. Plată pensie / parțială" /></div>
          <button class="btn btn-success" type="submit">Înregistrează Plata</button>
        </form>`
      );
      $('pay-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = Object.fromEntries(new FormData(e.target).entries());
        try {
          await api(`/api/customers/${cust.id}/payments`, { method: 'POST', body: JSON.stringify(payload) });
          closeModal();
          showToast('Plată înregistrată pe caiet!');
          await renderCustomers();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    })
  );

  document.querySelectorAll('.hist-cust').forEach((b) =>
    b.addEventListener('click', async () => {
      const d = await api(`/api/customers/${b.dataset.id}`);
      openModal(
        `Fișă Client — ${d.customer.name}`,
        `<p style="margin-bottom:10px">Sold datorat: <strong>${money(d.customer.credit_total)}</strong> | Limită: ${money(d.customer.credit_limit)}</p>
        <h4 style="margin:12px 0 6px">Încasări recente</h4>
        <table><thead><tr><th>Data</th><th>Metodă</th><th>Casier</th><th class="num">Sumă</th></tr></thead>
        <tbody>${d.payments.map((p) => `<tr><td>${formatDate(p.paid_at)}</td><td>${escapeHtml(p.payment_method)}</td><td>${escapeHtml(p.user_name)}</td><td class="num">${money(p.amount)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Nicio plată</td></tr>'}</tbody></table>
        <h4 style="margin:14px 0 6px">Cumpărături recente</h4>
        <table><thead><tr><th>#Bon</th><th>Data</th><th>Plată</th><th class="num">Total</th></tr></thead>
        <tbody>${d.sales.map((s) => `<tr><td>#${s.id}</td><td>${formatDate(s.sold_at)}</td><td>${escapeHtml(s.payment_method)}</td><td class="num">${money(s.total)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Nicio vânzare</td></tr>'}</tbody></table>`
      );
    })
  );

  if (isAdmin) {
    document.querySelectorAll('.del-cust').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('Ștergi acest client?')) return;
        try {
          await api(`/api/customers/${b.dataset.id}`, { method: 'DELETE' });
          showToast('Client șters.');
          await renderCustomers();
        } catch (err) {
          showToast(err.message, 'error');
        }
      })
    );
  }
}

function openCustomerModal(cust) {
  openModal(
    cust ? `Editează: ${cust.name}` : 'Client Nou',
    `<form id="cust-form" class="form-stack">
      <div class="field"><label>Nume complet</label><input name="name" required value="${escapeHtml(cust?.name || '')}" /></div>
      <div class="field"><label>Telefon</label><input name="phone" value="${escapeHtml(cust?.phone || '')}" /></div>
      <div class="field"><label>Adresă</label><input name="address" value="${escapeHtml(cust?.address || '')}" /></div>
      <div class="field"><label>Limită credit „pe caiet” (lei)</label><input name="credit_limit" type="number" step="10" min="0" required value="${cust?.credit_limit ?? 300}" /></div>
      <button class="btn btn-primary" type="submit">Salvează Client</button>
    </form>`
  );
  $('cust-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      if (cust) await api(`/api/customers/${cust.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      else await api('/api/customers', { method: 'POST', body: JSON.stringify(payload) });
      closeModal();
      showToast('Client salvat.');
      await renderCustomers();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

// ---------------- REPORTS ----------------
function renderReports() {
  const reports = [
    { type: 'sales', title: 'Raport Vânzări pe Perioadă', desc: 'Toate bonurile emise, metodele de plată, statusul și totalurile.' },
    { type: 'products', title: 'Performanță & Profit Produse', desc: 'Cantități vândute, încasări și profit calculat din product_sales_stats().' },
    { type: 'low_stock', title: 'Alerte Stoc Minim', desc: 'Produse active aflate sub pragul min_stock din v_low_stock.' },
    { type: 'credits', title: 'Situație Clienți „Pe Caiet”', desc: 'Limite de credit, plăți încasate și sold rămas din v_customer_credit.' }
  ];

  $('view-container').innerHTML = `
    <div class="card" style="margin-bottom:16px">
      <div class="toolbar" style="margin-bottom:0">
        <label style="font-weight:600">Perioadă analizată:</label>
        <select id="rep-days">
          <option value="7">Ultimele 7 zile</option>
          <option value="30" selected>Ultimele 30 zile</option>
          <option value="45">Ultimele 45 zile</option>
          <option value="90">Ultimele 90 zile</option>
          <option value="365">Ultimul an</option>
        </select>
      </div>
    </div>
    <div class="report-cards">
      ${reports
        .map(
          (r) => `
        <div class="card">
          <div class="card-title">${escapeHtml(r.title)}</div>
          <p class="muted" style="margin-top:6px">${escapeHtml(r.desc)}</p>
          <div class="export-btns">
            <button class="btn btn-danger btn-sm exp-btn" data-type="${r.type}" data-format="pdf">Descarcă PDF</button>
            <button class="btn btn-success btn-sm exp-btn" data-type="${r.type}" data-format="xlsx">Descarcă Excel</button>
            <button class="btn btn-outline btn-sm exp-btn" data-type="${r.type}" data-format="csv">Descarcă CSV</button>
          </div>
        </div>`
        )
        .join('')}
    </div>
  `;

  document.querySelectorAll('.exp-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const days = $('rep-days').value;
      window.open(`/api/reports/export?type=${btn.dataset.type}&format=${btn.dataset.format}&days=${days}`, '_blank');
    });
  });
}

// ---------------- USERS ----------------
async function renderUsers() {
  const users = await api('/api/users');
  $('topbar-actions').innerHTML = `<button id="add-user-btn" class="btn btn-primary">+ Utilizator Nou</button>`;
  $('add-user-btn').addEventListener('click', () => openUserModal(null));

  $('view-container').innerHTML = `
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>ID</th><th>Username</th><th>Nume Complet</th><th>Rol</th><th>Status</th><th>Acțiuni</th></tr></thead>
          <tbody>
            ${users
              .map(
                (u) => `
              <tr>
                <td>#${u.id}</td>
                <td><strong>${escapeHtml(u.username)}</strong></td>
                <td>${escapeHtml(u.full_name)}</td>
                <td><span class="badge badge-info">${escapeHtml(u.role)}</span></td>
                <td><span class="badge ${u.is_active ? 'badge-success' : 'badge-danger'}">${u.is_active ? 'Activ' : 'Inactiv'}</span></td>
                <td class="actions-cell">
                  <button class="btn btn-outline btn-sm edit-user" data-id="${u.id}">Editează</button>
                  ${u.id !== state.user.id ? `<button class="btn btn-danger btn-sm del-user" data-id="${u.id}">Șterge</button>` : ''}
                </td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.querySelectorAll('.edit-user').forEach((b) =>
    b.addEventListener('click', () => openUserModal(users.find((x) => x.id === Number(b.dataset.id))))
  );
  document.querySelectorAll('.del-user').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!confirm('Ștergi acest utilizator?')) return;
      try {
        await api(`/api/users/${b.dataset.id}`, { method: 'DELETE' });
        showToast('Utilizator șters.');
        await renderUsers();
      } catch (err) {
        showToast(err.message, 'error');
      }
    })
  );
}

function openUserModal(user) {
  openModal(
    user ? `Editează: ${user.username}` : 'Utilizator Nou',
    `<form id="user-form" class="form-stack">
      ${user ? '' : '<div class="field"><label>Username</label><input name="username" required /></div>'}
      <div class="field"><label>Nume complet</label><input name="full_name" required value="${escapeHtml(user?.full_name || '')}" /></div>
      <div class="field"><label>Rol</label>
        <select name="role">${['admin', 'vanzator', 'gestionar'].map((r) => `<option value="${r}" ${user?.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select>
      </div>
      <div class="field"><label>${user ? 'Parolă nouă (opțional)' : 'Parolă'}</label><input name="password" type="password" ${user ? '' : 'required'} minlength="4" /></div>
      ${user ? `<div class="field"><label>Status</label><select name="is_active"><option value="true" ${user.is_active ? 'selected' : ''}>Activ</option><option value="false" ${!user.is_active ? 'selected' : ''}>Dezactivat</option></select></div>` : ''}
      <button class="btn btn-primary" type="submit">Salvează Utilizator</button>
    </form>`
  );

  $('user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    if (payload.is_active !== undefined) payload.is_active = payload.is_active === 'true';
    if (!payload.password) delete payload.password;
    try {
      if (user) await api(`/api/users/${user.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      else await api('/api/users', { method: 'POST', body: JSON.stringify(payload) });
      closeModal();
      showToast('Utilizator salvat.');
      await renderUsers();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

bootstrap();
