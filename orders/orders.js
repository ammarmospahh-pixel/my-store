const GOOGLE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxW1GmnHthH7WYKDWArJY1sRXjBSVmDChOyp0PECh-tWwAhDHNZ0AD4f9XIT4uaw-Zz/exec';
const ACCOUNT_SHEET_URL = 'https://script.google.com/macros/s/AKfycbx7000gGWTEiaULB7rJQVTq4RbTtTlyUtazccbt_JfkXTCZwdWRHcJ5r-Egh8Uxg59Q/exec';

function getCurrentUser() {
  try {
    return JSON.parse(localStorage.getItem('currentUser') || 'null');
  } catch (error) {
    console.error('Unable to read current account:', error);
    return null;
  }
}

function isEnglishPage() {
  return document.documentElement.lang.toLowerCase().startsWith('en');
}

function normalizeUserRole(role) {
  return String(role || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

function isAdminUser(user = getCurrentUser()) {
  const role = normalizeUserRole(user?.role);
  const id = normalizeUserRole(user?.id);
  return role.includes('admin')
    || role.includes('ادمن')
    || role.includes('مدير')
    || role.includes('مسؤول')
    || ['administrator', 'owner', 'manager'].includes(role)
    || id === 'admin';
}

function isClientUser(user = getCurrentUser()) {
  const role = normalizeUserRole(user?.role);
  const id = normalizeUserRole(user?.id);
  return role.includes('claint')
    || role.includes('client')
    || role.includes('customer')
    || role.includes('user')
    || role.includes('عميل')
    || role.includes('مستخدم')
    || id === 'claint'
    || id === 'client'
    || !isAdminUser(user);
}

function readOrders() {
  try {
    const orders = JSON.parse(localStorage.getItem('store_orders') || '[]');
    return Array.isArray(orders) ? orders : [];
  } catch (error) {
    console.error('Unable to read invoices:', error);
    return [];
  }
}

function saveOrders(orders) {
  localStorage.setItem('store_orders', JSON.stringify(orders));
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function syncInvoiceWithSheet(params) {
  const url = GOOGLE_SCRIPT_URL;
  return fetch(url, {
    method: 'POST',
    redirect: 'follow',
    cache: 'no-store',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(params)
  })
    .then(async response => {
      if (!response.ok) throw new Error(`Invoice sync failed with status ${response.status}`);
      try {
        const result = await response.json();
        if (result && result.success === false) {
          throw new Error('Google Sheets rejected the invoice action.');
        }
      } catch (parseError) {
        if (parseError.message === 'Google Sheets rejected the invoice action.') throw parseError;
      }
      return response;
    })
    .catch(async error => {
      console.warn('POST invoice sync failed, trying GET:', error);
      const getUrl = `${url}?${new URLSearchParams(params).toString()}`;
      const fallbackResponse = await fetch(getUrl, { redirect: 'follow', cache: 'no-store' });
      if (!fallbackResponse.ok) {
        throw new Error(`Invoice GET sync failed with status ${fallbackResponse.status}`);
      }
      try {
        const result = await fallbackResponse.json();
        if (result && result.success === false) {
          throw new Error('Google Sheets rejected the invoice action.');
        }
      } catch (parseError) {
        if (parseError.message === 'Google Sheets rejected the invoice action.') throw parseError;
      }
      return fallbackResponse;
    });
}

function calculateInvoiceTotals(order) {
  const subtotal = (order.items || []).reduce((sum, item) =>
    sum + Math.max(0, Number(item.price) || 0) * Math.max(1, Number(item.quantity) || 1),
  0);
  const previousBalance = Math.max(0, Number(order.previousBalance) || 0);
  const discount = Math.max(0, Number(order.discount) || 0);
  const due = Math.max(0, subtotal - discount + previousBalance);
  return { subtotal, previousBalance, discount, due };
}

function normalizeInvoiceStatus(status) {
  const value = String(status || '').trim().toLowerCase();
  if (['تم الاستلام', 'delivered', 'تم التسليم', 'مكتمل', 'complete', 'completed'].includes(value)) return 'delivered';
  if (['ملغي', 'ملغى', 'cancelled', 'canceled', 'failed'].includes(value)) return 'cancelled';
  if (['خرج للتوصيل', 'out for delivery', 'out_for_delivery'].includes(value)) return 'out_for_delivery';
  if (['تم قبول الطلب', 'accepted'].includes(value)) return 'accepted';
  if (['جاري المعالجة', 'processing', 'يتم التجهيز', 'تم التجهيز'].includes(value)) return 'processing';
  return 'sent';
}

function parseNumericSheetValue(value) {
  return Math.max(0, Number(String(value ?? 0).replace(/[^\d.-]/g, '')) || 0);
}

async function fetchAccountTotals(accountId) {
  if (!accountId) return { name: '', role: '', previousBalance: 0, discount: 0 };

  const cacheKey = `account_totals_${accountId}`;
  try {
    const response = await fetch(`${ACCOUNT_SHEET_URL}?userId=${encodeURIComponent(accountId)}&_t=${Date.now()}`, {
      cache: 'no-store',
      redirect: 'follow'
    });
    if (response.ok) {
      const data = await response.json();
      let account = null;

      if (Array.isArray(data)) {
        account = data.find(row =>
          String(Array.isArray(row) ? row[0] : row.id || row.userId || '').trim() === String(accountId).trim()
        );
        if (Array.isArray(account)) {
          const totals = {
            name: String(account[2] || '').trim(),
            role: String(account[3] || '').trim(),
            previousBalance: parseNumericSheetValue(account[4]),
            discount: parseNumericSheetValue(account[5])
          };
          localStorage.setItem(cacheKey, JSON.stringify(totals));
            try {
              const currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
              if (currentUser && String(currentUser.id || '').trim() === String(accountId).trim()) {
                if (totals.name) currentUser.name = totals.name;
                if (totals.role) currentUser.role = totals.role;
                currentUser.previousBalance = totals.previousBalance;
                currentUser.discount = totals.discount;
                localStorage.setItem('currentUser', JSON.stringify(currentUser));
              }
            } catch (error) {
              console.warn('Unable to refresh current account totals:', error);
            }
          return totals;
        }
      } else if (data && typeof data === 'object') {
        account = data[accountId] || data.user || null;
      }

      if (account) {
        const totals = {
          name: String(account.name || account.fullName || account.username || (Array.isArray(account) ? account[2] : '') || '').trim(),
          role: String(account.role || account.userRole || account.accountType || (Array.isArray(account) ? account[3] : '') || '').trim(),
          previousBalance: parseNumericSheetValue(
            account.previousBalance
            ?? account.balance
            ?? account.column5
            ?? account['E']
            ?? (Array.isArray(account) ? account[4] : 0)
            ?? Object.values(account)[4]
          ),
          discount: parseNumericSheetValue(
            account.discount
            ?? account.accountDiscount
            ?? account.column6
            ?? account['F']
            ?? (Array.isArray(account) ? account[5] : 0)
            ?? Object.values(account)[5]
          )
        };
        localStorage.setItem(cacheKey, JSON.stringify(totals));
        try {
          const currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
          if (currentUser && String(currentUser.id || '').trim() === String(accountId).trim()) {
            currentUser.previousBalance = totals.previousBalance;
            currentUser.discount = totals.discount;
            localStorage.setItem('currentUser', JSON.stringify(currentUser));
          }
        } catch (error) {
          console.warn('Unable to refresh current account totals:', error);
        }
        return totals;
      }
    }
  } catch (error) {
    console.warn('Unable to fetch account totals from ID sheet:', error);
  }

  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
    if (cached) {
      return {
        name: String(cached.name || ''),
        role: String(cached.role || ''),
        previousBalance: parseNumericSheetValue(cached.previousBalance),
        discount: parseNumericSheetValue(cached.discount)
      };
    }
  } catch (error) {
    console.warn('Unable to read cached account totals:', error);
  }

  return { previousBalance: 0, discount: 0 };
}

function normalizeSheetInvoice(invoice) {
  const invoiceCode = String(invoice.invoiceCode || invoice.id || '').trim();
  if (!invoiceCode) return null;
  const currentUser = getCurrentUser();
  const sheetCustomerId = String(invoice.userId || invoice.customerId || '').trim();
  const customerId = sheetCustomerId || (isAdminUser(currentUser) ? '' : String(currentUser?.id || ''));
  const totalPrice = Number(String(invoice.totalPrice || invoice.total || 0).replace(/[^\d.-]/g, '')) || 0;
  const previousBalance = Number(String(invoice.previousBalance || 0).replace(/[^\d.-]/g, '')) || 0;
  const discount = Number(String(invoice.discount || 0).replace(/[^\d.-]/g, '')) || 0;
  const status = normalizeInvoiceStatus(invoice.status);
  const itemsString = String(invoice.items || invoice.itemsString || '').trim();
  const dueTotal = Number(String(invoice.dueTotal || invoice.totalPrice || invoice.total || 0).replace(/[^\d.-]/g, '')) || 0;
  let sheetItems = [];
  if (invoice.itemsJson) {
    try {
      const parsedItems = JSON.parse(String(invoice.itemsJson));
      if (Array.isArray(parsedItems)) sheetItems = parsedItems;
    } catch (error) {
      console.warn('Unable to parse invoice items:', error);
    }
  }
  if (!sheetItems.length) {
    const productNames = String(invoice.productNames || '').split('|').map(value => value.trim()).filter(Boolean);
    const quantities = String(invoice.quantities || '').split('|').map(value => Number(value.trim()) || 1);
    const unitPrices = String(invoice.unitPrices || '').split('|').map(value =>
      Number(String(value).replace(/[^\d.-]/g, '')) || 0
    );
    if (productNames.length) {
      sheetItems = productNames.map((name, index) => ({
        id: `${invoiceCode}-${index + 1}`,
        name,
        nameEn: name,
        quantity: quantities[index] || 1,
        price: unitPrices[index] || 0
      }));
    }
  }
  if (!sheetItems.length && itemsString) {
    sheetItems = itemsString.split('|').map((entry, index) => {
      const detailedMatch = entry.trim().match(/^(.+?)\s*—\s*الكمية:\s*(\d+)\s*—\s*السعر:\s*([\d.]+)\s*—\s*الإجمالي:\s*[\d.]+/);
      if (detailedMatch) {
        return {
          id: `${invoiceCode}-${index + 1}`,
          name: detailedMatch[1].trim(),
          nameEn: detailedMatch[1].trim(),
          quantity: Number(detailedMatch[2]) || 1,
          price: Number(detailedMatch[3]) || 0
        };
      }
      const match = entry.trim().match(/^(.+?)\s*(?:×|x)\s*(\d+)$/i);
      if (match) {
        return {
          id: `${invoiceCode}-${index + 1}`,
          name: match[1].trim(),
          nameEn: match[1].trim(),
          quantity: Number(match[2]) || 1,
          price: 0
        };
      }
      return {
        id: `${invoiceCode}-${index + 1}`,
        name: entry.trim(),
        nameEn: entry.trim(),
        quantity: 1,
        price: 0
      };
    });
  }
  const items = sheetItems.length
    ? sheetItems
    : [];
  return {
    id: invoiceCode,
    createdAt: invoice.invoiceDate || invoice.date || '',
    customerId,
    customerName: String(invoice.customerName || invoice.name || (isAdminUser(currentUser) ? '' : currentUser?.name || '')),
    phone: String(invoice.phone || ''),
    location: String(invoice.location || ''),
    previousBalance,
    discount,
    status,
    timeline: [{ status, at: invoice.date || new Date().toISOString() }],
    items,
    subtotal: totalPrice,
    dueTotal,
    total: dueTotal
  };
}

async function fetchPreviousInvoices() {
  const user = getCurrentUser();
  const userId = String(user?.id || '').trim();
  if (!userId && !isAdminUser(user)) return;

  try {
    const query = isAdminUser(user)
      ? `action=list&_t=${Date.now()}`
      : `userId=${encodeURIComponent(userId)}&_t=${Date.now()}`;
    const response = await fetch(`${GOOGLE_SCRIPT_URL}?${query}`, {
      cache: 'no-store',
      redirect: 'follow'
    });
    if (!response.ok) throw new Error(`Invoice request failed with status ${response.status}`);

    const data = await response.json();
    if (!Array.isArray(data)) return;

    const sheetInvoices = data.map(normalizeSheetInvoice).filter(Boolean);
    const sheetInvoicesById = new Map(
      sheetInvoices.map(invoice => [String(invoice.id || ''), invoice])
    );
    const visibleInvoices = Array.from(sheetInvoicesById.values());

    const accountIds = new Set();
    visibleInvoices.forEach(order => {
      if (order.customerId) accountIds.add(String(order.customerId).trim());
    });
    await Promise.all(Array.from(accountIds).map(async accountId => {
      const totals = await fetchAccountTotals(accountId);
      visibleInvoices.forEach(order => {
        if (String(order.customerId || '').trim() === accountId) {
          order.previousBalance = totals.previousBalance;
          order.discount = totals.discount;
          const subtotal = (order.items || []).reduce((sum, item) =>
            sum + parseNumericSheetValue(item.price) * Math.max(1, Number(item.quantity) || 1),
          0);
          order.subtotal = subtotal;
          order.dueTotal = Math.max(0, subtotal - totals.discount + totals.previousBalance);
          order.total = order.dueTotal;
        }
      });
    }));

    saveOrders(visibleInvoices);
    localStorage.setItem(`invoicesHistory_${userId}`, JSON.stringify(sheetInvoices));
    renderOrders();
  } catch (error) {
    console.warn('Could not refresh previous invoices from Google Sheets:', error);
    saveOrders([]);
    localStorage.setItem(`invoicesHistory_${userId}`, '[]');
    renderOrders();
  }
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(isEnglishPage() ? 'en-US' : 'ar-EG');
}

function statusLabel(status) {
  const labels = isEnglishPage()
    ? {
        sent: 'Order sent',
        accepted: 'Order accepted',
        processing: 'Processing',
        out_for_delivery: 'Out for delivery',
        delivered: 'Delivered',
        cancelled: 'Cancelled'
      }
    : {
        sent: 'تم إرسال الطلب',
        accepted: 'تم قبول الطلب',
        processing: 'جاري المعالجة',
        out_for_delivery: 'خرج للتوصيل',
        delivered: 'تم التسليم',
        cancelled: 'ملغي'
      };
  return labels[status] || labels.sent;
}

function getVisibleOrders() {
  const user = getCurrentUser();
  const admin = isAdminUser(user);
  const accountId = user ? String(user.id || '') : '';
  const search = document.getElementById('orders-search').value.trim().toLowerCase();
  const status = document.getElementById('orders-status-filter').value;

  return readOrders().filter(order => {
    if (!admin && accountId && String(order.customerId || '') !== accountId) {
      return false;
    }
    if (!admin && !accountId && order.customerId) return false;
    if (status && order.status !== status) return false;
    const haystack = [
      order.id,
      order.customerName,
      order.phone,
      order.location,
      ...(order.items || []).map(item => item.name || item.nameEn || '')
    ].join(' ').toLowerCase();
    return !search || haystack.includes(search);
  });
}

function renderOrders() {
  const list = document.getElementById('orders-list');
  const statusText = document.getElementById('orders-status');
  const orders = getVisibleOrders();
  list.replaceChildren();

  if (statusText) {
    statusText.textContent = isEnglishPage() ? `${orders.length} invoice(s)` : `${orders.length} فاتورة`;
  }

  if (orders.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'invoice-empty';
    empty.textContent = isEnglishPage() ? 'No invoices match your search.' : 'لا توجد فواتير مطابقة للبحث.';
    list.appendChild(empty);
    return;
  }

  const english = isEnglishPage();
  const user = getCurrentUser();
  const isAdmin = isAdminUser(user);
  orders.forEach(order => {
    const card = document.createElement('article');
    card.className = 'invoice-card';
    card.dataset.orderId = order.id;

    const subtotal = (order.items || []).reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 1), 0);
    const discount = Number(order.discount || 0);
    const previousBalance = Number(order.previousBalance || 0);
    const due = subtotal - discount + previousBalance;

    card.innerHTML = `
      <div class="invoice-card-header">
        <div>
          <h3>${english ? 'Invoice' : 'فاتورة'} ${order.id}</h3>
          <p class="invoice-date">${formatDate(order.createdAt)}</p>
        </div>
        ${isAdmin ? `
          <select class="invoice-status" data-order-status="${order.id}" aria-label="${english ? 'Invoice status' : 'حالة الفاتورة'}">
            <option value="sent">${statusLabel('sent')}</option>
            <option value="accepted">${statusLabel('accepted')}</option>
            <option value="processing">${statusLabel('processing')}</option>
            <option value="out_for_delivery">${statusLabel('out_for_delivery')}</option>
            <option value="delivered">${statusLabel('delivered')}</option>
            <option value="cancelled">${statusLabel('cancelled')}</option>
          </select>
        ` : `<strong class="invoice-status-label">${statusLabel(order.status || 'sent')}</strong>`}
      </div>
      <div class="invoice-body">
        <p><strong>${english ? 'Customer:' : 'العميل:'}</strong> ${order.customerName || (english ? 'Guest' : 'زائر')}</p>
        <p><strong>${english ? 'Account ID:' : 'كود الحساب:'}</strong> ${order.customerId || '—'}</p>
        <p><strong>${english ? 'Phone:' : 'الهاتف:'}</strong> ${order.phone || '—'}</p>
        ${order.location ? `<p><strong>${english ? 'Location:' : 'الموقع:'}</strong> ${order.location}</p>` : ''}
        <table class="invoice-items">
          <thead><tr><th>${english ? 'Product' : 'الصنف'}</th><th>${english ? 'Qty' : 'العدد'}</th><th>${english ? 'Unit price' : 'السعر'}</th><th>${english ? 'Subtotal' : 'الإجمالي'}</th>${isAdmin ? `<th>${english ? 'Action' : 'إجراء'}</th>` : ''}</tr></thead>
          <tbody>${(order.items || []).map((item, itemIndex) => {
            const name = english ? (item.nameEn || item.name || 'Product') : (item.name || item.nameEn || 'منتج');
            const quantity = Number(item.quantity || 1);
            const price = Number(item.price || 0);
            return `<tr data-item-index="${itemIndex}">
              <td>${escapeHtml(name)}</td>
              <td>${isAdmin ? `<input class="admin-item-quantity" type="number" min="1" step="1" value="${quantity}" data-order-id="${escapeHtml(order.id)}" data-item-index="${itemIndex}" aria-label="${english ? 'Quantity' : 'الكمية'}">` : quantity}</td>
              <td>${isAdmin ? `<input class="admin-item-price" type="number" min="0" step="0.01" value="${price}" data-order-id="${escapeHtml(order.id)}" data-item-index="${itemIndex}" aria-label="${english ? 'Price' : 'السعر'}">` : price.toLocaleString(english ? 'en-US' : 'ar-EG')}</td>
              <td>${(price * quantity).toLocaleString(english ? 'en-US' : 'ar-EG')}</td>
              ${isAdmin ? `<td><button type="button" class="admin-remove-item" data-remove-item-order="${escapeHtml(order.id)}" data-item-index="${itemIndex}">${english ? 'Remove' : 'حذف'}</button></td>` : ''}
            </tr>`;
          }).join('')}</tbody>
        </table>
        <div class="invoice-totals">
          <span>${english ? 'Previous balance' : 'الرصيد السابق'}<strong>${previousBalance.toLocaleString(english ? 'en-US' : 'ar-EG')} ${english ? 'EGP' : 'ج.م'}</strong></span>
          <span>${english ? 'Discount' : 'الخصم'}<strong>${discount.toLocaleString(english ? 'en-US' : 'ar-EG')} ${english ? 'EGP' : 'ج.م'}</strong></span>
          <span>${english ? 'Due total' : 'الإجمالي المستحق'}<strong>${due.toLocaleString(english ? 'en-US' : 'ar-EG')} ${english ? 'EGP' : 'ج.م'}</strong></span>
        </div>
      </div>
      <div class="invoice-actions">
        ${isAdmin ? `<button type="button" class="admin-save-order" data-save-order="${escapeHtml(order.id)}">${english ? 'Save changes' : 'حفظ التعديلات'}</button>
        <button type="button" class="admin-delete-order" data-delete-order="${escapeHtml(order.id)}">${english ? 'Delete order' : 'حذف الأوردر'}</button>` : ''}
        <button type="button" data-print-order="${order.id}">${english ? 'Print invoice' : 'طباعة الفاتورة'}</button>
      </div>
    `;
    const statusSelect = card.querySelector('[data-order-status]');
    if (statusSelect) statusSelect.value = order.status || 'sent';
    list.appendChild(card);
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  const user = getCurrentUser();
  const english = isEnglishPage();
  if (!user) {
    window.location.href = english ? '../id/id-en.html' : '../id/id.html';
    return;
  }

  document.querySelectorAll('[data-orders-logout]').forEach(button => {
    button.addEventListener('click', () => {
      localStorage.removeItem('currentUser');
      localStorage.removeItem('pending_customer_profile');
      localStorage.removeItem('customer_checkout_profile');
      window.location.href = english ? '../id/id-en.html' : '../id/id.html';
    });
  });

  const initialComplaintsPanel = document.getElementById('complaints-panel');
  if (initialComplaintsPanel) initialComplaintsPanel.hidden = true;

  const adminUser = isAdminUser(user);
  document.querySelectorAll('[data-invoice-name]').forEach(node => {
    node.textContent = adminUser
      ? (english ? 'Administrator' : 'الأدمن')
      : (user.name || (english ? 'Customer' : 'عميل'));
  });
  document.querySelectorAll('[data-invoice-id]').forEach(node => {
    node.textContent = adminUser
      ? (english ? 'All customers' : 'جميع العملاء')
      : (user.id || '—');
  });

  const headerAccount = document.querySelector('[data-header-account]');
  const headerName = document.querySelector('[data-header-name]');
  const headerId = document.querySelector('[data-header-id]');
  if (headerAccount) headerAccount.hidden = false;
  if (headerName) headerName.textContent = adminUser
    ? (english ? 'Administrator' : 'الأدمن')
    : (user.name || (english ? 'Customer' : 'عميل'));
  if (headerId) headerId.textContent = adminUser
    ? (english ? 'All invoices' : 'كل الفواتير')
    : (user.id ? `${english ? 'ID:' : 'الكود:'} ${user.id}` : '');

  const complaintName = document.getElementById('complaint-name');
  const complaintPhone = document.getElementById('complaint-phone');
  if (complaintName) complaintName.value = user.name || '';
  if (complaintPhone) {
    let savedPhone = localStorage.getItem(`phone_${user.id}`) || '';
    if (!savedPhone) {
      try {
        const checkoutProfile = JSON.parse(localStorage.getItem('customer_checkout_profile') || 'null');
        savedPhone = checkoutProfile?.phone || '';
      } catch (error) {
        console.error('Unable to read saved phone:', error);
      }
    }
    complaintPhone.value = savedPhone;
  }

  const balanceKey = `previous_balance_${user.id}`;
  const discountKey = `discount_${user.id}`;
  const accountTotals = await fetchAccountTotals(user.id);
  if (!adminUser && accountTotals.name) {
    user.name = accountTotals.name;
    localStorage.setItem('currentUser', JSON.stringify(user));
  }
  document.querySelectorAll('[data-invoice-name]').forEach(node => {
    node.textContent = adminUser
      ? (english ? 'Administrator' : 'الأدمن')
      : (user.name || (english ? 'Customer' : 'عميل'));
  });
  if (headerName) {
    headerName.textContent = adminUser
      ? (english ? 'Administrator' : 'الأدمن')
      : (user.name || (english ? 'Customer' : 'عميل'));
  }
  const previousBalance = parseNumericSheetValue(
    accountTotals.previousBalance
    ?? user.previousBalance
    ?? localStorage.getItem(balanceKey)
  );
  const discount = parseNumericSheetValue(
    accountTotals.discount
    ?? user.discount
    ?? localStorage.getItem(discountKey)
  );
  localStorage.setItem(balanceKey, String(previousBalance));
  localStorage.setItem(discountKey, String(discount));
  const balanceNode = document.getElementById('previous-balance');
  const discountNode = document.getElementById('account-discount');
  if (balanceNode) balanceNode.textContent = `${previousBalance.toLocaleString(english ? 'en-US' : 'ar-EG')} ${english ? 'EGP' : 'ج.م'}`;
  if (discountNode) discountNode.textContent = `${discount.toLocaleString(english ? 'en-US' : 'ar-EG')} ${english ? 'EGP' : 'ج.م'}`;

  document.getElementById('orders-search')?.addEventListener('input', renderOrders);
  document.getElementById('orders-status-filter')?.addEventListener('change', renderOrders);
  document.getElementById('print-visible-orders')?.addEventListener('click', () => window.print());

  document.getElementById('orders-list')?.addEventListener('change', event => {
    if (!(event.target instanceof HTMLSelectElement)) return;
    const orderId = event.target.dataset.orderStatus;
    const orders = readOrders();
    const order = orders.find(item => item.id === orderId);
    if (!order) return;
    order.status = event.target.value;
    order.timeline = Array.isArray(order.timeline) ? order.timeline : [];
    if (!order.timeline.some(step => step.status === order.status)) {
      order.timeline.push({ status: order.status, at: new Date().toISOString() });
    }
    saveOrders(orders);
    syncInvoiceWithSheet({
      action: 'updateStatus',
      invoiceCode: orderId,
      status: order.status,
      userId: order.customerId || ''
    }).then(() => fetchPreviousInvoices());
    renderOrders();
  });

  function renderTracking() {
    const panel = document.getElementById('tracking-panel');
    const content = document.getElementById('tracking-content');
    if (!panel || !content) return;

    const latestOrder = readOrders().find(order => String(order.customerId || '') === String(user.id || ''));
    panel.hidden = false;
    if (!latestOrder) {
      content.innerHTML = `<p>${english ? 'No order is available to track.' : 'لا يوجد طلب متاح لمتابعته.'}</p>`;
      return;
    }

    const steps = ['sent', 'accepted', 'processing', 'out_for_delivery', 'delivered'];
    if (latestOrder.status === 'cancelled') {
      content.innerHTML = `<div class="tracking-order cancelled"><strong>${english ? 'Cancelled' : 'ملغي'}</strong><span>${latestOrder.id}</span></div>`;
      return;
    }

    const timeline = Array.isArray(latestOrder.timeline) ? latestOrder.timeline : [];
    const currentStatus = latestOrder.status || 'sent';
    content.innerHTML = `
      <p class="tracking-order-id">${english ? 'Order:' : 'الطلب:'} <strong>${latestOrder.id}</strong></p>
      <ol class="tracking-steps">
        ${steps.map(step => {
          const stepTime = timeline.find(item => item.status === step);
          const stepIndex = steps.indexOf(step);
          const currentIndex = steps.indexOf(currentStatus);
          const state = stepIndex < currentIndex ? 'complete' : stepIndex === currentIndex ? 'current' : 'upcoming';
          return `
            <li class="${state}">
              <span class="tracking-dot"></span>
              <strong>${statusLabel(step)}</strong>
              <small>${stepTime?.at ? formatDate(stepTime.at) : '—'}</small>
            </li>
          `;
        }).join('')}
      </ol>
    `;
  }

  function setActiveServiceButton(activeId) {
    ['show-invoices-button', 'complaints-button', 'tracking-button'].forEach(id => {
      const button = document.getElementById(id);
      if (!button) return;
      const active = id === activeId;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-expanded', String(active));
    });
  }

  document.getElementById('show-invoices-button')?.addEventListener('click', () => {
    const invoicesPanel = document.getElementById('invoices-panel');
    const trackingPanel = document.getElementById('tracking-panel');
    const complaintsPanel = document.getElementById('complaints-panel');
    const shouldOpen = invoicesPanel.hidden;
    invoicesPanel.hidden = !shouldOpen;
    if (trackingPanel) trackingPanel.hidden = true;
    if (complaintsPanel) complaintsPanel.hidden = true;
    setActiveServiceButton(shouldOpen ? 'show-invoices-button' : '');
    document.querySelector('.orders-toolbar')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  document.getElementById('complaints-button')?.addEventListener('click', () => {
    const invoicesPanel = document.getElementById('invoices-panel');
    const trackingPanel = document.getElementById('tracking-panel');
    const complaintsPanel = document.getElementById('complaints-panel');
    const shouldOpen = complaintsPanel.hidden;
    if (invoicesPanel) invoicesPanel.hidden = true;
    if (trackingPanel) trackingPanel.hidden = true;
    if (complaintsPanel) {
      complaintsPanel.hidden = !shouldOpen;
      if (shouldOpen) complaintsPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setActiveServiceButton(shouldOpen ? 'complaints-button' : '');
  });

  document.getElementById('complaints-form')?.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const name = String(formData.get('name') || '').trim();
    const phone = String(formData.get('phone') || '').trim();
    const type = String(formData.get('type') || '').trim();
    const messageText = String(formData.get('message') || '').trim();

    if (!name || !phone || !messageText) {
      document.getElementById('orders-status').textContent = english
        ? 'Please complete all complaint fields.'
        : 'يرجى إكمال جميع حقول الرسالة.';
      return;
    }

    localStorage.setItem(`phone_${user.id}`, phone);
    const message = english
      ? [
          `${type} - Al Sheikh Store`,
          `Name: ${name}`,
          `Phone: ${phone}`,
          `Account ID: ${user.id || ''}`,
          '',
          messageText
        ].join('\n')
      : [
          `${type} - متجر الشيخ`,
          `الاسم: ${name}`,
          `رقم التليفون: ${phone}`,
          `كود الحساب: ${user.id || ''}`,
          '',
          messageText
        ].join('\n');
    window.location.href = `https://wa.me/201012750891?text=${encodeURIComponent(message)}`;
  });

  document.getElementById('tracking-button')?.addEventListener('click', () => {
    const trackingPanel = document.getElementById('tracking-panel');
    const complaintsPanel = document.getElementById('complaints-panel');
    const shouldOpen = trackingPanel.hidden;
    document.getElementById('invoices-panel').hidden = true;
    if (complaintsPanel) complaintsPanel.hidden = true;
    trackingPanel.hidden = !shouldOpen;
    setActiveServiceButton(shouldOpen ? 'tracking-button' : '');
    if (shouldOpen) renderTracking();
  });

  document.getElementById('orders-list')?.addEventListener('click', event => {
    if (!(event.target instanceof HTMLElement)) return;
    const removeButton = event.target.closest('[data-remove-item-order]');
    if (removeButton) {
      const orderId = removeButton.dataset.removeItemOrder;
      const itemIndex = Number(removeButton.dataset.itemIndex);
      const orders = readOrders();
      const order = orders.find(item => item.id === orderId);
      if (!order || !Array.isArray(order.items)) return;
      if (!window.confirm(english ? 'Remove this product from the order?' : 'هل تريد حذف هذا المنتج من الأوردر؟')) return;
      const removedItem = order.items[itemIndex];
      order.items.splice(itemIndex, 1);
      const totals = calculateInvoiceTotals(order);
      order.subtotal = totals.subtotal;
      order.dueTotal = totals.due;
      order.total = totals.due;
      order.updatedAt = new Date().toISOString();
      saveOrders(orders);

      try {
        const historyKey = `invoicesHistory_${order.customerId}`;
        const history = JSON.parse(localStorage.getItem(historyKey) || '[]');
        if (Array.isArray(history)) {
          const historyIndex = history.findIndex(invoice =>
            String(invoice.invoiceCode || invoice.id) === String(orderId)
          );
          if (historyIndex >= 0) {
            history[historyIndex] = {
              ...history[historyIndex],
              invoiceCode: orderId,
              status: order.status,
              previousBalance: order.previousBalance,
              discount: order.discount,
              subtotal: order.subtotal,
              dueTotal: order.dueTotal,
              totalPrice: order.dueTotal,
              itemsString: order.items.map(item =>
                `${item.name || item.nameEn || 'Product'} × ${item.quantity}`
              ).join(' | '),
              itemsJson: JSON.stringify(order.items)
            };
            localStorage.setItem(historyKey, JSON.stringify(history));
          }
        }
      } catch (historyError) {
        console.warn('Unable to update local invoice item history:', historyError);
      }
      syncInvoiceWithSheet({
        action: 'deleteItem',
        invoiceCode: orderId,
        userId: order.customerId || '',
        itemIndex: String(itemIndex),
        itemsJson: JSON.stringify(order.items),
        itemName: removedItem?.name || removedItem?.nameEn || '',
        discount: String(order.discount || 0),
        previousBalance: String(order.previousBalance || 0),
        subtotal: String(order.subtotal || 0),
        dueTotal: String(order.dueTotal || 0),
        total: String(order.total || 0)
      }).then(() => fetchPreviousInvoices());
      renderOrders();
      return;
    }

    const saveButton = event.target.closest('[data-save-order]');
    if (saveButton) {
      const orderId = saveButton.dataset.saveOrder;
      const card = saveButton.closest('.invoice-card');
      const orders = readOrders();
      const order = orders.find(item => item.id === orderId);
      if (!card || !order) return;

      order.items = (order.items || []).map((item, itemIndex) => {
        const quantityInput = card.querySelector(`.admin-item-quantity[data-item-index="${itemIndex}"]`);
        const priceInput = card.querySelector(`.admin-item-price[data-item-index="${itemIndex}"]`);
        return {
          ...item,
          quantity: Math.max(1, Math.floor(Number(quantityInput?.value) || 1)),
          price: Math.max(0, Number(priceInput?.value) || 0)
        };
      });
      const totals = calculateInvoiceTotals(order);
      order.subtotal = totals.subtotal;
      order.dueTotal = totals.due;
      order.total = totals.due;
      order.updatedAt = new Date().toISOString();
      saveOrders(orders);

      try {
        const customerHistoryKey = `invoicesHistory_${order.customerId}`;
        const customerHistory = JSON.parse(localStorage.getItem(customerHistoryKey) || '[]');
        const history = Array.isArray(customerHistory) ? customerHistory : [];
        const historyIndex = history.findIndex(invoice => String(invoice.invoiceCode || invoice.id) === String(orderId));
        const updatedHistoryInvoice = {
          invoiceCode: orderId,
          date: order.createdAt,
          customerId: order.customerId,
          customerName: order.customerName,
          phone: order.phone,
          location: order.location,
          status: order.status,
          previousBalance: order.previousBalance,
          discount: order.discount,
          totalPrice: totals.due,
          subtotal: totals.subtotal,
          dueTotal: totals.due,
          itemsString: order.items.map(item =>
            `${item.name || item.nameEn || 'Product'} × ${item.quantity}`
          ).join(' | '),
          itemsJson: JSON.stringify(order.items)
        };
        if (historyIndex >= 0) history[historyIndex] = updatedHistoryInvoice;
        else history.unshift(updatedHistoryInvoice);
        localStorage.setItem(customerHistoryKey, JSON.stringify(history));
      } catch (historyError) {
        console.warn('Unable to update customer invoice history:', historyError);
      }

      syncInvoiceWithSheet({
        action: 'updateInvoice',
        invoiceCode: orderId,
        userId: order.customerId || '',
        discount: String(order.discount),
        previousBalance: String(order.previousBalance || 0),
        subtotal: String(totals.subtotal),
        total: String(totals.due),
        dueTotal: String(totals.due),
        itemsJson: JSON.stringify(order.items)
      }).then(async () => {
        await fetchPreviousInvoices();
        document.getElementById('orders-status').textContent = english
          ? 'Order changes saved in Google Sheets.'
          : 'تم حفظ تعديلات الأوردر في Google Sheets.';
        window.dispatchEvent(new CustomEvent('invoice-updated', {
          detail: { invoiceId: orderId, order }
        }));
        renderOrders();
      }).catch(error => {
        console.error('Unable to save invoice changes:', error);
        document.getElementById('orders-status').textContent = english
          ? 'Could not save changes to Google Sheets.'
          : 'تعذر حفظ التعديلات في Google Sheets.';
      });
      return;
    }

    const deleteButton = event.target.closest('[data-delete-order]');
    if (deleteButton) {
      const orderId = deleteButton.dataset.deleteOrder;
      if (!window.confirm(english ? 'Delete this entire order?' : 'هل تريد حذف الأوردر بالكامل؟')) return;
      const orders = readOrders();
      const order = orders.find(item => item.id === orderId);
      const remainingOrders = orders.filter(item => item.id !== orderId);
      saveOrders(remainingOrders);
      syncInvoiceWithSheet({
        action: 'delete',
        invoiceCode: orderId,
        userId: order?.customerId || ''
      });
      document.getElementById('orders-status').textContent = english ? 'Order deleted.' : 'تم حذف الأوردر.';
      renderOrders();
      return;
    }

    const button = event.target.closest('[data-print-order]');
    if (!button) return;
    const orderId = button.dataset.printOrder;
    document.querySelectorAll('.invoice-card').forEach(card => {
      card.style.display = card.dataset.orderId === orderId ? '' : 'none';
    });
    window.print();
    document.querySelectorAll('.invoice-card').forEach(card => { card.style.display = ''; });
  });

  renderOrders();
  fetchPreviousInvoices();

  window.addEventListener('storage', event => {
    if (event.key === 'store_orders' || event.key?.startsWith('invoicesHistory_')) {
      renderOrders();
      fetchPreviousInvoices();
    }
    if (event.key === 'currentUser') {
      window.location.reload();
    }
  });

  window.addEventListener('invoice-updated', event => {
    const invoiceId = event.detail?.invoiceId;
    if (!invoiceId) return;
    renderOrders();
  });

  window.setInterval(() => {
    fetchPreviousInvoices();
  }, 15000);
});