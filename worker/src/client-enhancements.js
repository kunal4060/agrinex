// Adapter-served client enhancements. Original public/*.js files stay unchanged;
// this script adds the account screen, direct-UPI/UTR UI and admin verification.
export const CLIENT_JS = String.raw`
(function () {
  'use strict';
  var UPI_ID = '7083759103@fam';
  function read(key, fallback) {
    try {
      var value = localStorage.getItem('agrinex_' + key);
      return value === null ? fallback : (typeof fallback === 'string' ? value : JSON.parse(value));
    } catch (e) { return fallback; }
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function lang() { var l = read('lang', 'en'); return ['en', 'hi', 'mr'].indexOf(l) >= 0 ? l : 'en'; }
  function tr(en, hi, mr) { return { en: en, hi: hi, mr: mr }[lang()]; }
  function user() { return read('user', null); }
  function token() { return read('token', ''); }
  function api(path, body) {
    return fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.message || 'Something went wrong. Please try again.');
        return d;
      });
    });
  }

  function renderAccount() {
    if (location.hash !== '#/account') return;
    var u = user();
    if (!u) { location.hash = '#/auth'; return; }
    var app = document.querySelector('#app');
    if (!app || app.querySelector('[data-agrinex-account]')) return;
    var roleLabel = { farmer: tr('Farmer', 'किसान', 'शेतकरी'), shopkeeper: tr('Shopkeeper', 'दुकानदार', 'दुकानदार'), delivery: tr('Delivery partner', 'डिलीवरी पार्टनर', 'डिलिव्हरी पार्टनर'), labour: tr('Labour team', 'मज़दूर टीम', 'मजूर टीम'), admin: tr('Admin', 'प्रशासक', 'प्रशासक') }[u.role] || u.role;
    app.innerHTML =
      '<section class="screen account-screen" data-agrinex-account="1">' +
      '<div class="page-title"><a class="round" href="#/home" aria-label="Back">‹</a><h1>' + esc(tr('My account', 'मेरा खाता', 'माझं खातं')) + '</h1></div>' +
      '<article class="card"><h2>' + esc(u.name || '') + '</h2>' +
      '<p class="meta">' + esc(roleLabel) + (u.village ? ' · ' + esc(u.village) : '') + '</p>' +
      (u.email ? '<p>' + esc(u.email) + '</p>' : '') +
      (u.mobile ? '<p>' + esc(u.mobile) + '</p>' : '') +
      (u.address ? '<p class="meta">' + esc(u.address) + '</p>' : '') + '</article>' +
      '<div class="card" style="display:grid;gap:10px">' +
      (u.role === 'farmer' ? '<a class="btn" href="#/orders">' + esc(tr('My orders', 'मेरे ऑर्डर', 'माझ्या ऑर्डर्स')) + '</a>' : '<a class="btn" href="#/dashboard">' + esc(tr('My dashboard', 'मेरा डैशबोर्ड', 'माझा डॅशबोर्ड')) + '</a>') +
      '<a class="btn secondary" href="#/help">' + esc(tr('Help centre', 'सहायता केंद्र', 'मदत केंद्र')) + '</a>' +
      '<button class="btn secondary" id="adapterLogout" type="button">' + esc(tr('Log out', 'लॉग आउट', 'लॉग आउट')) + '</button></div></section>';
    document.title = 'AgriNex · ' + tr('My account', 'मेरा खाता', 'माझं खातं');
    var logout = document.querySelector('#adapterLogout');
    if (logout) logout.onclick = function () {
      logout.disabled = true;
      api('/api/auth/logout', {}).catch(function () {}).then(function () {
        localStorage.removeItem('agrinex_token');
        localStorage.removeItem('agrinex_user');
        location.hash = '#/home';
        location.reload();
      });
    };
  }

  function fixAuthButton() {
    var auth = document.querySelector('#authBtn');
    if (!auth || !user()) return;
    if (auth.getAttribute('href') !== '#/account') auth.setAttribute('href', '#/account');
    auth.setAttribute('aria-label', tr('My account', 'मेरा खाता', 'माझं खातं'));
  }

  function utrFormHtml(id) {
    return '<form data-utr-form="' + esc(id) + '" style="display:grid;gap:8px;margin-top:14px;text-align:left">' +
      '<label class="f">' + esc(tr('UTR / reference number after payment', 'पेमेंट के बाद UTR / reference number', 'पेमेंटनंतर UTR / reference number')) +
      '<input name="utr" inputmode="text" autocomplete="off" maxlength="22" placeholder="e.g. 123456789012" required></label>' +
      '<button class="btn" type="submit">' + esc(tr('Submit for verification', 'जाँच के लिए भेजें', 'तपासणीसाठी पाठवा')) + '</button>' +
      '<p class="msg" role="status"></p></form>';
  }
  function bindUtrForm(form, submit) {
    if (!form || form.dataset.bound) return;
    form.dataset.bound = '1';
    form.onsubmit = function (e) {
      e.preventDefault();
      var btn = form.querySelector('button'), msg = form.querySelector('.msg');
      btn.disabled = true; msg.textContent = '';
      submit(form.querySelector('[name=utr]').value.trim()).then(function (d) {
        msg.className = 'msg ok';
        msg.textContent = d.message || tr('Submitted. Payment is pending verification.', 'भेज दिया। पेमेंट जाँच बाकी है।', 'पाठवले. पेमेंट तपासणी बाकी आहे.');
      }).catch(function (err) {
        msg.className = 'msg err'; msg.textContent = err.message;
      }).then(function () { btn.disabled = false; });
    };
  }

  function enhanceCheckout() {
    document.querySelectorAll('input[name=pay][value=demo]').forEach(function (input) {
      var card = input.closest('.radio-card'); if (card) card.remove();
    });
    document.querySelectorAll('input[name=pay][value=famapp]').forEach(function (input) {
      var small = input.closest('.radio-card') && input.closest('.radio-card').querySelector('small');
      if (small) small.textContent = 'UPI · ' + UPI_ID;
    });
  }

  function enhancePaymentScreen() {
    var pay = document.querySelector('a[href^="upi://pay?"]');
    if (!pay || pay.dataset.adapterEnhanced) return;
    var card = pay.closest('.card') || pay.parentElement;
    if (!card) return;
    pay.dataset.adapterEnhanced = '1';
    var sessionMatch = card.textContent.match(/UPI-[A-Z0-9-]+/);
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<img alt="UPI QR code" width="240" height="240" style="display:block;margin:14px auto;background:#fff;padding:8px;border-radius:12px" src="/api/payments/upi-qr.svg?intent=' + encodeURIComponent(pay.getAttribute('href')) + '">' +
      '<p class="meta">' + esc(tr('Scan QR or tap Pay to open your UPI app. Money goes directly to', 'QR scan करें या Pay दबाकर UPI app खोलें। पैसे सीधे इस ID पर जाएँगे', 'QR scan करा किंवा Pay दाबून UPI app उघडा. पैसे थेट या ID वर जातील')) + '<br><b>' + UPI_ID + '</b></p>' +
      '<p class="meta">' + esc(tr('Payment will show pending verification until AgriNex checks it. Do not pay twice.', 'AgriNex जाँच करने तक पेमेंट pending verification दिखेगा। दोबारा पेमेंट न करें।', 'AgriNex तपासणी करेपर्यंत पेमेंट pending verification दिसेल. पुन्हा पेमेंट करू नका.')) + '</p>' +
      (sessionMatch ? utrFormHtml(sessionMatch[0]) : '');
    pay.insertAdjacentElement('afterend', wrap);
    if (sessionMatch) bindUtrForm(wrap.querySelector('[data-utr-form]'), function (utr) {
      return api('/api/payments/upi-utr', { sessionId: sessionMatch[0], utr: utr });
    });
  }

  function enhanceOrders() {
    document.querySelectorAll('.order-card').forEach(function (card) {
      if (card.dataset.utrEnhanced || card.textContent.indexOf('pending_verification') < 0) return;
      var idMatch = card.textContent.match(/ORD-[A-Z0-9]+/);
      if (!idMatch) return;
      card.dataset.utrEnhanced = '1';
      var wrap = document.createElement('div');
      wrap.innerHTML = '<p class="meta">' + esc(tr('UPI payment pending verification. If you have paid, enter the UTR/reference number.', 'UPI पेमेंट जाँच बाकी है। पेमेंट किया है तो UTR/reference number डालें।', 'UPI पेमेंट तपासणी बाकी आहे. पेमेंट केले असेल तर UTR/reference number टाका.')) + '</p>' + utrFormHtml(idMatch[0]);
      card.appendChild(wrap);
      bindUtrForm(wrap.querySelector('[data-utr-form]'), function (utr) {
        return api('/api/orders/' + encodeURIComponent(idMatch[0]) + '/payment-status', { utr: utr });
      });
    });
  }

  var adminLoading = false;
  function enhanceAdmin() {
    var u = user();
    if (!u || u.role !== 'admin' || location.hash !== '#/dashboard' || adminLoading) return;
    var app = document.querySelector('#app');
    if (!app || app.querySelector('[data-payment-admin]') || !app.querySelector('.tiles')) return;
    adminLoading = true;
    Promise.all([
      api('/api/admin/permissions'), api('/api/admin/shops'), api('/api/admin/delivery-boys'),
      api('/api/admin/users'), api('/api/admin/orders'), api('/api/admin/payment-verifications')
    ]).then(function (all) {
      if (!app.isConnected || app.querySelector('[data-payment-admin]')) return;
      var counts = all[0].counts, shops = all[1].shops || [], boys = all[2].deliveryBoys || [],
        users = all[3].users || [], orders = all[4].orders || [], payments = all[5].orders || [];
      var approvedBoys = boys.filter(function (b) { return b.approvalStatus === 'approved' && b.userStatus === 'active'; });
      function btn(label, attrs, secondary) {
        return '<button class="btn small' + (secondary ? ' secondary' : '') + '" ' + attrs + '>' + esc(label) + '</button>';
      }
      var shopRows = shops.map(function (s) {
        return '<article class="card"><b>' + esc(s.name) + '</b> · ' + esc(s.village || '') + ' · <b>' + esc(s.approvalStatus) + '</b>' +
          '<br><small>' + esc(s.ownerName || '') + ' · ' + esc(s.phone || '') + '</small><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">' +
          (s.approvalStatus !== 'approved' ? btn('Approve shop', 'data-shop-approval="approved" data-id="' + esc(s.id) + '"') : '') +
          (s.approvalStatus === 'approved' ? btn('Suspend shop', 'data-shop-approval="suspended" data-id="' + esc(s.id) + '"', true) : '') +
          (s.approvalStatus !== 'rejected' ? btn('Reject shop', 'data-shop-approval="rejected" data-id="' + esc(s.id) + '"', true) : '') +
          '</div></article>';
      }).join('');
      var boyRows = boys.map(function (b) {
        return '<article class="card"><b>' + esc(b.name) + '</b> · ' + esc(b.village || '') + ' · <b>' + esc(b.approvalStatus) + '</b>' +
          '<br><small>' + esc(b.mobile || '') + ' · ' + (b.online ? 'online' : 'offline') + ' · assigned ' + esc(b.assignedOrders || 0) + '</small>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">' +
          (b.approvalStatus !== 'approved' ? btn('Approve delivery', 'data-boy-approval="approved" data-id="' + esc(b.id) + '"') : '') +
          (b.approvalStatus === 'approved' ? btn('Suspend delivery', 'data-boy-approval="suspended" data-id="' + esc(b.id) + '"', true) : '') +
          (b.approvalStatus !== 'rejected' ? btn('Reject delivery', 'data-boy-approval="rejected" data-id="' + esc(b.id) + '"', true) : '') +
          '</div></article>';
      }).join('');
      var userRows = users.map(function (x) {
        var active = x.status === 'active';
        return '<article class="card"><b>' + esc(x.name) + '</b> · ' + esc(x.role) + ' · <b>' + esc(x.suspended ? 'suspended' : x.status) + '</b>' +
          '<br><small>' + esc(x.email || '') + ' · ' + esc(x.mobile || '') + ' · ' + esc(x.village || '') + '</small>' +
          (x.role !== 'admin' ? '<div style="margin-top:8px">' + btn(active ? 'Suspend user' : 'Activate user',
            'data-user-status="' + (active ? 'suspended' : 'active') + '" data-id="' + esc(x.id) + '"', active) + '</div>' : '') + '</article>';
      }).join('');
      var orderRows = orders.slice(0, 30).map(function (o) {
        var assign = '';
        if (o.status === 'ready_for_pickup' || o.status === 'assigned') {
          assign = '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><select data-assign-select="' + esc(o.id) + '" style="min-height:44px;flex:1">' +
            '<option value="">Choose delivery partner</option>' + approvedBoys.map(function (b) {
              return '<option value="' + esc(b.id) + '"' + (o.deliveryBoyId === b.id ? ' selected' : '') + '>' + esc(b.name) + ' · ' + esc(b.village || '') + '</option>';
            }).join('') + '</select>' + btn('Assign delivery', 'data-assign="' + esc(o.id) + '"') +
            (o.deliveryBoyId ? btn('Unassign', 'data-unassign="' + esc(o.id) + '"', true) : '') + '</div>';
        }
        return '<article class="card"><b>' + esc(o.id) + '</b> · ₹' + esc((o.payablePaise || o.totalPaise) / 100) +
          '<br><small>Farmer: ' + esc(o.farmerName || '') + ' · Shop: ' + esc(o.shopName || '') + '</small>' +
          '<br><small>Status: <b>' + esc(o.status) + '</b> · Payment: <b>' + esc(o.paymentMode) + ' / ' + esc(o.paymentStatus) + '</b>' +
          (o.deliveryBoyName ? ' · Delivery: ' + esc(o.deliveryBoyName) : '') + '</small>' + assign + '</article>';
      }).join('');
      var paymentRows = payments.map(function (o) {
        return '<article class="card"><b>' + esc(o.id) + '</b> · ₹' + esc((o.payablePaise || o.totalPaise) / 100) +
          '<br><small>' + esc(o.farmerName || '') + ' · ' + esc(o.farmerMobile || '') + ' · UTR: <b>' + esc(o.customerUtr || 'not submitted') + '</b></small>' +
          '<div style="display:flex;gap:8px;margin-top:8px">' + btn('Verify paid', 'data-verify="' + esc(o.id) + '"') +
          btn('Reject', 'data-reject="' + esc(o.id) + '"', true) + '</div></article>';
      }).join('');
      var section = document.createElement('section');
      section.setAttribute('data-payment-admin', '1');
      section.innerHTML =
        '<h2 class="sec">Admin permissions</h2><article class="card">' +
        'Pending shops: <b>' + counts.pendingShops + '</b> · Pending delivery: <b>' + counts.pendingDelivery + '</b> · ' +
        'UPI verification: <b>' + counts.pendingPayments + '</b> · Ready for pickup: <b>' + counts.readyForPickup + '</b></article>' +
        '<h2 class="sec">UPI payment verification (' + payments.length + ')</h2>' + (paymentRows || '<article class="card">No UPI payments pending verification.</article>') +
        '<h2 class="sec">Shop permissions (' + shops.length + ')</h2>' + (shopRows || '<article class="card">No shops.</article>') +
        '<h2 class="sec">Delivery permissions (' + boys.length + ')</h2>' + (boyRows || '<article class="card">No delivery partners.</article>') +
        '<h2 class="sec">Orders and delivery assignment (' + orders.length + ')</h2>' + (orderRows || '<article class="card">No orders.</article>') +
        '<h2 class="sec">Users and roles (' + users.length + ')</h2>' + userRows;
      app.insertBefore(section, app.children[1] || null);
      function put(path, body) {
        return fetch(path, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() }, body: JSON.stringify(body) })
          .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.message || 'Failed'); return d; }); });
      }
      function act(promise, button) {
        button.disabled = true;
        promise.then(function () { location.reload(); }).catch(function (e) { button.disabled = false; alert(e.message); });
      }
      section.querySelectorAll('[data-shop-approval]').forEach(function (b) {
        b.onclick = function () { act(put('/api/admin/shops/' + encodeURIComponent(b.dataset.id) + '/approval', { status: b.dataset.shopApproval }), b); };
      });
      section.querySelectorAll('[data-boy-approval]').forEach(function (b) {
        b.onclick = function () { act(put('/api/admin/delivery-boys/' + encodeURIComponent(b.dataset.id) + '/approval', { status: b.dataset.boyApproval }), b); };
      });
      section.querySelectorAll('[data-user-status]').forEach(function (b) {
        b.onclick = function () { act(put('/api/admin/users/' + encodeURIComponent(b.dataset.id), { status: b.dataset.userStatus }), b); };
      });
      section.querySelectorAll('[data-verify],[data-reject]').forEach(function (b) {
        b.onclick = function () {
          var id = b.dataset.verify || b.dataset.reject;
          act(api('/api/admin/orders/' + encodeURIComponent(id) + '/payment-verify', { action: b.dataset.verify ? 'verify' : 'reject' }), b);
        };
      });
      section.querySelectorAll('[data-assign]').forEach(function (b) {
        b.onclick = function () {
          var select = section.querySelector('[data-assign-select="' + b.dataset.assign + '"]');
          if (!select.value) { alert('Choose a delivery partner first.'); return; }
          act(api('/api/admin/orders/' + encodeURIComponent(b.dataset.assign) + '/assign-delivery', { deliveryBoyId: select.value }), b);
        };
      });
      section.querySelectorAll('[data-unassign]').forEach(function (b) {
        b.onclick = function () { act(api('/api/admin/orders/' + encodeURIComponent(b.dataset.unassign) + '/assign-delivery', { deliveryBoyId: null }), b); };
      });
    }).catch(function () {}).then(function () { adminLoading = false; });
  }

  var scheduled = false;
  function scan() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(function () {
      scheduled = false;
      fixAuthButton(); renderAccount(); enhanceCheckout(); enhancePaymentScreen(); enhanceOrders(); enhanceAdmin();
    }, 30);
  }
  document.addEventListener('click', function (e) {
    var auth = e.target.closest && e.target.closest('#authBtn');
    if (auth && user()) { e.preventDefault(); location.hash = '#/account'; scan(); }
  }, true);
  window.addEventListener('hashchange', scan);
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
  scan();
})();
`;
