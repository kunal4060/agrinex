'use strict';
function field(id, label, attrs = '', area = false) {
  const tag = area ? 'textarea' : 'input';
  return `<label class="f" for="${id}">${esc(label)}<span class="field"><${tag} id="${id}" ${attrs}>${area ? '</textarea>' : ''}${icon('circle-check', 19)}</span></label>`;
}
function bindFields(parent) {
  $$('input,textarea', parent).forEach((el) =>
    el.addEventListener('input', () => {
      el.parentElement.classList.toggle('valid', !!el.value.trim() && el.checkValidity());
    }),
  );
}
function screenAuth(app, params) {
  if (user) {
    location.hash = '#/dashboard';
    return;
  }
  const next = params.get('next') || 'home';
  const input = (id, key, attr = '') => field(id, t('auth.' + key), attr);
  const create = tr('Sign up', 'खाता बनाएँ', 'खाते उघडा');
  const title = tr('Welcome back', 'फिर से स्वागत है', 'पुन्हा स्वागत आहे');
  app.innerHTML = `<section class="access">
  <aside class="photo-panel">
   <a href="#/home" class="round" aria-label="${t('common.back')}">${icon('chevron-left')}</a>
   <div><h2>${tr('Your farm,<br>all in one place.', 'आपकी खेती,<br>सब एक जगह।', 'तुमची शेती,<br>सर्व एकाच ठिकाणी.')}</h2></div>
  </aside>
  <div class="account-body">
   <div class="intro"><h1 id="authTitle">${title}</h1>${demoBadge()}</div>
   <p class="meta">${STATIC_DEMO ? demoMessage() : esc(t('auth.guestNote'))}</p>
   <div class="tabs" id="authTabs"><span class="thumb"></span>
     <button class="active" data-tab="login">${t('auth.login')}</button><button data-tab="signup">${create}</button></div>
   <form id="authForm">
   <fieldset ${STATIC_DEMO ? 'disabled' : ''}>
    <fieldset id="signupFields" hidden disabled>
     ${input('aName', 'name', 'required maxlength="80" autocomplete="name"')}
     <div class="form-row">${input('aMobile', 'mobile', 'required inputmode="numeric" minlength="10" maxlength="10" pattern="[6-9][0-9]{9}" autocomplete="tel"')}${input('aVillage', 'village', 'required maxlength="80"')}</div>
     <label class="f">${t('auth.role')}<select id="aRole">${['farmer', 'shopkeeper', 'delivery', 'labour'].map((r) => `<option value="${r}">${t('auth.role.' + r)}</option>`).join('')}</select></label>
     <fieldset id="shopFields" hidden disabled>${input('aShopName', 'shopName', 'required')}${input('aShopOwner', 'shopOwner', 'required')}</fieldset>
    </fieldset>
    ${field('aEmail', tr('Email', 'ईमेल', 'ईमेल'), 'type="email" autocomplete="email" required placeholder="name@example.com" maxlength="120"')}
    <label class="f" for="aPass">${t('auth.password')}</label>
    <div class="password"><input id="aPass" type="password" autocomplete="current-password" placeholder="••••••••" required><button id="showPass" type="button" aria-label="${t('auth.password')}" aria-pressed="false">${icon('eye', 19)}</button></div>
    <small id="passHint" role="status"></small></fieldset>
    <p class="msg" id="authMsg" role="alert"></p>
    ${STATIC_DEMO ? `<a class="btn" href="#/home">${tr('Continue as guest', 'बिना लॉगिन आगे बढ़ें', 'लॉगिनशिवाय पुढे जा')}</a>` : `<button class="btn" id="authSubmit">${t('auth.login')}</button>`}
   </form>
   ${!STATIC_DEMO && config.demoAccounts ? `<details><summary>${tr('Demo accounts', 'डेमो खाते', 'डेमो खाती')}</summary>${['farmer', 'shop', 'delivery', 'labour', 'admin'].map((k) => `<button class="choice" data-login="${k}">${k}@agrinex.demo</button>`).join('')}</details>` : ''}
  </div></section>`;
  let mode = 'login';
  const form = $('#authForm', app),
    signup = $('#signupFields', app),
    shop = $('#shopFields', app),
    message = $('#authMsg', app),
    button = $('#authSubmit', app);
  const pass = $('#aPass', app),
    hint = $('#passHint', app);
  function feedback() {
    const ok = pass.value.length >= 8;
    hint.innerHTML =
      mode === 'signup' && !STATIC_DEMO
        ? (ok ? icon('check', 16) : '') + tr('At least 8 characters', 'कम से कम 8 अक्षर', 'किमान 8 अक्षरे')
        : '';
    hint.classList.toggle('ok', ok);
  }
  bindTabs($('#authTabs', app), (b) => {
    mode = b.dataset.tab;
    const login = mode === 'login';
    signup.hidden = signup.disabled = login;
    $('#authTitle', app).textContent = login ? title : create;
    if (button) button.textContent = login ? t('auth.login') : create;
    pass.autocomplete = login ? 'current-password' : 'new-password';
    pass.minLength = login ? 1 : 8;
    message.textContent = '';
    feedback();
  });
  if (STATIC_DEMO) {
    form.onsubmit = (e) => e.preventDefault();
    return;
  }
  $('#aRole', app).onchange = (e) => {
    shop.disabled = shop.hidden = e.target.value !== 'shopkeeper';
  };
  $('#aMobile', app).oninput = (e) => (e.target.value = e.target.value.replace(/\D/g, '').slice(0, 10));
  $('#showPass', app).onclick = (e) => {
    const b = e.currentTarget;
    pass.type = pass.type === 'password' ? 'text' : 'password';
    b.setAttribute('aria-pressed', pass.type === 'text');
    b.innerHTML = icon(pass.type === 'password' ? 'eye' : 'eye-off', 19);
  };
  $$('[data-login]', app).forEach(
    (b) =>
      (b.onclick = () => {
        $('[data-tab=login]', app).click();
        $('#aEmail', app).value = b.dataset.login + '@agrinex.demo';
        pass.value = 'agrinex123';
        $('details', app).open = false;
        button.focus();
      }),
  );
  bindFields(form);
  pass.addEventListener('input', feedback);
  form.onsubmit = async (e) => {
    e.preventDefault();
    button.disabled = true;
    message.textContent = '';
    const body = { email: $('#aEmail', app).value.trim(), password: pass.value };
    if (mode === 'signup')
      Object.assign(body, {
        name: $('#aName', app).value,
        mobile: $('#aMobile', app).value,
        village: $('#aVillage', app).value,
        role: $('#aRole', app).value,
        shopName: $('#aShopName', app).value,
        shopOwnerName: $('#aShopOwner', app).value,
      });
    try {
      const out = await api('/api/auth/' + mode, { method: 'POST', body });
      if (out.pendingApproval) {
        message.className = 'msg ok';
        message.textContent = out.message;
        return;
      }
      if (!out.token || !out.user) throw Error(t('common.error'));
      user = out.user;
      token = out.token;
      write('user', user);
      write('token', token);
      toast(out.message);
      if (app.isConnected) location.hash = user.role === 'farmer' ? '#/' + next : '#/dashboard';
      else renderNav();
    } catch (err) {
      message.className = 'msg err';
      message.textContent = err.message;
    } finally {
      button.disabled = false;
    }
  };
}
let draft = { subject: '', message: '' };
function screenHelp(app) {
  const phone = String(config.supportPhone || '1800-180-1551'),
    digits = phone.replace(/[^\d+]/g, '');
  const title = tr('Help centre', 'सहायता केंद्र', 'मदत केंद्र');
  app.innerHTML =
    pageTitle(title) +
    `<div class="help-grid">
 <aside>
  <section class="call-panel">
    <i class="medallion">${icon('headset', 27)}</i>
    <h2>${t('help.callCentre')}</h2><p>${config.supportPhone ? 'AgriNex' : 'Kisan Call Centre'}</p>
    <a class="btn primary" href="tel:${digits}">${icon('phone', 19)} ${esc(phone)}</a>
    ${config.whatsapp ? `<a class="btn glass" href="https://wa.me/${String(config.whatsapp).replace(/\D/g, '')}" target="_blank" rel="noopener">${icon('message-circle')} WhatsApp</a>` : ''}
  </section>
  <div class="faq">${[
    [
      tr('How do I shop?', 'खरीदारी कैसे करें?', 'खरेदी कशी करू?'),
      tr(
        'Choose a nearby shop and add products to your cart. Each order comes from one shop.',
        'पास की दुकान चुनकर सामान कार्ट में डालें। एक ऑर्डर में एक दुकान का सामान रखें।',
        'जवळचे दुकान निवडून वस्तू कार्टमध्ये टाका. एका ऑर्डरमध्ये एकाच दुकानाचे सामान ठेवा.',
      ),
    ],
    [
      tr('Where are my orders?', 'मेरे ऑर्डर कहाँ हैं?', 'माझ्या ऑर्डर कुठे आहेत?'),
      STATIC_DEMO
        ? demoMessage()
        : tr(
            'Open My orders and log in with your farmer account to track deliveries.',
            'मेरे ऑर्डर खोलकर किसान खाते से लॉगिन करें।',
            'माझ्या ऑर्डर उघडून शेतकरी खात्याने लॉगिन करा.',
          ),
    ],
    [
      tr('How do I change language?', 'भाषा कैसे बदलें?', 'भाषा कशी बदलू?'),
      tr(
        'Tap the globe at the top and choose English, Hindi or Marathi.',
        'ऊपर ग्लोब पर टैप करें और भाषा चुनें।',
        'वरच्या ग्लोबवर टॅप करून भाषा निवडा.',
      ),
    ],
  ]
    .map(
      ([label, body]) => `<details><summary>${label}${icon('plus', 18)}</summary><p>${esc(body)}</p></details>`,
    )
    .join('')}</div>
 </aside>
 <form id="complaint" class="panel">
  <h2>${STATIC_DEMO ? tr('Draft a complaint', 'शिकायत लिखें', 'तक्रार लिहा') : esc(t('help.complaint'))}</h2>
  ${STATIC_DEMO ? `<p class="meta">${tr('Copy your draft here. Sending is available in the connected app.', 'यहाँ ड्राफ्ट कॉपी करें। शिकायत भेजने के लिए पूरा ऐप चाहिए।', 'येथे मसुदा कॉपी करा. तक्रार पाठवण्यासाठी पूर्ण ॲप लागेल.')}</p>` : ''}
  ${field('cSub', t('help.subject'), 'required maxlength="150"')}
  ${field('cMsg', t('help.message'), 'required maxlength="1000" rows="5"', true)}
  <button class="btn" id="cSend">${STATIC_DEMO ? icon('copy') + tr('Copy draft', 'कॉपी करें', 'कॉपी करा') : icon('send', 18) + t('ai.send')}</button>
  <p class="msg" id="cOut" role="status"></p>
 </form></div>
 ${user ? `<button class="btn secondary" id="logoutBtn">${icon('log-out')} ${t('auth.logout')} · ${esc(user.name)}</button>` : ''}`;
  const form = $('#complaint', app),
    sub = $('#cSub', app),
    msg = $('#cMsg', app),
    btn = $('#cSend', app),
    out = $('#cOut', app);
  const original = btn.innerHTML;
  sub.value = draft.subject;
  msg.value = draft.message;
  bindFields(form);
  form.oninput = () => {
    btn.innerHTML = original;
    out.textContent = '';
    draft = { subject: sub.value, message: msg.value };
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!sub.value.trim() || !msg.value.trim()) {
      out.className = 'msg err';
      out.textContent = t('help.subject') + ' · ' + t('help.message');
      return;
    }
    if (!STATIC_DEMO && !user) {
      location.hash = '#/auth?next=help';
      return;
    }
    btn.disabled = true;
    try {
      if (STATIC_DEMO) {
        await navigator.clipboard.writeText(sub.value + '\n\n' + msg.value);
        out.textContent = tr(
          'Draft copied. Nothing was sent.',
          'ड्राफ्ट कॉपी हुआ। भेजा नहीं गया।',
          'मसुदा कॉपी झाला. पाठवलेला नाही.',
        );
      } else {
        const r = await api('/api/complaints', { method: 'POST', body: draft });
        out.textContent = r.message;
        draft = { subject: '', message: '' };
        form.reset();
        $$('.valid', form).forEach((el) => el.classList.remove('valid'));
      }
      out.className = 'msg ok';
      btn.innerHTML =
        icon('check-check') +
        (STATIC_DEMO ? tr('Copied', 'कॉपी हुआ', 'कॉपी झाले') : tr('Sent', 'भेज दिया', 'पाठवले'));
    } catch (err) {
      out.className = 'msg err';
      if (STATIC_DEMO) {
        out.textContent = tr(
          'Select and copy your text manually.',
          'टेक्स्ट चुनकर कॉपी करें।',
          'मजकूर निवडून कॉपी करा.',
        );
        msg.select();
      } else out.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  };
  const logout = $('#logoutBtn', app);
  if (logout)
    logout.onclick = async () => {
      logout.disabled = true;
      try {
        await api('/api/auth/logout', { method: 'POST' });
      } catch {}
      user = null;
      token = '';
      write('token', null);
      write('user', null);
      $('#announcement').hidden = true;
      draft = { subject: '', message: '' };
      location.hash = '#/home';
    };
}
