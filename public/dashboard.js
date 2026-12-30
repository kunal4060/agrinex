'use strict';
/* role dashboards (shopkeeper / delivery / labour / admin) */
async function screenDashboard(app) {
  if (!user) {
    location.hash = '#/auth';
    return;
  }
  app.innerHTML = `<h2 class="sec">${icon('user-round')} ${esc(user.name)} · ${esc(user.role)}</h2>${skeleton(2)}`;
  try {
    const routes = { shopkeeper: dashShop, delivery: dashDelivery, labour: dashLabour, admin: dashAdmin };
    if (!Object.hasOwn(routes, user.role)) {
      location.hash = '#/orders';
      return;
    }
    await routes[user.role](app);
    $$('button', app).forEach((b) => {
      if (!b.onclick || b.hasAttribute('data-del')) return;
      const run = b.onclick;
      b.onclick = async (e) => {
        b.disabled = true;
        try {
          await run(e);
        } catch (error) {
          toast(error.message);
        } finally {
          b.disabled = false;
        }
      };
    });
  } catch (e) {
    app.innerHTML = emptyState('wifi-off', e.message);
  }
}
async function dashShop(app) {
  const d = await api('/api/shopkeeper/me');
  if (!app.isConnected) return;
  app.innerHTML = `${pageTitle(d.shop.name)}
    <p><span class="badge ${d.shop.approvalStatus === 'approved' ? 'open' : 'demo'}">${esc(d.shop.approvalStatus)}</span>
    <button class="btn small secondary" id="openToggle">${esc(t(d.shop.isOpen ? 'shop.open' : 'shop.closed'))}</button></p>
    <div class="tiles">
      <div class="tile"><span class="ic">${icon('package')}</span>${d.stats.totalOrders}<small>${esc(t('nav.orders'))}</small></div>
      <div class="tile"><span class="ic">${icon('clock')}</span>${d.stats.pending}<small>${tr('Pending', 'बाकी', 'प्रलंबित')}</small></div>
      <div class="tile"><span class="ic">${icon('wallet')}</span><span class="count" id="salesCount">${inr(d.stats.deliveredSales)}</span><small>${tr('Sales', 'बिक्री', 'विक्री')}</small></div>
      <div class="tile"><span class="ic">${icon('triangle-alert')}</span>${d.stats.lowStock}<small>${tr('Low stock', 'कम स्टॉक', 'कमी साठा')}</small></div>
    </div>
    <h2 class="sec">${esc(t('nav.orders'))}</h2>
    ${
      d.orders
        .map(
          (
            o,
          ) => `<article class="card order-card"><b>${esc(o.id)}</b> · ${esc(o.farmerName)} · ${inr(o.total)} · ${esc(window.I18N[lang]['order.status.' + o.status] || o.status)}
      <div>${o.items.map((i) => esc(i.name) + ' ×' + i.qty).join(', ')}</div>
      ${
        o.status === 'pending_shop'
          ? `<button class="btn small" data-act="accept" data-id="${esc(o.id)}">${tr('Accept', 'स्वीकार करें', 'स्वीकारा')}</button>
        <button class="btn small secondary" data-act="reject" data-id="${esc(o.id)}">${tr('Reject', 'अस्वीकार करें', 'नाकारा')}</button>`
          : ''
      }
      ${o.status === 'shop_accepted' ? `<button class="btn small" data-act="ready" data-id="${esc(o.id)}">${icon('package')} ${tr('Ready for pickup', 'पिकअप के लिए तैयार', 'पिकअपसाठी तयार')}</button>` : ''}
    </article>`,
        )
        .join('') || emptyState('package', t('order.noOrders'))
    }
    <h2 class="sec">${esc(t('shop.products'))}</h2>
    <div class="searchbar"><input id="masterQ" placeholder="${tr('Master catalogue (507)', 'उत्पाद सूची (507)', 'उत्पादन यादी (507)')}" aria-label="Master catalogue"><button id="masterBtn" aria-label="Search">${icon('search')}</button></div>
    <div id="masterList"></div>
    ${d.products
      .map(
        (p) => `<article class="pcard"><div style="flex:1"><h3>${esc(p.name)}</h3>
      <div class="price">${inr(p.price)}</div><div class="meta">${tr('Stock', 'स्टॉक', 'साठा')}: ${p.stock}</div></div>
      <button class="btn small secondary" aria-label="${esc(t('cart.remove') + ' ' + p.name + ' · ' + holdLabel())}" data-del="${esc(p.id)}">${icon('trash-2')} ${holdLabel()}</button></article>`,
      )
      .join('')}`;
  countUp($('#salesCount'), d.stats.deliveredSales);
  $('#openToggle').onclick = async () => {
    await api('/api/shopkeeper/shop', { method: 'PUT', body: { isOpen: !d.shop.isOpen } });
    router();
  };
  document.querySelectorAll('[data-act]').forEach(
    (b) =>
      (b.onclick = async () => {
        try {
          await api(`/api/orders/${b.dataset.id}/action`, { method: 'PUT', body: { action: b.dataset.act } });
          router();
        } catch (e) {
          toast(e.message);
        }
      }),
  );
  document.querySelectorAll('[data-del]').forEach((b) =>
    holdToConfirm(b, async () => {
      await api('/api/shopkeeper/products/' + b.dataset.del, { method: 'DELETE' });
      router();
    }),
  );
  $('#masterQ').onkeydown = (e) => {
    if (e.key === 'Enter') $('#masterBtn').click();
  };
  $('#masterBtn').onclick = async () => {
    const { products } = await api(
      '/api/shopkeeper/master-catalogue?q=' + encodeURIComponent($('#masterQ').value),
    );
    if (!app.isConnected) return;
    $('#masterList').innerHTML = products
      .map(
        (p) => `<article class="pcard"><div style="flex:1">
      <h3>${esc(p.name)}</h3><div class="meta">${esc(p.brand)} · ${esc(p.pack)}</div>
      <div class="price">${inr(p.price)}</div></div>
      <button class="btn small" data-master="${esc(p.id)}">+ ${tr('Add', 'जोड़ें', 'जोडा')}</button></article>`,
      )
      .join('');
    document.querySelectorAll('[data-master]').forEach(
      (b) =>
        (b.onclick = async () => {
          try {
            await api('/api/shopkeeper/products', {
              method: 'POST',
              body: { masterId: b.dataset.master, stock: 20 },
            });
            toast(tr('Saved', 'सहेजा गया', 'जतन केले'));
            router();
          } catch (e) {
            toast(e.message);
          }
        }),
    );
  };
}
async function dashDelivery(app) {
  const d = await api('/api/delivery/me');
  if (!app.isConnected) return;
  app.innerHTML = `${pageTitle(user.name)}
    <div class="tiles">
      <div class="tile"><span class="ic">${icon('wallet')}</span><span class="count" id="earnCount">${inr(d.earnings)}</span><small>${tr('Earnings', 'कमाई', 'कमाई')}</small></div>
      <button class="tile" id="onlineToggle"><span class="ic">${icon(d.profile?.online ? 'radio' : 'circle-x')}</span>${d.profile?.online ? tr('Online', 'ऑनलाइन', 'ऑनलाइन') : tr('Offline', 'ऑफलाइन', 'ऑफलाइन')}<small>${tr('Tap to change', 'बदलने के लिए दबाएँ', 'बदलण्यासाठी दाबा')}</small></button>
    </div>
    <h2 class="sec">${esc(t('nav.orders'))}</h2>
    ${
      d.orders
        .map(
          (
            o,
          ) => `<article class="card order-card"><b>${esc(o.id)}</b> · ${esc(o.village)} · ${inr(o.total)} · ${esc(window.I18N[lang]['order.status.' + o.status] || o.status)}
      <div>${o.items.map((i) => esc(i.name) + ' ×' + i.qty).join(', ')}</div>
      ${o.farmerMobile ? `<div>${icon('phone', 17)} <a href="tel:${esc(o.farmerMobile)}">${esc(o.farmerMobile)}</a> · ${esc(o.address)}</div>` : ''}
      ${o.status === 'ready_for_pickup' && !o.deliveryBoyId ? `<button class="btn small" data-act="accept" data-id="${esc(o.id)}">${tr('Accept', 'स्वीकार करें', 'स्वीकारा')}</button>` : ''}
      ${o.status === 'assigned' ? `<button class="btn small" data-act="pickup" data-id="${esc(o.id)}">${icon('package')} ${tr('Pickup', 'पिकअप', 'पिकअप')}</button>` : ''}
      ${o.status === 'picked_up' ? `<button class="btn small" data-act="out_for_delivery" data-id="${esc(o.id)}">${icon('truck')} ${tr('Out for delivery', 'डिलीवरी के लिए निकले', 'वितरणासाठी निघाले')}</button>` : ''}
      ${
        o.status === 'out_for_delivery'
          ? `<div style="display:flex;gap:8px;margin-top:10px">
        <input id="otp-${esc(o.id)}" inputmode="numeric" maxlength="6" placeholder="OTP" style="flex:1;min-height:56px;font-size:22px;text-align:center;border:2px solid var(--green);border-radius:12px">
        <button class="btn small" data-deliver="${esc(o.id)}">${tr('Delivered', 'डिलीवर हुआ', 'पोहोचले')}</button></div>`
          : ''
      }
    </article>`,
        )
        .join('') || emptyState('truck', t('order.noOrders'))
    }`;
  countUp($('#earnCount'), d.earnings);
  $('#onlineToggle').onclick = async () => {
    const pos = d.profile?.online ? null : await getCoords();
    await api('/api/delivery/status', {
      method: 'PUT',
      body: { online: !d.profile?.online, latitude: pos?.latitude, longitude: pos?.longitude },
    });
    router();
  };
  document.querySelectorAll('[data-act]').forEach(
    (b) =>
      (b.onclick = async () => {
        try {
          await api(`/api/orders/${b.dataset.id}/action`, { method: 'PUT', body: { action: b.dataset.act } });
          router();
        } catch (e) {
          toast(e.message);
        }
      }),
  );
  document.querySelectorAll('[data-deliver]').forEach(
    (b) =>
      (b.onclick = async () => {
        try {
          await api(`/api/orders/${b.dataset.deliver}/action`, {
            method: 'PUT',
            body: { action: 'delivered', otp: $('#otp-' + b.dataset.deliver).value },
          });
          toast(t('order.status.delivered'));
          router();
        } catch (e) {
          toast(e.message);
        }
      }),
  );
}
async function dashLabour(app) {
  const { requests } = await api('/api/labour/requests');
  if (!app.isConnected) return;
  app.innerHTML = `${pageTitle(t('labour.title'))}
    <form id="teamForm" class="card">
      <label class="f">${tr('Team name', 'टीम का नाम', 'गटाचे नाव')}<input id="ltName" required></label>
      <label class="f">${esc(t('auth.village'))}<input id="ltVillage" required></label>
      <label class="f">${tr('Names (comma separated)', 'सभी नाम, अल्पविराम से अलग करें', 'सर्व नावे स्वल्पविरामाने वेगळी करा')}<textarea id="ltNames" required rows="2"></textarea></label>
      <label class="f">${tr('Count', 'मज़दूरों की संख्या', 'मजुरांची संख्या')}<input id="ltCount" required type="number" min="1"></label>
      <label class="f">${esc(t('auth.mobile'))}<input id="ltMobile" required pattern="[6-9][0-9]{9}" inputmode="numeric" maxlength="10"></label>
      <label class="f">${esc(t('labour.ratePerDay', { amount: '₹' }))}<input required id="ltRate" type="number" min="0"></label>
      <label class="f">${tr('Work', 'काम', 'काम')}<input id="ltWork"></label>
      <p class="msg" id="ltMsg"></p><button class="btn">${esc(t('common.save'))}</button>
    </form>
    <h2 class="sec">${tr('Requests', 'अनुरोध', 'विनंत्या')}</h2>
    ${
      requests
        .map(
          (r) => `<article class="card"><b>${esc(r.farmerName)}</b> · ${esc(r.farmerVillage)} · ${esc(r.status)}
      <div>${icon('phone', 17)} <a href="tel:${esc(r.farmerMobile)}">${esc(r.farmerMobile)}</a></div>
      ${
        r.status === 'pending'
          ? `<button class="btn small" aria-label="${tr('Accept', 'स्वीकार करें', 'स्वीकारा')}" data-req="accepted" data-id="${esc(r.id)}">${icon('check')}</button>
        <button class="btn small secondary" aria-label="${tr('Reject', 'अस्वीकार करें', 'नाकारा')}" data-req="rejected" data-id="${esc(r.id)}">${icon('x')}</button>`
          : ''
      }
    </article>`,
        )
        .join('') ||
      emptyState('users-round', tr('No work requests yet', 'अभी कोई अनुरोध नहीं', 'अद्याप विनंत्या नाहीत'))
    }`;
  $('#ltNames').oninput = (e) => {
    const count = e.target.value.split(/[,\n]+/).filter((v) => v.trim()).length;
    $('#ltCount').value = count || '';
  };
  $('#teamForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/api/labour/team', {
        method: 'PUT',
        body: {
          name: $('#ltName').value,
          village: $('#ltVillage').value,
          labourNames: $('#ltNames').value,
          count: Number($('#ltCount').value),
          leaderMobile: $('#ltMobile').value,
          rate: Number($('#ltRate').value),
          work: $('#ltWork').value,
        },
      });
      toast(tr('Saved', 'सहेजा गया', 'जतन केले'));
      router();
    } catch (err) {
      $('#ltMsg').className = 'msg err';
      $('#ltMsg').textContent = err.message;
    }
  };
  document.querySelectorAll('[data-req]').forEach(
    (b) =>
      (b.onclick = async () => {
        await api('/api/labour/requests/' + b.dataset.id, { method: 'PUT', body: { status: b.dataset.req } });
        router();
      }),
  );
}
async function dashAdmin(app) {
  const [ov, shops, users, complaints] = await Promise.all([
    api('/api/admin/overview'),
    api('/api/admin/shops'),
    api('/api/admin/users'),
    api('/api/admin/complaints'),
  ]);
  const s = ov.stats;
  if (!app.isConnected) return;
  app.innerHTML = `<h2 class="sec">${icon('shield-check')} ${tr('Admin', 'प्रशासक', 'प्रशासक')}</h2>
    <div class="tiles">
      <div class="tile"><span class="ic">${icon('users-round')}</span>${s.farmers}<small>${tr('Farmers', 'किसान', 'शेतकरी')}</small></div>
      <div class="tile"><span class="ic">${icon('store')}</span>${s.shops} (${s.pendingShops} ${tr('pending', 'बाकी', 'प्रलंबित')})<small>${tr('Shops', 'दुकानें', 'दुकाने')}</small></div>
      <div class="tile"><span class="ic">${icon('package')}</span>${s.orders}<small>${t('nav.orders')}</small></div>
      <div class="tile"><span class="ic">${icon('wallet')}</span>${inr(s.deliveredSales)}<small>${tr('Sales', 'बिक्री', 'विक्री')} · 5% = ${inr(s.commissionDue)}</small></div>
    </div>
    <h2 class="sec">${icon('store')} ${tr('Shops', 'दुकानें', 'दुकाने')}</h2>
    ${shops.shops
      .map(
        (sh) => `<article class="card"><b>${esc(sh.name)}</b> · ${esc(sh.village)} · ${esc(sh.approvalStatus)}
      ${
        sh.approvalStatus === 'pending'
          ? `<div style="display:flex;gap:8px;margin-top:8px">
        <button class="btn small" data-shop="approved" data-id="${esc(sh.id)}">${tr('Approve', 'मंज़ूरी दें', 'मान्यता द्या')}</button>
        <button class="btn small secondary" data-shop="rejected" data-id="${esc(sh.id)}">${tr('Reject', 'अस्वीकार करें', 'नाकारा')}</button></div>`
          : ''
      }
    </article>`,
      )
      .join('')}
    <h2 class="sec">${icon('users-round')} ${tr('Users', 'उपयोगकर्ता', 'वापरकर्ते')}</h2>
    ${users.users
      .map(
        (u) => `<article class="card"><b>${esc(u.name)}</b> · ${esc(u.role)} · ${esc(u.status)}<br>
      <small>${esc(u.email)} · ${esc(u.mobile)}</small>
      ${u.role !== 'admin' ? `<button class="btn small secondary" data-user="${esc(u.id)}" data-status="${u.status === 'blocked' || u.status.startsWith('pending') ? 'active' : 'blocked'}">${u.status === 'blocked' ? tr('Unblock', 'अनब्लॉक', 'अनब्लॉक') : u.status.startsWith('pending') ? tr('Approve', 'मंज़ूरी दें', 'मान्यता द्या') : tr('Block', 'ब्लॉक', 'ब्लॉक')}</button>` : ''}
    </article>`,
      )
      .join('')}
    <h2 class="sec">${icon('megaphone')} ${tr('Announcement', 'घोषणा', 'सूचना')}</h2>
    <div class="card"><label class="f">${tr('Message', 'संदेश', 'संदेश')}<textarea id="annMsg" rows="2"></textarea></label>
      <button class="btn" id="annSend">${esc(t('ai.send'))}</button></div>
    <h2 class="sec">${icon('trending-up')} ${tr('Mandi price add', 'मंडी भाव जोड़ें', 'बाजारभाव जोडा')}</h2>
    <div class="card">
      <label class="f">${tr('Commodity', 'फसल', 'पीक')}<input id="mCommodity"></label>
      <label class="f">${tr('Market', 'मंडी', 'बाजार')}<input id="mMarket"></label>
      <label class="f">${tr('Min / Max / Modal ₹', 'न्यूनतम / अधिकतम / सामान्य भाव ₹', 'किमान / कमाल / प्रचलित भाव ₹')}<input id="mPrices" placeholder="1400,2100,1800"></label>
      <button class="btn" id="mSend">${esc(t('common.save'))}</button></div>
    <h2 class="sec">${icon('triangle-alert')} ${tr('Complaints', 'शिकायतें', 'तक्रारी')} (${s.complaintsOpen} ${tr('open', 'खुली', 'खुल्या')})</h2>
    ${complaints.complaints.map((c) => `<article class="card"><b>${esc(c.subject)}</b> · ${esc(c.status)}<p>${esc(c.message)}</p></article>`).join('') || emptyState('check', tr('No complaints', 'कोई शिकायत नहीं', 'तक्रारी नाहीत'))}`;
  document.querySelectorAll('[data-shop]').forEach(
    (b) =>
      (b.onclick = async () => {
        await api(`/api/admin/shops/${b.dataset.id}/approval`, {
          method: 'PUT',
          body: { status: b.dataset.shop },
        });
        router();
      }),
  );
  document.querySelectorAll('[data-user]').forEach(
    (b) =>
      (b.onclick = async () => {
        await api('/api/admin/users/' + b.dataset.user, { method: 'PUT', body: { status: b.dataset.status } });
        router();
      }),
  );
  $('#annSend').onclick = async () => {
    await api('/api/admin/announcements', {
      method: 'POST',
      body: { message: $('#annMsg').value, audience: 'all' },
    });
    toast(tr('Saved', 'सहेजा गया', 'जतन केले'));
  };
  $('#mSend').onclick = async () => {
    const [min, max, modal] = $('#mPrices').value.split(',').map(Number);
    try {
      await api('/api/admin/mandi', {
        method: 'POST',
        body: {
          commodity: $('#mCommodity').value,
          market: $('#mMarket').value,
          minPrice: min,
          maxPrice: max,
          modalPrice: modal,
        },
      });
      toast(tr('Saved', 'सहेजा गया', 'जतन केले'));
    } catch (e) {
      toast(e.message);
    }
  };
}
