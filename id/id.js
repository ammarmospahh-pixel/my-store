const GOOGLE_SHEET_API = 'https://script.google.com/macros/s/AKfycbx7000gGWTEiaULB7rJQVTq4RbTtTlyUtazccbt_JfkXTCZwdWRHcJ5r-Egh8Uxg59Q/exec';
const WHATSAPP_PHONE = '201012750891';

function readSheetUserRole(user) {
  if (!user) return '';
  if (Array.isArray(user)) {
    return String(user[3] || '').trim();
  }
  const namedRole = String(
    user.role
    || user.userRole
    || user.accountType
    || user.type
    || user.permission
    || user.accountRole
    || user.column4
    || user['D']
    || user.d
    || ''
  ).trim();
  if (namedRole) return namedRole;
  const values = Object.values(user);
  return String(values[3] || '').trim();
}

function readSheetUserName(user, fallbackId) {
  if (!user) return '';
  if (Array.isArray(user)) {
    return String(user[2] || fallbackId).trim();
  }
  return String(
    user.name
    || user.fullName
    || user.username
    || Object.values(user)[2]
    || fallbackId
  ).trim();
}

function readSheetUserPreviousBalance(user) {
  if (!user) return 0;
  if (Array.isArray(user)) {
    return Number(String(user[4] || 0).replace(/[^\d.-]/g, '')) || 0;
  }
  const value = user.previousBalance
    ?? user.balance
    ?? user.column5
    ?? user['E']
    ?? user.e
    ?? Object.values(user)[4]
    ?? 0;
  return Number(String(value).replace(/[^\d.-]/g, '')) || 0;
}

function readSheetUserDiscount(user) {
  if (!user) return 0;
  if (Array.isArray(user)) {
    return Number(String(user[5] || 0).replace(/[^\d.-]/g, '')) || 0;
  }
  const value = user.discount
    ?? user.accountDiscount
    ?? user.column6
    ?? user['F']
    ?? user.f
    ?? Object.values(user)[5]
    ?? 0;
  return Number(String(value).replace(/[^\d.-]/g, '')) || 0;
}

function findLoginUser(result, enteredId) {
  if (!result || typeof result !== 'object') return null;

  if (Array.isArray(result)) {
    if (result.length > 1 && String(result[0]).trim() !== 'id' && String(result[0]).trim() !== 'الكود') {
      return result;
    }
  }

  if (result.success === true && result.user) {
    return result.user;
  }

  if (result.user && typeof result.user === 'object') {
    return result.user;
  }

  if (result[enteredId]) {
    return result[enteredId];
  }

  if (Array.isArray(result)) {
    const matchingRow = result.find(row => {
      if (Array.isArray(row)) return String(row[0] || '').trim() === enteredId;
      return String(row.id || row.userId || row.الكود || row.code || '').trim() === enteredId;
    });
    return matchingRow || null;
  }

  const matchingEntry = Object.entries(result).find(([id, value]) => {
    if (id === enteredId) return true;
    if (Array.isArray(value)) return String(value[0] || '').trim() === enteredId;
    return String(value?.id || value?.userId || value?.الكود || '').trim() === enteredId;
  });
  return matchingEntry ? matchingEntry[1] : null;
}

document.addEventListener('DOMContentLoaded', () => {
  const isEnglish = document.documentElement.lang.toLowerCase().startsWith('en');
  localStorage.setItem('preferred_language', isEnglish ? 'en' : 'ar');

  document.querySelectorAll('a[href="../shoping/index.html"], a[href="../shoping/index-en.html"]').forEach(link => {
    link.addEventListener('click', () => {
      localStorage.removeItem('currentUser');
      localStorage.removeItem('pending_customer_profile');
      localStorage.removeItem('customer_checkout_profile');
    });
  });

  document.querySelectorAll('[data-language]').forEach(link => {
    link.addEventListener('click', () => {
      localStorage.setItem('preferred_language', link.dataset.language || (isEnglish ? 'ar' : 'en'));
    });
  });

  const passwordInput = document.getElementById('password');
  const passwordToggle = document.querySelector('.password-toggle');
  const loginForm = document.getElementById('login-form');
  const loginStatus = document.getElementById('login-status');
  const loginButton = loginForm ? loginForm.querySelector('button[type="submit"]') : null;
  const registrationForm = document.getElementById('register-form');

  if (passwordInput && passwordToggle) {
    passwordToggle.addEventListener('click', () => {
      const shouldShowPassword = passwordInput.type === 'password';
      passwordInput.type = shouldShowPassword ? 'text' : 'password';
      passwordToggle.textContent = shouldShowPassword
        ? (isEnglish ? 'Hide' : 'إخفاء')
        : (isEnglish ? 'Show' : 'إظهار');
      passwordToggle.setAttribute('aria-pressed', String(shouldShowPassword));
    });
  }

  if (loginForm && loginStatus && loginButton) {
    loginForm.addEventListener('submit', async event => {
      event.preventDefault();

      const enteredId = document.getElementById('account-id').value.trim();
      const enteredPassword = passwordInput.value;
      loginStatus.hidden = true;
      loginButton.disabled = true;
      loginButton.textContent = isEnglish ? 'Checking...' : 'جاري التحقق...';

      try {
        let response = await fetch(
          `${GOOGLE_SHEET_API}?userId=${encodeURIComponent(enteredId)}&_t=${Date.now()}`,
          { cache: 'no-store' }
        );
        if (!response.ok) {
          throw new Error(`Google Sheets request failed with status ${response.status}.`);
        }

        let result = await response.json();
        if (
          result &&
          typeof result === 'object' &&
          (result.error || (result.success === false && !result[enteredId]))
        ) {
          response = await fetch(GOOGLE_SHEET_API, { cache: 'no-store' });
          if (!response.ok) {
            throw new Error(`Google Sheets request failed with status ${response.status}.`);
          }
          result = await response.json();
        }
        if (!result || typeof result !== 'object') {
          throw new TypeError('The login response must be an object or an array.');
        }

        let sheetUser = findLoginUser(result, enteredId);
        let userData = null;

        if (sheetUser) {
          const expectedPassword = Array.isArray(sheetUser)
            ? sheetUser[1] ?? sheetUser.password
            : sheetUser.password;

          if (String(expectedPassword ?? '').trim() === enteredPassword.trim()) {
            userData = {
              id: Array.isArray(sheetUser)
                ? String(sheetUser[0] || enteredId).trim()
                : String(sheetUser.id || sheetUser.userId || sheetUser.الكود || enteredId).trim(),
              name: readSheetUserName(sheetUser, enteredId),
              role: readSheetUserRole(sheetUser),
              previousBalance: readSheetUserPreviousBalance(sheetUser),
              discount: readSheetUserDiscount(sheetUser)
            };
          }
        }

        if (!userData) {
          loginStatus.textContent = isEnglish
            ? 'Incorrect account ID or password.'
            : 'رقم المعرّف أو كلمة المرور غير صحيحة.';
          loginStatus.hidden = false;
          return;
        }

        if (!userData.id || typeof userData.id !== 'string') {
          throw new TypeError('The login response did not include a valid account ID.');
        }

        localStorage.setItem('currentUser', JSON.stringify({
          id: userData.id,
          name: typeof userData.name === 'string' ? userData.name : '',
          role: typeof userData.role === 'string' ? userData.role : '',
          previousBalance: Number(userData.previousBalance) || 0,
          discount: Number(userData.discount) || 0
        }));
        localStorage.setItem(`previous_balance_${userData.id}`, String(Number(userData.previousBalance) || 0));
        localStorage.setItem(`discount_${userData.id}`, String(Number(userData.discount) || 0));
        try {
          const pendingProfile = JSON.parse(localStorage.getItem('pending_customer_profile') || 'null');
          if (pendingProfile) {
            localStorage.setItem('currentUser', JSON.stringify({
              id: userData.id,
              name: pendingProfile.name || userData.name || '',
              phone: pendingProfile.phone || '',
              location: pendingProfile.location || '',
              role: typeof userData.role === 'string' ? userData.role : '',
              previousBalance: Number(userData.previousBalance) || 0,
              discount: Number(userData.discount) || 0
            }));
          }
        } catch (profileError) {
          console.error('Unable to merge pending customer profile:', profileError);
        }

        try {
          const accountId = String(userData.id || enteredId).trim();
          const accountCartKey = `cart_items_${accountId}`;
          if (localStorage.getItem(accountCartKey) === null) {
            const guestCart = localStorage.getItem('cart_items');
            if (guestCart !== null) {
              localStorage.setItem(accountCartKey, guestCart);
            }
          }
          localStorage.removeItem('cart_items');
        } catch (cartError) {
          console.error('Unable to initialize the account cart:', cartError);
        }
        window.location.href = isEnglish ? '../shoping/index-en.html' : '../shoping/index.html';
      } catch (error) {
        console.error('Unable to verify login against Google Sheets:', error);
        loginStatus.textContent = isEnglish
          ? 'Could not connect to the data source. Please try again later.'
          : 'تعذر الاتصال بمصدر البيانات. حاول مرة أخرى لاحقًا.';
        loginStatus.hidden = false;
      } finally {
        loginButton.disabled = false;
        loginButton.textContent = isEnglish ? 'Sign in' : 'دخول';
        if (passwordInput) passwordInput.value = '';
      }
    });
  }

  if (registrationForm) {
    registrationForm.addEventListener('submit', event => {
      event.preventDefault();

      const formData = new FormData(registrationForm);
      const name = String(formData.get('name') || '').trim();
      const phone = String(formData.get('phone') || '').trim();
      const location = String(formData.get('location') || '').trim();
      localStorage.setItem('pending_customer_profile', JSON.stringify({
        name,
        phone,
        location
      }));
      const message = isEnglish
        ? [
            'New account request - Al Sheikh Store',
            `Name: ${name}`,
            `Phone: ${phone}`,
            `Location: ${location}`
          ].join('\n')
        : [
            'طلب إنشاء حساب جديد - متجر الشيخ',
            `الاسم: ${name}`,
            `رقم الهاتف: ${phone}`,
            `المكان: ${location}`
          ].join('\n');

      window.location.href = `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(message)}`;
    });
  }
});