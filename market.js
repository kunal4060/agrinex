'use strict';
const cartCount = () => cart.reduce((n, p) => n + p.qty, 0);
const cartTotal = () => cart.reduce((n, p) => n + p.price * p.qty, 0);
const totalWithFees = () => cartTotal() + config.deliveryCharge + config.handlingCharge;
const saveCart = () => {
  write(cartKey, cart);
  renderCartBar();
};
function renderCartBar() {
  const count = cartCount(),
    bar = $('#cartBar'),
    basket = $('#basket');
  basket.innerHTML = icon('shopping-cart', 21) + (count ? `<b>${count}</b>` : '');
  basket.setAttribute('aria-label', t('cart.title') + ' (' + count + ')');
  bar.hidden = !(count && document.body.dataset.route === 'shop');
  if (!bar.hidden)
    bar.innerHTML = `<span>${icon('shopping-cart', 20)} ${count} · ${inr(cartTotal())}</span><span>${t('cart.title')} ${icon('chevron-right', 17)}</span>`;
}
function basketFly(from) {
  if (reduced.matches || !from) return;
  const dest = $('#basket'),
    r = from.getBoundingClientRect(),
    b = dest.getBoundingClientRect();
  const fly = document.createElement('div');
  fly.className = 'fly';
  fly.innerHTML = icon('shopping-basket', 19);
  fly.style.left = r.left + r.width / 2 - 18 + 'px';
  fly.style.top = r.top + r.height / 2 - 18 + 'px';
  document.body.appendChild(fly);
  const x = b.left + b.width / 2 - r.left - r.width / 2,
    y = b.top + b.height / 2 - r.top - r.height / 2;
  const flight = fly.animate(
    [
      { transform: 'scale(.75)' },
      { transform: `translate(${x * 0.42}px,${y * 0.56 - 52}px) scale(1)`, offset: 0.48 },
      { transform: `translate(${x}px,${y}px) scale(.45)` },
    ],
    { duration: 570, easing: 'cubic-bezier(.27,.72,.33,1)' },
  );
  flight.onfinish = () => {
    fly.remove();
    dest.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.16)' }, { transform: 'scale(1)' }], 260);
  };
}
const categoryName = (c) =>
  ({
    Fungicide: tr('Fungicides', 'फफूंदनाशक', 'बुरशीनाशके'),
    Insecticide: tr('Insecticides', 'कीटनाशक', 'कीटकनाशके'),
    Fertilizer: tr('Fertilizers', 'खाद', 'खते'),
  })[c] || c;
const sizeLabel = (p) => p.pack || p.packSize || '';
const pictures = {
  ACORELI: 0,
  ROKO: 1,
  KAVACH: 2,
  ALIKA: 3,
  'PROCLAIM XTRA': 4,
  'NANO UREA 500ML (IFFCO)': 5,
  MERIVON: 6,
  FUSION: 7,
  ACTRA: 8,
};
function pack(p) {
  const n = pictures[String(p.name).toUpperCase()];
  const variant = Number.isInteger(n)
    ? 'variety-' + n
    : /ml|li[t ]/i.test(sizeLabel(p) + ' ' + p.name)
      ? 'bottle'
      : 'pouch';
  return `<div class="pack ${variant}" aria-hidden="true"></div>`;
}
function quantityAction(p) {
  const row = cart.find((x) => x.id === p.id);
  if (row)
    return `<span class="qty"><button aria-label="${esc(t('cart.remove') + ' ' + p.name)}" data-dec>${icon(row.qty === 1 ? 'trash-2' : 'minus', 17)}</button>
 <b>${row.qty}</b><button data-inc aria-label="${esc(t('product.addToCart') + ' ' + p.name)}" ${row.qty >= Math.min(row.stock ?? 100, 100) ? 'disabled' : ''}>${icon('plus', 18)}</button></span>`;
  if (p.stock <= 0) return `<small>${t('product.outOfStock')}</small>`;
  return `<button class="btn small add" data-add aria-label="${esc(t('product.addToCart') + ' ' + p.name)}">${icon('plus', 18)} ${tr('Add', 'जोड़ें', 'जोडा')}</button>`;
}
function productCard(p) {
  const liked = saved.includes(p.id);
  return `<article class="product reveal" data-id="${esc(p.id)}">
 <div class="product-img" data-open>${pack(p)}<button class="heart" data-save aria-label="${esc(t('common.save') + ' ' + p.name)}" aria-pressed="${liked}">${icon('heart', 20)}</button></div>
 <div class="product-body"><span class="meta">${esc([categoryName(p.category), sizeLabel(p)].filter(Boolean).join(' · '))}</span>
 <h3><button data-detail>${esc(p.name)}</button></h3><div class="meta shop-name">${icon('store', 15)} ${esc(p.shopName)}</div>
 ${p.stock > 0 && p.stock <= 5 ? `<p class="msg err">${esc(t('product.left', { count: p.stock }))}</p>` : ''}
 <div class="buy"><b class="price">${inr(p.price)}</b><div class="controls">${quantityAction(p)}</div></div></div></article>`;
}
function productDetails(p) {
  openDialog(
    p.name,
    `<div class="product-img">${pack(p)}</div><div class="details" data-id="${esc(p.id)}">
 <p class="meta">${esc([p.brand, sizeLabel(p), categoryName(p.category)].filter(Boolean).join(' · '))}</p>
 ${p.composition ? `<p>${esc(p.composition)}</p>` : ''}
 <p>${icon('store', 17)} ${esc(p.shopName)}</p>
 <div class="buy"><b class="price">${inr(p.price)}</b><div class="controls">${quantityAction(p)}</div></div>
 ${notice(tr('Illustrative pack. Verify the product label with the shop.', 'पैक का चित्र उदाहरण है। असली लेबल दुकान से जाँचें।', 'पॅकचे चित्र नमुना आहे. लेबल दुकानात तपासा.'))}</div>`,
  );
  bindProducts($('.details', dialog), [p]);
}
function bindProducts(container, products, onChange) {
  container.onclick = (e) => {
    const b = e.target.closest('button,[data-open]'),
      item = b?.closest('[data-id]');
    if (!item) return;
    const p = products.find((x) => String(x.id) === item.dataset.id);
    if (!p) return;
    if (b.matches('[data-detail],[data-open]')) return productDetails(p);
    if (b.hasAttribute('data-save')) {
      saved = saved.includes(p.id) ? saved.filter((x) => x !== p.id) : [...saved, p.id];
      write(STATIC_DEMO ? 'demoSaved' : 'saved', saved);
      b.setAttribute('aria-pressed', saved.includes(p.id));
      if (!reduced.matches)
        b.animate([{ transform: 'scale(.7)' }, { transform: 'scale(1.2)' }, { transform: 'scale(1)' }], 300);
      onChange?.();
      return;
    }
    const old = cart.find((x) => x.id === p.id);
    if (cart.length && cart[0].shopId !== p.shopId) {
      if (dialog.open) dialog.close();
      toast(t('cart.oneShop'));
      return;
    }
    const wasFocused = b.matches(':focus-visible');
    const previous = totalWithFees();
    if (b.hasAttribute('data-dec') && old) {
      if (--old.qty === 0) {
        cart = cart.filter((x) => x.id !== old.id);
        toast(tr('Removed from cart', 'कार्ट से हटा दिया', 'कार्टमधून काढले'), () => {
          if (cart.some((x) => x.shopId !== old.shopId)) return toast(t('cart.oneShop'));
          if (!cart.some((x) => x.id === old.id)) cart.push({ ...old, qty: 1 });
          saveCart();
          refreshProduct(old);
          if (document.body.dataset.route === 'cart') screenCart($('.cart-screen'));
        });
      }
    } else if (b.matches('[data-add],[data-inc]')) {
      if (old) {
        if (old.qty >= Math.min(p.stock ?? 100, 100)) return;
        old.qty++;
      } else {
        if (p.stock <= 0) return;
        const { id, name, shopName, shopId, price, stock } = p;
        cart.push({ id, name, shopName, shopId, price, stock, pack: sizeLabel(p), qty: 1 });
        if (dialog.open) dialog.close();
        const source = $$('.product').find((el) => el.dataset.id === String(p.id));
        basketFly(source ? $('.controls', source) : b);
      }
    } else return;
    saveCart();
    if (document.body.dataset.route === 'cart') screenCart($('.cart-screen'), previous);
    else refreshProduct(p);
    if (wasFocused) {
      const card = $$('[data-id]').find((a) => a.dataset.id === String(p.id));
      if (card)
        $('button[data-inc]:not(:disabled),button[data-dec],button[data-add]', card)?.focus({
          preventScroll: true,
        });
    }
  };
}
function refreshProduct(p) {
  $$('[data-id]')
    .filter((a) => a.dataset.id === String(p.id))
    .forEach((a) => {
      const c = $('.controls', a);
      if (c) c.innerHTML = quantityAction(p);
    });
}
async function screenShop(app, params) {
  const shop = params.get('shop'),
    q = params.get('q') || '';
  let cand = params.get('category') || '',
    onlySaved = params.get('liked') === '1',
    products = [],
    mode = 'default';
  app.innerHTML =
    pageTitle(tr('Farm shop', 'खेती की दुकान', 'शेती दुकान')) +
    `<div class="shop-header">
 <div class="searchbar">${icon('search', 21)}<input type="search" id="q" autocomplete="off" aria-label="${t('common.search')}" placeholder="${tr('Search products', 'सामान खोजें', 'उत्पादने शोधा')}" value="${esc(q)}"><button id="voiceBtn" aria-label="${t('ai.listening')}">${icon('mic')}</button></div>
 <button id="saved" class="btn small secondary" aria-pressed="${onlySaved}">${icon('heart', 18)} ${tr('Saved', 'पसंदीदा', 'आवडते')}</button>
 </div>
 <div id="catTabs" class="tabs"></div>
 <div class="results-head"><div id="summary" aria-live="polite"></div>
 <select id="sort" aria-label="${tr('Sort', 'क्रम', 'क्रम')}"><option value="default">${tr('Sort by', 'क्रम चुनें', 'क्रम निवडा')}</option>
 <option value="asc">${tr('Price low to high', 'कीमत कम से अधिक', 'किंमत कमी ते जास्त')}</option><option value="desc">${tr('Price high to low', 'कीमत अधिक से कम', 'किंमत जास्त ते कमी')}</option></select></div>
 <div id="prodList" class="products">${skeleton(4)}</div>`;
  const list = $('#prodList', app),
    tabs = $('#catTabs', app),
    field = $('#q', app),
    heart = $('#saved', app);
  const out = await api('/api/public/products' + (shop ? '?shopId=' + encoded(shop) : ''));
  if (!app.isConnected) return;
  products = out.products;
  const categories = ['', ...new Set(products.map((p) => p.category).filter(Boolean))];
  if (!categories.includes(cand)) cand = '';
  if (shop) {
    $('.page-title a', app).href = '#/shops';
    $('.page-title h1', app).textContent = products[0]?.shopName || t('nav.shop');
  }
  tabs.innerHTML =
    '<span class="thumb"></span>' +
    categories
      .map(
        (c) =>
          `<button data-cat="${esc(c)}" class="${cand === c ? 'active' : ''}">${esc(categoryName(c) || tr('All products', 'सभी उत्पाद', 'सर्व उत्पादने'))}</button>`,
      )
      .join('');
  function show(sort = false) {
    const input = field.value.trim().toLowerCase();
    const rows = products.filter(
      (p) =>
        (!cand || p.category === cand) &&
        (!onlySaved || saved.includes(p.id)) &&
        [p.name, p.pack, p.brand, p.composition, p.crops, p.category, categoryName(p.category), p.shopName]
          .join(' ')
          .toLowerCase()
          .includes(input),
    );
    if (mode !== 'default') rows.sort((a, b) => (mode === 'asc' ? a.price - b.price : b.price - a.price));
    const filter = new URLSearchParams();
    if (shop) filter.set('shop', shop);
    if (cand) filter.set('category', cand);
    if (onlySaved) filter.set('liked', 1);
    if (input) filter.set('q', field.value);
    if (app.isConnected) {
      try {
        history.replaceState(null, '', '#/shop' + (filter.size ? '?' + filter : ''));
      } catch {
        /* Some file viewers restrict history. */
      }
    }
    const positions = sort
      ? new Map($$('.product', list).map((el) => [el.dataset.id, el.getBoundingClientRect()]))
      : null;
    $('#summary', app).innerHTML =
      `${rows.length} ${tr(rows.length === 1 ? 'product' : 'products', 'उत्पाद', 'उत्पादने')} ${shop ? headerLink('#/shop', t('common.viewAll')) : ''}`;
    const noSaved = onlySaved && !saved.length;
    list.innerHTML = rows.length
      ? rows.map(productCard).join('')
      : emptyState(
          noSaved ? 'heart' : 'search',
          noSaved
            ? tr(
                'Tap a heart to save a product.',
                'पसंदीदा सामान के लिए दिल दबाएँ।',
                'उत्पादन साठवण्यासाठी हृदय दाबा.',
              )
            : tr('No matching products', 'कोई सामान नहीं मिला', 'उत्पादन सापडले नाही'),
          `<button class="btn small secondary" id="clear">${tr('Clear filters', 'फ़िल्टर हटाएँ', 'फिल्टर काढा')}</button>`,
        );
    const reset = $('#clear', list);
    if (reset)
      reset.onclick = () => {
        field.value = '';
        onlySaved = false;
        heart.setAttribute('aria-pressed', false);
        $('button', tabs).click();
      };
    reveal();
    if (positions && !reduced.matches)
      $$('.product', list).forEach((el) => {
        const a = positions.get(el.dataset.id),
          b = el.getBoundingClientRect();
        if (a)
          el.animate(
            [{ transform: `translate(${a.x - b.x}px,${a.y - b.y}px)` }, { transform: 'translate(0)' }],
            { duration: 390, easing: 'cubic-bezier(.22,.75,.25,1)' },
          );
      });
  }
  bindProducts(list, products, () => {
    if (onlySaved) show();
  });
  bindTabs(tabs, (b) => {
    cand = b.dataset.cat;
    show();
  });
  field.oninput = () => show();
  $('#sort', app).onchange = (e) => {
    mode = e.target.value;
    show(true);
  };
  $('#voiceBtn', app).onclick = () =>
    voiceSearch((text) => {
      field.value = text;
      show();
    });
  heart.onclick = () => {
    onlySaved = !onlySaved;
    heart.setAttribute('aria-pressed', onlySaved);
    show();
  };
  show();
}
function bill(items = cart, fees = config, total = totalWithFees()) {
  const subtotal = items.reduce((n, p) => n + p.price * p.qty, 0);
  return `<div class="bill">
 <div class="row"><span>${t('cart.total')}</span><b>${inr(subtotal)}</b></div>
 <div class="row"><span>${t('cart.delivery')}</span><b>${inr(fees.deliveryCharge)}</b></div>
 <div class="row"><span>${t('cart.handling')}</span><b>${inr(fees.handlingCharge)}</b></div>
 <div class="row total"><b>${t('cart.grandTotal')}</b><b class="sum">${inr(total)}</b></div></div>`;
}
const previewTitle = () => tr('Bill estimate', 'बिल का अनुमान', 'अंदाजित बिल');
const estimateNote = () =>
  tr(
    'Demo only. No order placed or payment taken.',
    'सिर्फ़ डेमो। न ऑर्डर हुआ, न भुगतान।',
    'फक्त डेमो. ऑर्डर किंवा पेमेंट झालेले नाही.',
  );
function printReceipt(o) {
  const rows = o?.items || cart;
  openDialog(
    o ? t('order.placed') : previewTitle(),
    `<div class="printer"><div class="slot"></div><div class="exit">
 <div class="paper">${brand()}<strong>${o ? esc(o.id) : demoLabel() + ' · ' + previewTitle()}</strong>
 <p>${o ? esc(o.paymentMode.toUpperCase() + ' · ' + o.paymentStatus) : estimateNote()}</p>
 <div class="lines">${rows.map((p) => `<div class="row"><span>${esc(p.name)} × ${esc(p.qty)}</span><b>${inr(p.qty * p.price)}</b></div>`).join('')}</div>
 ${bill(rows, o || config, o?.total ?? totalWithFees())}
 ${o?.paymentStatus === 'paid' && o.payablePaise && o.payablePaise !== o.totalPaise ? `<div class="row"><span>${tr('Payment amount', 'भुगतान राशि', 'पेमेंट रक्कम')}</span><b>${inr(o.payablePaise / 100)}</b></div>` : ''}
 </div></div></div>
 ${o ? `<a href="#/orders" class="btn">${icon('truck')} ${t('order.track')}</a>` : `<button class="btn" id="printButton">${icon('printer')} ${tr('Print estimate', 'अनुमान प्रिंट करें', 'अंदाज प्रिंट करा')}</button>`}`,
    'receipt-dialog',
  );
  if (!o) $('#printButton').onclick = () => window.print();
}
function screenCart(app, from) {
  if (!cart.length) {
    app.innerHTML =
      pageTitle(t('cart.title'), 'shop') +
      emptyState('shopping-cart', t('cart.empty'), `<a class="btn small" href="#/shop">${t('nav.shop')}</a>`);
    return;
  }
  app.innerHTML =
    pageTitle(t('cart.title'), 'shop') +
    `<div class="cart-layout"><section><h3>${icon('store', 22)} ${esc(cart[0].shopName)}</h3>
 <div id="cartRows">${cart
   .map(
     (row) => `<article data-id="${esc(row.id)}" class="pcard">
 ${pack(row)}<div class="cart-name"><h3>${esc(row.name)}</h3><span class="meta">${esc(row.pack)}</span><b>${inr(row.price * row.qty)}</b></div>
 <div class="controls">${quantityAction(row)}</div></article>`,
   )
   .join('')}</div>
 ${headerLink('#/shop?shop=' + encoded(cart[0].shopId), t('cart.continueShopping'))}</section><section class="panel">
 <h3>${tr('Bill details', 'बिल की जानकारी', 'बिलाचा तपशील')}</h3>${bill()}
 ${STATIC_DEMO ? `<button class="btn" id="estimate">${icon('receipt-text')} ${tr('Preview receipt', 'बिल देखें', 'बिल पाहा')}</button><p class="meta">${estimateNote()}</p>` : `<a class="btn" href="#/checkout">${t('cart.checkout')}</a>`}</section></div>`;
  countUp($('.sum', app), totalWithFees(), from);
  bindProducts($('#cartRows', app), cart);
  if (STATIC_DEMO) $('#estimate', app).onclick = () => printReceipt();
}
function screenCheckout(app) {
  if (!cart.length) {
    location.hash = '#/shop';
    return;
  }
  if (STATIC_DEMO) {
    location.hash = '#/cart';
    return;
  }
  if (!user) {
    location.hash = '#/auth?next=checkout';
    return;
  }
  const grand = totalWithFees(),
    key = crypto.randomUUID?.() || 'co-' + Date.now();
  const modes = config.paymentModes;
  app.innerHTML = `${pageTitle(t('checkout.title'), 'cart')}<section class="panel">
    <label class="f">${esc(t('checkout.address'))}
      <textarea id="addr" rows="2">${esc(user.address || user.village || '')}</textarea></label>
    <h3>${esc(t('checkout.payment'))}</h3>
    <label class="radio-card sel"><input type="radio" name="pay" value="cod" checked>
      <span>${icon('banknote')} ${esc(t('checkout.cod'))}<small>${inr(grand)}</small></span></label>
    ${
      modes.famapp
        ? `<label class="radio-card"><input type="radio" name="pay" value="famapp">
      <span>${icon('smartphone')} ${esc(t('checkout.upi'))}<small>UPI · FamApp</small></span></label>`
        : ''
    }
    ${
      modes.demo
        ? `<label class="radio-card"><input type="radio" name="pay" value="demo">
      <span>${icon('info')} ${esc(t('checkout.demo'))}<small>${esc(t('common.demo'))}</small></span></label>`
        : ''
    }
    <div class="receipt"><div class="row total"><span>${esc(t('cart.grandTotal'))}</span><span>${inr(grand)}</span></div></div>
    <p class="msg" id="coMsg"></p>
    <button class="btn" id="placeBtn">${esc(t('checkout.placeOrder'))} · ${inr(grand)}</button></section>`;
  document
    .querySelectorAll('input[name=pay]')
    .forEach(
      (r) =>
        (r.onchange = () =>
          document
            .querySelectorAll('.radio-card')
            .forEach((c) => c.classList.toggle('sel', c.contains(r) && r.checked))),
    );
  $('#placeBtn').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = '' + t('common.loading');
    try {
      const mode = document.querySelector('input[name=pay]:checked').value;
      const out = await api('/api/orders', {
        method: 'POST',
        body: {
          items: cart.map((i) => ({ id: i.id, qty: i.qty })),
          paymentMode: mode,
          address: $('#addr').value,
          idempotencyKey: key,
        },
      });
      cart = [];
      saveCart();
      if (!app.isConnected) return;
      if (out.duplicate && out.order.paymentStatus === 'pending') {
        location.hash = '#/orders';
        return;
      }
      if (mode === 'cod' || out.duplicate) {
        screenConfirmed(app, out.order);
      } else showPayment(app, out);
    } catch (err) {
      if (!app.isConnected) return;
      $('#coMsg').className = 'msg err';
      $('#coMsg').textContent = err.message;
      btn.disabled = false;
      btn.textContent = t('checkout.placeOrder');
    }
  };
}
function showPayment(app, out) {
  const p = out.payment,
    order = out.order;
  const payable = (p.payablePaise / 100).toFixed(2);
  app.innerHTML = `<h2 class="sec">${icon('smartphone')} ${esc(t('checkout.upi'))}</h2>
    ${p.demo ? `<p><span class="badge demo">${esc(t('common.demo'))}</span></p>` : ''}
    <div class="card" style="text-align:center">
      <div class="meta">${esc(t('checkout.exactAmount', { amount: '₹' + payable }))}</div>
      <div class="price" style="font-size:38px">₹${payable}</div>
      <p>${esc(t('checkout.dontEditNote'))}<br><b>${esc(p.sessionId)}</b></p>
      ${/^upi:\/\/pay\?/i.test(p.upiIntent) && !p.demo ? `<a class="btn" href="${esc(p.upiIntent)}">${esc(t('checkout.payNow', { amount: '₹' + payable }))}</a>` : ''}
      <p class="msg" id="payMsg">${esc(t('common.loading'))}</p>
      ${p.demo ? `<button class="btn" id="demoPaid">${esc(t('checkout.demoPaid'))}</button>` : ''}
      <button class="btn secondary" id="checkPaid" style="margin-top:10px">${esc(t('checkout.checkPaid'))}</button>
    </div>`;
  const check = async (confirmDemo) => {
    try {
      const r = await api(`/api/orders/${order.id}/payment-status`, {
        method: 'POST',
        body: { confirmDemo: Boolean(confirmDemo) },
      });
      if (!app.isConnected || !$('#payMsg', app)) return;
      if (r.status === 'paid') {
        screenConfirmed(app, r.order);
      } else $('#payMsg').textContent = '' + t('checkout.waiting');
    } catch (e) {
      if (!app.isConnected || !$('#payMsg', app)) return;
      $('#payMsg').className = 'msg err';
      $('#payMsg').textContent = e.message;
    }
  };
  $('#checkPaid').onclick = () => check(false);
  const dp = $('#demoPaid');
  if (dp) dp.onclick = () => check(true);
  if (!p.demo) {
    const iv = setInterval(async () => {
      if (!app.isConnected || !$('#payMsg', app)) return clearInterval(iv);
      check(false);
    }, 4000);
  }
}
const ORDER_STEPS = [
  'pending_shop',
  'shop_accepted',
  'ready_for_pickup',
  'assigned',
  'picked_up',
  'out_for_delivery',
  'delivered',
];

function screenConfirmed(app, o) {
  app.innerHTML =
    pageTitle(t('order.placed')) + emptyState('circle-check', o.id, headerLink('#/orders', t('order.track')));
  printReceipt(o);
}
const STEP_ICON = {
  pending_shop: 'receipt-text',
  shop_accepted: 'store',
  ready_for_pickup: 'package',
  assigned: 'user-round',
  picked_up: 'shopping-bag',
  out_for_delivery: 'truck',
  delivered: 'check',
};
async function screenOrders(app) {
  if (!user) {
    app.innerHTML =
      pageTitle(t('nav.orders')) +
      emptyState(
        'package-open',
        STATIC_DEMO
          ? tr('Orders are unavailable in this preview', 'डेमो में ऑर्डर उपलब्ध नहीं हैं', 'डेमोमध्ये ऑर्डर उपलब्ध नाहीत')
          : tr('Log in to track your orders', 'ऑर्डर देखने के लिए लॉगिन करें', 'ऑर्डर पाहण्यासाठी लॉगिन करा'),
        STATIC_DEMO
          ? `<p class="meta">${demoMessage()}</p><a class="btn small" href="#/${cart.length ? 'cart' : 'shop'}">${t(cart.length ? 'cart.title' : 'nav.shop')}</a>`
          : `<a class="btn small" href="#/auth?next=orders">${t('auth.login')}</a>`,
      );
    return;
  }
  if (user.role !== 'farmer') {
    location.hash = '#/dashboard';
    return;
  }
  app.innerHTML = `${pageTitle(t('nav.orders'))}${skeleton(2)}`;
  try {
    const { orders } = await api('/api/farmer/orders');
    if (!app.isConnected) return;
    app.innerHTML =
      `${pageTitle(t('nav.orders'))}` +
      (orders.length
        ? orders
            .map((o) => {
              const idx = ORDER_STEPS.indexOf(o.status);
              return `<article class="card reveal">
        <b>${esc(o.id)}</b> · ${inr(o.total)} · <span class="badge ${o.paymentStatus === 'paid' || o.paymentStatus === 'cod_collected' ? 'open' : 'cod'}">${esc(o.paymentMode.toUpperCase())} ${esc(o.paymentStatus)}</span>
        <div>${o.items.map((i) => esc(i.name) + ' ×' + i.qty).join(', ')}</div>
        ${
          o.status === 'cancelled'
            ? `<p class="msg err">${esc(t('order.status.cancelled'))}</p>`
            : `
        <div class="stepper">${ORDER_STEPS.map(
          (s, i) =>
            `<div class="st ${i <= idx ? 'done' : ''}"><div class="dot">${icon(STEP_ICON[s])}</div>${esc(t('order.status.' + s))}</div>`,
        ).join('')}</div>`
        }
        ${o.status === 'out_for_delivery' && o.otp ? `<div>${esc(t('order.otp'))}</div><div class="otp-big">${esc(o.otp)}</div><p class="meta">${esc(t('order.otpHelp'))}</p>` : ''}
        ${o.deliveryBoy ? `<p>${icon('truck')} ${esc(o.deliveryBoy.name)} <a href="tel:${esc(o.deliveryBoy.mobile)}">${icon('phone', 17)} ${esc(o.deliveryBoy.mobile)}</a></p>` : ''}
        ${['pending_shop', 'shop_accepted'].includes(o.status) ? `<button class="btn secondary" data-cancel="${esc(o.id)}">${esc(t('order.cancel'))} · ${holdLabel()}</button>` : ''}
      </article>`;
            })
            .join('')
        : emptyState('package', t('order.noOrders')));
    $$('[data-cancel]', app).forEach((b) =>
      holdToConfirm(b, async () => {
        try {
          await api(`/api/orders/${b.dataset.cancel}/action`, { method: 'PUT', body: { action: 'cancel' } });
          toast(t('order.status.cancelled'));
          router();
        } catch (e) {
          toast(e.message);
        }
      }),
    );
    reveal();
  } catch (e) {
    app.innerHTML = emptyState('wifi-off', e.message);
  }
}

const holdLabel = () => tr('Hold to confirm', 'दबाकर रखें', 'दाबून ठेवा');
function holdToConfirm(b, fn) {
  let timer = null,
    start,
    running = false,
    keyboard = false;
  const cancel = () => {
    clearTimeout(timer);
    timer = null;
    b.classList.remove('holding');
    keyboard = false;
  };
  const confirm = async () => {
    cancel();
    if (!b.isConnected || running) return;
    running = true;
    b.disabled = true;
    try {
      await fn();
    } catch (e) {
      toast(e.message);
    } finally {
      running = false;
      b.disabled = false;
    }
  };
  const begin = () => {
    if (timer || running) return;
    b.classList.add('holding');
    timer = setTimeout(confirm, 900);
  };
  b.onpointerdown = (e) => {
    if (e.isPrimary && e.button === 0) {
      start = [e.clientX, e.clientY];
      begin();
    }
  };
  b.onpointermove = (e) => {
    if (timer && start && !keyboard && Math.hypot(start[0] - e.clientX, start[1] - e.clientY) > 12) cancel();
  };
  b.onpointerup = b.onpointercancel = b.onpointerleave = b.onblur = cancel;
  b.oncontextmenu = (e) => e.preventDefault();
  b.onkeydown = (e) => {
    if (['Enter', ' '].includes(e.key)) {
      e.preventDefault();
      keyboard = true;
      begin();
    } else cancel();
  };
  b.onkeyup = cancel;
  b.onclick = (e) => {
    if (e.detail === 0 && !keyboard && confirmAction()) confirm();
  };
  function confirmAction() {
    return window.confirm(b.textContent + '?');
  }
}
