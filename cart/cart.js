const CART_STORAGE_KEY = 'cart_items';
const WHATSAPP_PHONE = '201012750891';
const GOOGLE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxW1GmnHthH7WYKDWArJY1sRXjBSVmDChOyp0PECh-tWwAhDHNZ0AD4f9XIT4uaw-Zz/exec';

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

function getCartStorageKey() {
  try {
    const currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
    const accountId = currentUser && String(currentUser.id || '').trim();
    return accountId ? `cart_items_${accountId}` : CART_STORAGE_KEY;
  } catch (error) {
    console.error('Unable to determine the account cart:', error);
    return CART_STORAGE_KEY;
  }
}

function isEnglishPage() {
  return document.documentElement.lang.toLowerCase().startsWith('en');
}

function readCart() {
  try {
    const parsed = JSON.parse(localStorage.getItem(getCartStorageKey()) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error('Unable to read cart:', error);
    return [];
  }
}

function getProductKey(product) {
  return String(product.id || product.name || '').trim();
}

function getProductPrice(product) {
  const value = Number(String(product.price || '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(value) ? value : 0;
}

function updateAccountLink() {
  try {
    const currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
    document.querySelectorAll('[data-orders-link]').forEach(link => {
      link.hidden = !currentUser;
    });
    document.querySelectorAll('[data-account-logout]').forEach(button => {
      button.hidden = !currentUser;
    });
    document.querySelectorAll('[data-account-link]').forEach(link => {
      link.hidden = Boolean(currentUser);
    });
    document.querySelectorAll('[data-account-name]').forEach(nameElement => {
      nameElement.hidden = !currentUser;
    });
    if (!currentUser || (!currentUser.name && !currentUser.id)) {
      document.querySelectorAll('[data-account-link]').forEach(link => {
        link.textContent = isEnglishPage() ? 'My Account' : 'حسابي';
        link.hidden = false;
      });
      document.querySelectorAll('[data-account-name]').forEach(nameElement => {
        nameElement.hidden = true;
      });
      return;
    }
    const name = String(currentUser.name || '').trim();
    const id = String(currentUser.id || '').trim();
    document.querySelectorAll('[data-account-name]').forEach(nameElement => {
      nameElement.textContent = name && id ? `${name} — ${id}` : name || id;
    });
  } catch (error) {
    console.error('Unable to read current account:', error);
  }
}

function getCustomerProfile() {
  let currentUser = null;
  let pendingProfile = null;
  let checkoutProfile = null;
  try {
    currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
  } catch (error) {
    console.error('Unable to read current account:', error);
  }
  try {
    pendingProfile = JSON.parse(localStorage.getItem('pending_customer_profile') || 'null');
  } catch (error) {
    console.error('Unable to read pending customer profile:', error);
  }
  try {
    checkoutProfile = JSON.parse(localStorage.getItem('customer_checkout_profile') || 'null');
  } catch (error) {
    console.error('Unable to read checkout customer profile:', error);
  }
  return {
    name: checkoutProfile?.name || currentUser?.name || pendingProfile?.name || '',
    id: checkoutProfile?.id || currentUser?.id || '',
    phone: checkoutProfile?.phone || currentUser?.phone || pendingProfile?.phone || '',
    location: checkoutProfile?.location || currentUser?.location || pendingProfile?.location || '',
    previousBalance: Number(currentUser?.previousBalance ?? 0) || 0,
    discount: Number(currentUser?.discount ?? 0) || 0
  };
}

function isValidPhone(phone) {
  const digits = phone.replace(/[^\d]/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function isValidMapsLink(link) {
  try {
    const url = new URL(link);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    return host === 'maps.google.com'
      || host === 'www.google.com'
      || host === 'maps.app.goo.gl'
      || host.endsWith('.google.com');
  } catch (_error) {
    return false;
  }
}

function formatImageUrl(url) {
  if (!url) return '';
  const trimmed = String(url).trim();
  const match = trimmed.match(/https:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=)([^/?]+)/);
  return match ? `https://lh3.googleusercontent.com/d/${match[1]}` : trimmed;
}

function showStatus(message, isError = false) {
  const status = document.getElementById('cart-status');
  if (!status) return;
  status.textContent = message;
  status.classList.toggle('is-error', isError);
  status.hidden = false;
}

function saveCart(cart) {
  localStorage.setItem(getCartStorageKey(), JSON.stringify(cart));
  renderCart();
}

function renderCart() {
  const cart = readCart();
  const itemsContainer = document.getElementById('cart-items');
  const countElement = document.getElementById('cart-total-count');
  const priceElement = document.getElementById('cart-total-price');
  const checkoutButton = document.getElementById('checkout-cart');
  const clearButton = document.getElementById('clear-cart');
  if (!itemsContainer || !countElement || !priceElement) return;

  document.querySelectorAll('[data-cart-count]').forEach(node => {
    node.textContent = String(cart.reduce((total, item) => total + Math.max(1, Number(item.quantity) || 1), 0));
  });

  const english = isEnglishPage();
  itemsContainer.replaceChildren();

  if (cart.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'cart-empty';
    empty.textContent = english ? 'Your cart is empty.' : 'سلة التسوق فارغة.';
    itemsContainer.appendChild(empty);
  } else {
    cart.forEach(item => {
      const quantity = Math.max(1, Number(item.quantity) || 1);
      const price = getProductPrice(item);
      const key = getProductKey(item);
      const name = english ? (item.nameEn || item.name || 'Product') : (item.name || item.nameEn || 'منتج');
      const imageUrl = formatImageUrl(item.image || item.imageUrl || '');

      const row = document.createElement('article');
      row.className = 'cart-item';
      row.dataset.productId = key;

      const image = document.createElement('img');
      image.className = 'cart-item-image';
      image.src = imageUrl || '';
      image.alt = name;
      if (!imageUrl) image.hidden = true;
      if (imageUrl) {
        image.addEventListener('error', () => { image.hidden = true; });
      }

      const details = document.createElement('div');
      details.className = 'cart-item-details';
      const title = document.createElement('h3');
      title.textContent = name;
      const unitPrice = document.createElement('p');
      unitPrice.textContent = `${price.toLocaleString(english ? 'en-US' : 'ar-EG')} ${english ? 'EGP' : 'ج.م'}`;
      details.append(title, unitPrice);

      const actions = document.createElement('div');
      actions.className = 'cart-item-actions';

      const decrease = document.createElement('button');
      decrease.type = 'button';
      decrease.dataset.cartDecrease = key;
      decrease.textContent = '−';
      decrease.setAttribute('aria-label', english ? 'Decrease quantity' : 'تقليل الكمية');

      const quantityInput = document.createElement('input');
      quantityInput.type = 'number';
      quantityInput.min = '1';
      quantityInput.step = '1';
      quantityInput.inputMode = 'numeric';
      quantityInput.value = String(quantity);
      quantityInput.dataset.cartQuantity = key;
      quantityInput.setAttribute('aria-label', english ? 'Quantity' : 'الكمية');

      const increase = document.createElement('button');
      increase.type = 'button';
      increase.dataset.cartIncrease = key;
      increase.textContent = '+';
      increase.setAttribute('aria-label', english ? 'Increase quantity' : 'زيادة الكمية');

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'remove-cart-item';
      remove.dataset.cartRemove = key;
      remove.textContent = english ? 'Remove' : 'حذف';

      actions.append(decrease, quantityInput, increase, remove);
      row.append(image, details, actions);
      itemsContainer.appendChild(row);
    });
  }

  const totalCount = cart.reduce((total, item) => total + Math.max(1, Number(item.quantity) || 1), 0);
  const totalPrice = cart.reduce((total, item) => total + getProductPrice(item) * Math.max(1, Number(item.quantity) || 1), 0);
  countElement.textContent = String(totalCount);
  priceElement.textContent = totalPrice.toLocaleString(english ? 'en-US' : 'ar-EG');
  if (checkoutButton) checkoutButton.disabled = cart.length === 0;
  if (clearButton) clearButton.disabled = cart.length === 0;
}

document.addEventListener('DOMContentLoaded', () => {
  renderCart();
  updateAccountLink();

  let currentUser = null;
  try {
    currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
  } catch (error) {
    console.error('Unable to read current account:', error);
  }

  const checkoutButton = document.getElementById('checkout-cart');
  if (!currentUser || !String(currentUser.id || '').trim()) {
    if (checkoutButton) checkoutButton.disabled = true;
    showStatus(
      isEnglishPage()
        ? 'Please sign in or create an account to complete the order.'
        : 'سجّل الدخول أو أنشئ حسابًا لإتمام الطلب.',
      true
    );
  }

  document.querySelectorAll('[data-account-logout]').forEach(button => {
    button.addEventListener('click', () => {
      localStorage.removeItem('currentUser');
      localStorage.removeItem('pending_customer_profile');
      localStorage.removeItem('customer_checkout_profile');
      window.location.href = isEnglishPage() ? '../id/id-en.html' : '../id/id.html';
    });
  });

  const phoneInput = document.getElementById('checkout-phone');
  const locationInput = document.getElementById('checkout-location');
  const savedProfile = getCustomerProfile();
  if (phoneInput) phoneInput.value = savedProfile.phone || '';
  if (locationInput) locationInput.value = savedProfile.location || '';

  document.getElementById('clear-cart')?.addEventListener('click', () => {
    localStorage.setItem(getCartStorageKey(), '[]');
    showStatus(isEnglishPage() ? 'Cart cleared.' : 'تم تفريغ السلة.');
    renderCart();
  });

  document.getElementById('checkout-cart')?.addEventListener('click', () => {
    const cart = readCart();
    if (cart.length === 0) return;
    const english = isEnglishPage();
    let currentUser = null;
    try {
      currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
    } catch (error) {
      console.error('Unable to read current account:', error);
    }
    if (!currentUser || !String(currentUser.id || '').trim()) {
      showStatus(
        english
          ? 'Please sign in or create an account to complete the order.'
          : 'سجّل الدخول أو أنشئ حسابًا لإتمام الطلب.',
        true
      );
      window.location.href = english ? '../id/id-en.html' : '../id/id.html';
      return;
    }
    const phoneInput = document.getElementById('checkout-phone');
    const locationInput = document.getElementById('checkout-location');
    const phone = phoneInput ? phoneInput.value.trim() : '';
    const location = locationInput ? locationInput.value.trim() : '';

    if (!isValidPhone(phone)) {
      showStatus(english ? 'Enter a valid phone number.' : 'أدخل رقم هاتف صحيحًا.', true);
      phoneInput?.focus();
      return;
    }
    if (!isValidMapsLink(location)) {
      showStatus(english ? 'Enter a valid Google Maps link.' : 'أدخل رابطًا صحيحًا من خرائط Google.', true);
      locationInput?.focus();
      return;
    }

    try {
      const currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
      const pendingProfile = JSON.parse(localStorage.getItem('pending_customer_profile') || 'null');
      const profile = {
        ...(pendingProfile || {}),
        ...(currentUser || {}),
        phone,
        location
      };
      localStorage.setItem('customer_checkout_profile', JSON.stringify(profile));
      if (currentUser) {
        localStorage.setItem('currentUser', JSON.stringify(profile));
      } else if (pendingProfile) {
        localStorage.setItem('pending_customer_profile', JSON.stringify(profile));
      }
    } catch (error) {
      console.error('Unable to save checkout customer details:', error);
    }

    const lines = cart.map(item => {
      const name = english ? (item.nameEn || item.name || 'Product') : (item.name || item.nameEn || 'منتج');
      const quantity = Math.max(1, Number(item.quantity) || 1);
      return `${name} × ${quantity} — ${getProductPrice(item) * quantity} ${english ? 'EGP' : 'ج.م'}`;
    });
    const total = cart.reduce((sum, item) => sum + getProductPrice(item) * Math.max(1, Number(item.quantity) || 1), 0);
    const customer = getCustomerProfile();
    customer.phone = phone;
    customer.location = location;
    const orderId = `INV-${Date.now().toString().slice(-8)}`;
    try {
      localStorage.setItem(`last_order_${customer.id || 'guest'}`, orderId);
      syncInvoiceWithSheet({
        action: 'createInvoice',
        invoiceCode: orderId,
        userId: customer.id || '',
        customerName: customer.name || '',
        phone,
        location,
        date: new Date().toISOString(),
        status: 'sent',
        previousBalance: String(Number(customer.previousBalance || 0)),
        discount: String(Number(customer.discount || 0)),
        totalPrice: String(total),
        itemsString: cart.map(item =>
          `${item.name || item.nameEn || 'Product'} × ${Math.max(1, Number(item.quantity) || 1)}`
        ).join(' | '),
        itemsJson: JSON.stringify(cart.map(item => ({
          id: getProductKey(item),
          name: item.name || item.nameEn || 'Product',
          nameEn: item.nameEn || item.name || 'Product',
          quantity: Math.max(1, Number(item.quantity) || 1),
          price: getProductPrice(item)
        })))
      });
    } catch (error) {
      console.error('Unable to save the order invoice:', error);
    }
    const message = english
      ? [
          'New order - Al Sheikh Store',
          `Customer: ${customer.name || 'Not logged in'}`,
          customer.id ? `Account ID: ${customer.id}` : '',
          customer.phone ? `Phone: ${customer.phone}` : '',
          customer.location ? `Location: ${customer.location}` : '',
          '',
          ...lines,
          `Total: ${total} EGP`
        ].filter(Boolean).join('\n')
      : [
          'طلب جديد - متجر الشيخ',
          `العميل: ${customer.name || 'غير مسجل'}`,
          customer.id ? `كود الحساب: ${customer.id}` : '',
          customer.phone ? `رقم الهاتف: ${customer.phone}` : '',
          customer.location ? `المكان: ${customer.location}` : '',
          '',
          ...lines,
          `الإجمالي: ${total} ج.م`
        ].filter(Boolean).join('\n');
    window.location.href = `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(message)}`;
  });

  document.getElementById('cart-items')?.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest('[data-cart-increase], [data-cart-decrease], [data-cart-remove]');
    if (!button) return;
    const cart = readCart();
    const key = button.dataset.cartIncrease || button.dataset.cartDecrease || button.dataset.cartRemove;
    const item = cart.find(cartItem => getProductKey(cartItem) === key);
    if (!item) return;

    if (button.hasAttribute('data-cart-remove')) {
      const index = cart.findIndex(cartItem => getProductKey(cartItem) === key);
      cart.splice(index, 1);
    } else {
      item.quantity = Math.max(1, Number(item.quantity) || 1);
      item.quantity += button.hasAttribute('data-cart-increase') ? 1 : -1;
      if (item.quantity < 1) item.quantity = 1;
    }
    saveCart(cart);
  });

  document.getElementById('cart-items')?.addEventListener('change', event => {
    if (!(event.target instanceof HTMLInputElement)) return;
    if (!event.target.hasAttribute('data-cart-quantity')) return;
    const key = event.target.dataset.cartQuantity;
    const cart = readCart();
    const item = cart.find(cartItem => getProductKey(cartItem) === key);
    if (!item) return;

    const quantity = Math.floor(Number(event.target.value));
    item.quantity = Number.isFinite(quantity) && quantity >= 1 ? quantity : 1;
    saveCart(cart);
  });
});
