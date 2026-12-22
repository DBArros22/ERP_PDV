const STORAGE_KEYS = {
  products: 'erp_web_products_v1',
  sales: 'erp_web_sales_v1',
  peripherals: 'erp_web_peripherals_v1'
};

const DEFAULT_PRODUCTS = [
  { code: '7891000100103', name: 'Arroz Branco Tipo 1 5kg', price: 24.90, stock: 40, promo: 'NONE' },
  { code: '7891000100104', name: 'Feijão Carioca 1kg', price: 8.50, stock: 60, promo: 'LEVE3_PAGUE2' },
  { code: '7891000100105', name: 'Açúcar Refinado 1kg', price: 4.80, stock: 80, promo: 'DESC10_3PLUS' }
];

let products = loadJSON(STORAGE_KEYS.products, DEFAULT_PRODUCTS);
let sales = loadJSON(STORAGE_KEYS.sales, []);
let peripheralsConfig = loadJSON(STORAGE_KEYS.peripherals, {
  scannerMode: 'ENTER_AUTO',
  printerCols: '48',
  pinpadEndpoint: 'local-bridge://pinpad/com3'
});
let cart = [];

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : structuredClone(fallback);
  } catch {
    return structuredClone(fallback);
  }
}

function saveJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function formatBRL(value) {
  return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function setView(viewName) {
  document.querySelectorAll('.view').forEach((el) => el.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach((btn) => btn.classList.remove('active'));

  document.getElementById(`view-${viewName}`).classList.add('active');
  document.getElementById(`tab-${viewName}`).classList.add('active');

  if (viewName === 'pdv') {
    setTimeout(() => document.getElementById('barcode-input').focus(), 30);
  } else if (viewName === 'admin') {
    renderProducts();
  } else if (viewName === 'peripherals') {
    loadPeripheralsForm();
  }
}

function getItemSubtotal(product, qty) {
  const gross = product.price * qty;
  if (product.promo === 'LEVE3_PAGUE2') {
    const freeUnits = Math.floor(qty / 3);
    return (qty - freeUnits) * product.price;
  }
  if (product.promo === 'DESC10_3PLUS' && qty >= 3) {
    return gross * 0.9;
  }
  return gross;
}

document.getElementById('barcode-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('barcode-input');
  const code = input.value.trim();
  input.value = '';
  input.focus();
  if (!code) return;

  const product = products.find((p) => p.code.toLowerCase() === code.toLowerCase());
  const feedback = document.getElementById('pdv-feedback');

  if (!product) {
    feedback.textContent = `Produto não encontrado para o código: ${code}`;
    return;
  }

  const existing = cart.find((item) => item.code === product.code);
  const nextQty = (existing ? existing.qty : 0) + 1;

  if (nextQty > product.stock) {
    feedback.textContent = `Estoque insuficiente para "${product.name}" (disponível: ${product.stock}).`;
    return;
  }

  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({ code: product.code, qty: 1 });
  }

  feedback.textContent = `Bipado: ${product.name} (${formatBRL(product.price)})`;
  renderCart();
});

function changeCartQty(code, delta) {
  const item = cart.find((i) => i.code === code);
  const product = products.find((p) => p.code === code);
  if (!item || !product) return;

  const nextQty = item.qty + delta;
  if (nextQty <= 0) {
    cart = cart.filter((i) => i.code !== code);
  } else if (nextQty > product.stock) {
    document.getElementById('pdv-feedback').textContent = `Limite de estoque (${product.stock}) atingido para ${product.name}.`;
    return;
  } else {
    item.qty = nextQty;
  }
  renderCart();
}

function renderCart() {
  const tbody = document.getElementById('cart-body');
  tbody.innerHTML = '';

  let totalItems = 0;
  let subtotalSum = 0;

  cart.forEach((item) => {
    const product = products.find((p) => p.code === item.code);
    if (!product) return;

    const lineTotal = getItemSubtotal(product, item.qty);
    totalItems += item.qty;
    subtotalSum += lineTotal;

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${product.code}</td>
      <td>${product.name}</td>
      <td>${item.qty}</td>
      <td>${formatBRL(product.price)}</td>
      <td>${formatBRL(lineTotal)}</td>
      <td>
        <button type="button" class="btn ghost small" onclick="changeCartQty('${product.code}', 1)">+</button>
        <button type="button" class="btn ghost small" onclick="changeCartQty('${product.code}', -1)">-</button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  const discount = Math.max(0, Number(document.getElementById('discount-input').value) || 0);
  const finalTotal = Math.max(0, subtotalSum - discount);

  document.getElementById('summary-count').textContent = String(totalItems);
  document.getElementById('summary-total').textContent = formatBRL(finalTotal);
}

function clearCart() {
  cart = [];
  document.getElementById('discount-input').value = '0';
  document.getElementById('pdv-feedback').textContent = 'Cupom limpo.';
  renderCart();
}

function checkoutSale() {
  if (!cart.length) {
    document.getElementById('pdv-feedback').textContent = 'Adicione pelo menos um item antes de finalizar.';
    return;
  }

  let total = 0;
  for (const item of cart) {
    const product = products.find((p) => p.code === item.code);
    if (!product || item.qty > product.stock) {
      document.getElementById('pdv-feedback').textContent = 'Verifique o estoque dos itens antes de concluir.';
      return;
    }
    total += getItemSubtotal(product, item.qty);
  }

  const discount = Math.max(0, Number(document.getElementById('discount-input').value) || 0);
  total = Math.max(0, total - discount);

  cart.forEach((item) => {
    const product = products.find((p) => p.code === item.code);
    product.stock -= item.qty;
  });

  const payment = document.getElementById('payment-method').value;
  const saleRecord = {
    id: `VD-${Date.now().toString().slice(-6)}`,
    at: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    payment,
    total,
    printerCols: peripheralsConfig.printerCols
  };

  sales.unshift(saleRecord);
  sales = sales.slice(0, 10);

  saveJSON(STORAGE_KEYS.products, products);
  saveJSON(STORAGE_KEYS.sales, sales);

  cart = [];
  document.getElementById('discount-input').value = '0';
  document.getElementById('pdv-feedback').textContent = `Venda ${saleRecord.id} concluída (${payment}) - ${formatBRL(total)}.`;
  renderCart();
  renderSalesHistory();
}

function renderSalesHistory() {
  const list = document.getElementById('sales-history');
  list.innerHTML = '';
  if (!sales.length) {
    list.innerHTML = '<li>Nenhuma venda registrada ainda.</li>';
    return;
  }
  sales.forEach((s) => {
    const li = document.createElement('li');
    li.textContent = `${s.id} (${s.at}) • ${s.payment} • ${formatBRL(s.total)}`;
    list.appendChild(li);
  });
}

document.getElementById('product-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = document.getElementById('prod-code').value.trim();
  const name = document.getElementById('prod-name').value.trim();
  const price = Number(document.getElementById('prod-price').value);
  const stock = parseInt(document.getElementById('prod-stock').value, 10);
  const promo = document.getElementById('prod-promo').value;

  if (!code || !name || Number.isNaN(price) || price <= 0 || Number.isNaN(stock) || stock < 0) return;

  const existingIndex = products.findIndex((p) => p.code.toLowerCase() === code.toLowerCase());
  const entry = { code, name, price, stock, promo };

  if (existingIndex >= 0) {
    products[existingIndex] = entry;
  } else {
    products.push(entry);
  }

  saveJSON(STORAGE_KEYS.products, products);
  renderProducts();
  resetProductForm();
});

function editProduct(code) {
  const p = products.find((item) => item.code === code);
  if (!p) return;
  document.getElementById('prod-code').value = p.code;
  document.getElementById('prod-name').value = p.name;
  document.getElementById('prod-price').value = p.price;
  document.getElementById('prod-stock').value = p.stock;
  document.getElementById('prod-promo').value = p.promo;
}

function deleteProduct(code) {
  products = products.filter((p) => p.code !== code);
  saveJSON(STORAGE_KEYS.products, products);
  renderProducts();
}

function resetProductForm() {
  document.getElementById('product-form').reset();
  document.getElementById('prod-stock').value = '50';
}

function renderProducts() {
  const tbody = document.getElementById('products-body');
  tbody.innerHTML = '';
  products.forEach((p) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${p.code}</td>
      <td>${p.name}</td>
      <td>${formatBRL(p.price)}</td>
      <td>${p.stock}</td>
      <td>${p.promo}</td>
      <td>
        <button type="button" class="btn ghost small" onclick="editProduct('${p.code}')">Editar</button>
        <button type="button" class="btn ghost small" onclick="deleteProduct('${p.code}')">Excluir</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function loadPeripheralsForm() {
  document.getElementById('cfg-scanner-mode').value = peripheralsConfig.scannerMode;
  document.getElementById('cfg-printer-cols').value = peripheralsConfig.printerCols;
  document.getElementById('cfg-pinpad-endpoint').value = peripheralsConfig.pinpadEndpoint;
}

document.getElementById('peripherals-form').addEventListener('submit', (e) => {
  e.preventDefault();
  peripheralsConfig = {
    scannerMode: document.getElementById('cfg-scanner-mode').value.trim() || 'ENTER_AUTO',
    printerCols: document.getElementById('cfg-printer-cols').value,
    pinpadEndpoint: document.getElementById('cfg-pinpad-endpoint').value.trim() || 'local-bridge://pinpad/com3'
  };
  saveJSON(STORAGE_KEYS.peripherals, peripheralsConfig);
  document.getElementById('peripherals-status').textContent = 'Parâmetros salvos localmente no navegador.';
});

renderCart();
renderSalesHistory();
renderProducts();
