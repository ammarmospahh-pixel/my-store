// رابط Google Sheets لجلب بيانات المنتجات
const GOOGLE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzstImEtArx34MLITcnLwxSc3FCRgKVYjzrMH98UBZ73EfxPU9LjLiiyzECWSIXxx3Xsw/exec';

function formatImageUrl(url) {
  if (!url) return '';
  const trimmedUrl = url.trim();
  
  // التعامل مع صيغ روابط Google Drive المختلفة
  const driveRegex = /https:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=)([^\/\?]+)/;
  const match = trimmedUrl.match(driveRegex);
  
  if (match && match[1]) {
    return `https://lh3.googleusercontent.com/d/${match[1]}`;
  }
  
  return trimmedUrl;
}

const CART_STORAGE_KEY = 'cart_items';
const FAVORITES_STORAGE_KEY = 'favorite_items';
let actionStatusTimer = null;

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

function showActionStatus(message, isError = false) {
  const status = document.getElementById('action-status');
  if (!status) return;

  status.textContent = message;
  status.classList.toggle('is-error', isError);
  status.hidden = false;
  if (actionStatusTimer) window.clearTimeout(actionStatusTimer);
  actionStatusTimer = window.setTimeout(() => {
    status.hidden = true;
  }, 4500);
}

function setProductsStatus(message, isError = false) {
  const status = document.getElementById('products-status');
  if (!status) return;

  status.textContent = message;
  status.classList.toggle('is-error', isError);
  status.hidden = !message;
}

function readStoredArray(key) {
  const storedValue = localStorage.getItem(key);
  if (storedValue === null) return [];

  const parsedValue = JSON.parse(storedValue);
  if (!Array.isArray(parsedValue)) {
    throw new TypeError(`Expected ${key} to contain a JSON array.`);
  }
  return parsedValue;
}

function getProductKey(product) {
  return String(product.id || product.name || '').trim();
}

function getProductPrice(product) {
  const value = Number(String(product.price || '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(value) ? value : 0;
}

function getProductStockState(product) {
  const stockValue = product.inStock !== undefined
    ? product.inStock
    : product.in_stock !== undefined
      ? product.in_stock
      : product.stock !== undefined
        ? product.stock
        : product.quantity;

  if (stockValue === undefined || stockValue === null || stockValue === '') return null;
  if (typeof stockValue === 'boolean') return stockValue;

  const normalized = String(stockValue).trim().toLowerCase();
  if (['false', '0', 'out of stock', 'نفد', 'نفد المخزون', 'غير متوفر'].includes(normalized)) return false;
  if (['true', 'in stock', 'متوفر', 'متاح'].includes(normalized)) return true;

  const quantity = Number(normalized.replace(/,/g, ''));
  return Number.isFinite(quantity) ? quantity > 0 : null;
}

function getProductOriginalPrice(product) {
  const value = product.originalPrice || product.original_price || product.oldPrice || product.old_price;
  const price = Number(String(value || '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(price) ? price : 0;
}

function updateStoredCounts() {
  try {
    const cartItems = readStoredArray(getCartStorageKey());
    const favoriteItems = readStoredArray(FAVORITES_STORAGE_KEY);
    const cartCount = cartItems.reduce((count, item) => count + Math.max(1, Number(item.quantity) || 1), 0);

    document.querySelectorAll('[data-cart-count]').forEach(node => {
      node.textContent = String(cartCount);
    });
    document.querySelectorAll('[data-favorites-count]').forEach(node => {
      node.textContent = String(favoriteItems.length);
    });
  } catch (error) {
    console.error('Unable to read cart or favorites from local storage:', error);
    showActionStatus(
      isEnglishPage() ? 'Could not read the saved cart or favorites.' : 'تعذر قراءة السلة أو المفضلة المحفوظة.',
      true
    );
  }

}

function updateAccountLink() {
  try {
    const currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
    const english = isEnglishPage();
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
        link.textContent = english ? 'My Account' : 'حسابي';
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
      nameElement.title = english ? 'Account' : 'الحساب';
    });
  } catch (error) {
    console.error('Unable to read current account:', error);
  }
}

function addProductToCart(product) {
  let currentUser = null;
  try {
    currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
  } catch (error) {
    console.error('Unable to read current account:', error);
  }
  if (!currentUser || !String(currentUser.id || '').trim()) {
    showActionStatus(
      isEnglishPage()
        ? 'Please sign in or create an account before adding products to the cart.'
        : 'سجّل الدخول أو أنشئ حسابًا قبل إضافة المنتجات إلى السلة.',
      true
    );
    window.setTimeout(() => {
      window.location.href = isEnglishPage() ? '../id/id-en.html' : '../id/id.html';
    }, 700);
    return;
  }

  const productKey = getProductKey(product);
  if (!productKey) {
    showActionStatus(isEnglishPage() ? 'This product cannot be added to the cart.' : 'لا يمكن إضافة هذا المنتج إلى السلة.', true);
    return;
  }

  try {
    const cartStorageKey = getCartStorageKey();
    const items = readStoredArray(cartStorageKey);
    const existingItem = items.find(item => getProductKey(item) === productKey);
    if (existingItem) {
      existingItem.quantity = Math.max(1, Number(existingItem.quantity) || 1) + 1;
    } else {
      items.push({ ...product, id: productKey, quantity: 1 });
    }

    localStorage.setItem(cartStorageKey, JSON.stringify(items));
    updateStoredCounts();
    updateAccountLink();
    showActionStatus(isEnglishPage() ? 'Added to cart.' : 'تمت الإضافة إلى السلة.');
  } catch (error) {
    console.error('Unable to save the cart:', error);
    showActionStatus(isEnglishPage() ? 'Could not save the cart in this browser.' : 'تعذر حفظ السلة في هذا المتصفح.', true);
  }
}

function toggleProductFavorite(product) {
  const productKey = getProductKey(product);
  if (!productKey) {
    showActionStatus(isEnglishPage() ? 'This product cannot be saved.' : 'لا يمكن حفظ هذا المنتج.', true);
    return;
  }

  try {
    const items = readStoredArray(FAVORITES_STORAGE_KEY);
    const existingIndex = items.findIndex(item => getProductKey(item) === productKey);
    const isAdded = existingIndex === -1;

    if (isAdded) {
      items.push({ ...product, id: productKey });
    } else {
      items.splice(existingIndex, 1);
    }

    localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(items));
    updateStoredCounts();
    showActionStatus(isEnglishPage()
      ? (isAdded ? 'Added to favorites.' : 'Removed from favorites.')
      : (isAdded ? 'تمت الإضافة إلى المفضلة.' : 'تمت الإزالة من المفضلة.'));
    return isAdded;
  } catch (error) {
    console.error('Unable to save favorites:', error);
    showActionStatus(isEnglishPage() ? 'Could not save favorites in this browser.' : 'تعذر حفظ المفضلة في هذا المتصفح.', true);
    return null;
  }
}

function updateFavoriteButtons(productKey, isFavorite) {
  document.querySelectorAll('.product-card[data-product-id]').forEach(card => {
    if (card.dataset.productId !== productKey) return;
    const button = card.querySelector('[data-add-to-favorites]');
    if (!button) return;

    button.classList.toggle('is-favorite', isFavorite);
    button.setAttribute('aria-pressed', String(isFavorite));
    button.setAttribute('aria-label', isFavorite
      ? (isEnglishPage() ? 'Remove from favorites' : 'إزالة من المفضلة')
      : (isEnglishPage() ? 'Add to favorites' : 'أضف إلى المفضلة'));
  });
}

let productsArray = [];
let favoritesOnly = false;

// تحميل البيانات المحفوظة أولًا ثم تحديثها من Google Sheets
function loadProductsFromSheets() {
  let hasCachedProducts = false;

  try {
    const cachedData = localStorage.getItem('cached_products');
    if (cachedData) {
      const parsedData = JSON.parse(cachedData);
      if (!Array.isArray(parsedData)) {
        throw new TypeError('Cached products must be a JSON array.');
      }

      productsArray = parsedData;
      hasCachedProducts = productsArray.length > 0;
      if (hasCachedProducts) {
        updateCategoryDropdowns(productsArray);
        filterAndRenderProducts();
      }
    }
  } catch (error) {
    console.error('Error reading cached products:', error);
  }

  if (!hasCachedProducts) {
    setProductsStatus(isEnglishPage() ? 'Loading products...' : 'جاري تحميل المنتجات...');
  } else {
    setProductsStatus('');
  }

  fetch(GOOGLE_SCRIPT_URL)
    .then(res => {
      if (!res.ok) throw new Error(`Products request failed with status ${res.status}.`);
      return res.json();
    })
    .then(data => {
      if (!Array.isArray(data)) {
        throw new TypeError('The products response must be a JSON array.');
      }

      if (data.length === 0) {
        if (productsArray.length > 0) {
          setProductsStatus(isEnglishPage()
            ? 'The sheet returned no products. Showing the saved copy.'
            : 'لم تُرجع Google Sheets أصنافًا. يتم عرض النسخة المحفوظة.');
        } else {
          filterAndRenderProducts();
          setProductsStatus(isEnglishPage()
            ? 'No products were returned from the sheet.'
            : 'لم يتم العثور على أصناف في Google Sheets.');
        }
        return;
      }

      productsArray = data;
      updateCategoryDropdowns(productsArray);
      filterAndRenderProducts();
      setProductsStatus('');

      try {
        localStorage.setItem('cached_products', JSON.stringify(data));
      } catch (error) {
        console.error('Unable to cache products:', error);
        setProductsStatus(isEnglishPage()
          ? 'Products loaded, but could not be cached in this browser.'
          : 'تم تحميل المنتجات، لكن تعذر حفظ نسخة منها في هذا المتصفح.', true);
      }
    })
    .catch(error => {
      console.error('Error loading products from Sheets:', error);
      if (productsArray.length > 0) {
        setProductsStatus(isEnglishPage()
          ? 'Could not refresh products. Showing the saved copy.'
          : 'تعذر تحديث المنتجات. يتم عرض النسخة المحفوظة.');
      } else {
        filterAndRenderProducts();
        setProductsStatus(isEnglishPage()
          ? 'Could not load products. Check your connection and try again.'
          : 'تعذر تحميل المنتجات. تحقق من الاتصال وحاول مرة أخرى.', true);
      }
    });
}

document.addEventListener('DOMContentLoaded', () => {
  updateAccountLink();

  document.querySelectorAll('[data-account-logout]').forEach(button => {
    button.addEventListener('click', () => {
      localStorage.removeItem('currentUser');
      localStorage.removeItem('pending_customer_profile');
      localStorage.removeItem('customer_checkout_profile');
      window.location.href = isEnglishPage() ? '../id/id-en.html' : '../id/id.html';
    });
  });

  document.querySelectorAll('.language-switch a').forEach(link => {
    link.addEventListener('click', () => {
      localStorage.setItem('preferred_language', isEnglishPage() ? 'ar' : 'en');
    });
  });

  const backToTopButton = document.querySelector('[data-back-to-top]');
  if (backToTopButton) {
    backToTopButton.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  const catalogSearchInput = document.getElementById('search');
  const catalogSearchForm = catalogSearchInput ? catalogSearchInput.closest('form') : null;
  const catalogCategoryFilter = document.getElementById('category-filter');
  const minPriceInput = document.getElementById('min-price');
  const maxPriceInput = document.getElementById('max-price');
  const sortSelect = document.getElementById('sort-products');
  const resetFiltersButton = document.getElementById('reset-filters');
  const favoritesFilterLinks = document.querySelectorAll('[data-favorites-filter]');

  [catalogSearchInput, minPriceInput, maxPriceInput].forEach(input => {
    if (input) {
      input.addEventListener('input', () => {
        filterAndRenderProducts();
      });
    }
  });

  [catalogCategoryFilter, sortSelect].forEach(select => {
    if (select) {
      select.addEventListener('change', () => {
        filterAndRenderProducts();
      });
    }
  });

  if (catalogSearchForm) {
    catalogSearchForm.addEventListener('submit', event => {
      event.preventDefault();
      filterAndRenderProducts();
    });
  }

  if (resetFiltersButton) {
    resetFiltersButton.addEventListener('click', () => {
      if (catalogSearchInput) catalogSearchInput.value = '';
      if (catalogCategoryFilter) catalogCategoryFilter.value = '';
      if (minPriceInput) minPriceInput.value = '';
      if (maxPriceInput) maxPriceInput.value = '';
      if (sortSelect) sortSelect.value = 'default';
      favoritesOnly = false;
      favoritesFilterLinks.forEach(link => {
        link.classList.remove('is-active');
        link.setAttribute('aria-pressed', 'false');
      });
      filterAndRenderProducts();
    });
  }

  favoritesFilterLinks.forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      favoritesOnly = !favoritesOnly;
      favoritesFilterLinks.forEach(favoritesLink => {
        favoritesLink.classList.toggle('is-active', favoritesOnly);
        favoritesLink.setAttribute('aria-pressed', String(favoritesOnly));
      });
      filterAndRenderProducts();

      if (favoritesOnly) {
        document.querySelector('.products-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  updateStoredCounts();

  loadProductsFromSheets();
});

function updateCategoryDropdowns(products) {
  const categories = new Map();
  products.forEach(product => {
    const category = String(product.category || '').trim();
    if (category && !categories.has(category)) {
      categories.set(category, isEnglishPage() ? (product.categoryEn || category) : category);
    }
  });

  const catalogCategoryFilter = document.getElementById('category-filter');
  if (!catalogCategoryFilter) return;

  const currentSelected = catalogCategoryFilter.value;
  const isEnglish = isEnglishPage();
  catalogCategoryFilter.replaceChildren();

  const allCategoriesOption = document.createElement('option');
  allCategoriesOption.value = '';
  allCategoriesOption.textContent = isEnglish ? 'All categories' : 'كل التصنيفات';
  catalogCategoryFilter.appendChild(allCategoriesOption);

  categories.forEach((label, value) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    catalogCategoryFilter.appendChild(option);
  });

  catalogCategoryFilter.value = categories.has(currentSelected) ? currentSelected : '';
}

function filterAndRenderProducts() {
  const searchInput = document.getElementById('search');
  const categoryFilter = document.getElementById('category-filter');
  const minPriceInput = document.getElementById('min-price');
  const maxPriceInput = document.getElementById('max-price');
  const sortSelect = document.getElementById('sort-products');
  const productsRow = document.getElementById('products-row');
  const template = document.getElementById('product-card-template');
  const noResults = document.getElementById('no-results');
  const resultsCount = document.getElementById('results-count');

  if (!productsRow || !template || !noResults || !resultsCount) {
    return;
  }

  const locale = document.documentElement.lang.toLowerCase().startsWith('en') ? 'en-US' : 'ar-EG';
  const query = searchInput ? searchInput.value.trim().toLocaleLowerCase(locale) : '';
  const selectedCategory = categoryFilter ? categoryFilter.value : '';
  const minPrice = minPriceInput && minPriceInput.value !== '' ? Number(minPriceInput.value) : 0;
  const maxPrice = maxPriceInput && maxPriceInput.value !== '' ? Number(maxPriceInput.value) : Number.POSITIVE_INFINITY;

  const filtered = productsArray.filter(product => {
    const name = [product.name, product.nameEn].filter(Boolean).join(' ').toLocaleLowerCase(locale);
    const category = [product.category, product.categoryEn].filter(Boolean).join(' ').toLocaleLowerCase(locale);
    const description = [
      product.description,
      product.specifications,
      product.specificationsEn
    ].filter(Boolean).join(' ').toLocaleLowerCase(locale);
    const matchesSearch = `${name} ${category} ${description}`.includes(query);

    let favoriteKeys = new Set();
    try {
      favoriteKeys = new Set(readStoredArray(FAVORITES_STORAGE_KEY).map(getProductKey));
    } catch (error) {
      console.error('Unable to read favorites:', error);
    }

    return (!favoritesOnly || favoriteKeys.has(getProductKey(product))) &&
      matchesSearch &&
      (!selectedCategory || product.category === selectedCategory) &&
      getProductPrice(product) >= minPrice &&
      getProductPrice(product) <= maxPrice;
  });

  if (sortSelect) {
    switch (sortSelect.value) {
      case 'price-asc':
        filtered.sort((a, b) => getProductPrice(a) - getProductPrice(b));
        break;
      case 'price-desc':
        filtered.sort((a, b) => getProductPrice(b) - getProductPrice(a));
        break;
      case 'newest':
        filtered.sort((a, b) => new Date(b.createdAt || b.dateAdded || 0) - new Date(a.createdAt || a.dateAdded || 0));
        break;
      default:
        break;
    }
  }

  let favoriteKeys = new Set();
  try {
    favoriteKeys = new Set(readStoredArray(FAVORITES_STORAGE_KEY).map(getProductKey));
  } catch (error) {
    console.error('Unable to read favorites:', error);
    showActionStatus(isEnglishPage() ? 'Could not read saved favorites.' : 'تعذر قراءة المفضلة المحفوظة.', true);
  }

  const cards = filtered.map(product => {
    const card = template.content.firstElementChild.cloneNode(true);
    const image = card.querySelector('[data-product-image]');
    const imagePlaceholder = card.querySelector('.product-image-placeholder');
    const name = card.querySelector('[data-product-name]');
    const category = card.querySelector('[data-product-category]');
    const price = card.querySelector('[data-product-price]');
    const currency = card.querySelector('[data-currency]');
    const specifications = card.querySelector('[data-product-specifications]');
    const saleBadge = card.querySelector('[data-sale-badge]');
    const stockBadge = card.querySelector('[data-stock-badge]');
    const originalPriceLabel = card.querySelector('[data-original-price]');
    const favoriteButton = card.querySelector('[data-add-to-favorites]');
    const addToCartButton = card.querySelector('[data-add-to-cart]');

    if (!image || !imagePlaceholder || !name || !category || !price || !currency ||
        !specifications || !saleBadge || !stockBadge || !originalPriceLabel ||
        !favoriteButton || !addToCartButton) {
      throw new Error('The product card template is missing a required element.');
    }

    const productName = locale === 'en-US'
      ? (product.nameEn || product.name || 'Product')
      : (product.name || product.nameEn || 'منتج');
    const productCategory = locale === 'en-US'
      ? (product.categoryEn || product.category || '')
      : (product.category || product.categoryEn || '');
    const imageUrl = formatImageUrl(product.image || product.imageUrl || '');
    const productPrice = getProductPrice(product);
    const originalPrice = getProductOriginalPrice(product);
    const explicitDiscount = Number(String(product.discount || product.discountPercent || '').replace(/[^\d.-]/g, ''));
    const discount = originalPrice > productPrice
      ? Math.round((1 - productPrice / originalPrice) * 100)
      : (Number.isFinite(explicitDiscount) ? explicitDiscount : 0);
    const stockState = getProductStockState(product);
    const productKey = getProductKey(product);

    name.textContent = productName;
    category.textContent = productCategory;
    price.textContent = productPrice.toLocaleString(locale);
    currency.textContent = locale === 'en-US' ? 'EGP' : 'ج.م';
    specifications.textContent = locale === 'en-US'
      ? (product.specificationsEn || product.specifications || product.description || 'No details available.')
      : (product.specifications || product.description || 'لا توجد تفاصيل متاحة.');

    if (imageUrl) {
      image.hidden = false;
      imagePlaceholder.hidden = false;
      image.addEventListener('load', () => {
        imagePlaceholder.hidden = true;
      }, { once: true });
      image.addEventListener('error', () => {
        image.hidden = true;
        imagePlaceholder.hidden = false;
      }, { once: true });
      image.src = imageUrl;
      image.alt = productName;
      if (image.complete && image.naturalWidth > 0) imagePlaceholder.hidden = true;
    } else {
      image.removeAttribute('src');
      image.hidden = true;
      imagePlaceholder.hidden = false;
    }

    saleBadge.hidden = discount <= 0;
    if (discount > 0) {
      saleBadge.textContent = locale === 'en-US' ? `${discount}% off` : `خصم ${discount}%`;
    }

    originalPriceLabel.hidden = originalPrice <= productPrice;
    if (originalPrice > productPrice) {
      originalPriceLabel.textContent = `${originalPrice.toLocaleString(locale)} ${currency.textContent}`;
    }

    stockBadge.hidden = stockState === null;
    if (stockState !== null) {
      stockBadge.textContent = stockState
        ? (locale === 'en-US' ? 'In stock' : 'متوفر')
        : (locale === 'en-US' ? 'Out of stock' : 'نفد المخزون');
      stockBadge.classList.toggle('is-out-of-stock', !stockState);
    }

    addToCartButton.disabled = stockState === false;
    favoriteButton.classList.toggle('is-favorite', favoriteKeys.has(productKey));
    favoriteButton.setAttribute('aria-pressed', String(favoriteKeys.has(productKey)));
    favoriteButton.setAttribute('aria-label', favoriteKeys.has(productKey)
      ? (locale === 'en-US' ? 'Remove from favorites' : 'إزالة من المفضلة')
      : (locale === 'en-US' ? 'Add to favorites' : 'أضف إلى المفضلة'));
    card.dataset.productId = productKey;
    card.dataset.category = product.category || '';
    card.dataset.price = String(productPrice);
    return card;
  });

  productsRow.replaceChildren(...cards, template);
  noResults.hidden = filtered.length !== 0;
  noResults.textContent = favoritesOnly
    ? (locale === 'en-US' ? 'No favorite products match this view.' : 'لا توجد أصناف مفضلة مطابقة للعرض.')
    : (locale === 'en-US' ? 'No products match the search or filters.' : 'لا توجد منتجات مطابقة للبحث أو الفلاتر.');
  resultsCount.textContent = locale === 'en-US'
    ? `${filtered.length} products`
    : `${filtered.length} صنف`;
}

document.addEventListener('click', event => {
  if (!(event.target instanceof Element)) return;
  const catalogActionButton = event.target.closest('[data-add-to-cart], [data-add-to-favorites]');
  if (catalogActionButton) {
    const card = catalogActionButton.closest('.product-card[data-product-id]');
    const productKey = card ? card.dataset.productId : '';
    const product = productsArray.find(item => getProductKey(item) === productKey);
    if (!product) return;

    if (catalogActionButton.hasAttribute('data-add-to-cart')) {
      addProductToCart(product);
    } else {
      const isFavorite = toggleProductFavorite(product);
      if (isFavorite !== null) {
        if (favoritesOnly) {
          filterAndRenderProducts();
        } else {
          updateFavoriteButtons(productKey, isFavorite);
        }
      }
    }
  }
});
