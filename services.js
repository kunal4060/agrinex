'use strict';
function serviceHead(type, title, sub) {
  return (
    pageTitle(title) +
    `<div class="service-head ${type}"><div>${sub}</div><span class="art art-${type}"></span></div>`
  );
}
const dateLabel = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Intl.DateTimeFormat(lang + '-IN-u-nu-latn', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }).format(new Date(value + 'T12:00:00'))
    : value;
function climate(code) {
  if (code === 0) return ['sun', tr('Clear', 'साफ़', 'स्वच्छ')];
  if (code <= 3) return ['cloud-sun', tr('Cloudy', 'बादल', 'ढगाळ')];
  if (code <= 48) return ['cloud-fog', tr('Fog', 'कोहरा', 'धुके')];
  if (code >= 95) return ['cloud-lightning', tr('Thunderstorms', 'आँधी और बारिश', 'वादळी पाऊस')];
  return ['cloud-rain', tr('Precipitation', 'वर्षा', 'पर्जन्य')];
}
async function screenWeather(app) {
  app.innerHTML =
    serviceHead('weather', t('weather.title'), locationButton()) +
    '<div id="forecast">' +
    skeleton(2) +
    '</div>';
  const view = $('#forecast', app);
  try {
    const w = await api('/api/weather?' + locationParams()),
      c = w.current,
      d = w.daily;
    if (!c || !d?.time?.length) throw Error();
    const [ic, label] = climate(c.weather_code);
    const caution = c.wind_speed_10m >= 15 || c.precipitation > 0;
    view.innerHTML = `<div class="two-col">
    <section class="panel now"><span class="meta">${t('common.today')} · ${esc(c.time?.slice(11, 16))}</span>
     <div class="degree">${icon(ic, 53)} ${Math.round(c.temperature_2m)}°C</div>
     <h3>${label}</h3><div class="conditions">
       <div>${icon('cloud-rain')}${Number(c.precipitation)} mm</div><div>${icon('wind')}${Number(c.wind_speed_10m)} km/h</div><div>${icon('droplet')}${Number(c.relative_humidity_2m)}%</div></div>
     ${notice(caution ? t('weather.sprayNo') : tr('Before spraying, check rain and wind again and follow the product label.', 'छिड़काव से पहले हवा और बारिश दोबारा जाँचें। उत्पाद के लेबल का पालन करें।', 'फवारणीपूर्वी वारा आणि पाऊस पुन्हा तपासा. उत्पादनावरील सूचना पाळा.'), 'leaf')}</section>
    <section class="panel days"><h3>${tr('5-day forecast', '5 दिन का पूर्वानुमान', '5 दिवसांचा अंदाज')}</h3>
     ${d.time
       .map(
         (
           day,
           i,
         ) => `<div class="day"><span>${icon(climate(d.weather_code?.[i])[0], 19)} ${esc(dateLabel(day))}</span>
      <b>${Math.round(d.temperature_2m_min[i])}° – ${Math.round(d.temperature_2m_max[i])}°</b><span>${icon('droplet', 15)} ${esc(d.precipitation_probability_max?.[i] ?? '–')}%</span></div>`,
       )
       .join('')}
      <a href="https://open-meteo.com/" class="link" target="_blank" rel="noopener">Open-Meteo ${icon('external-link', 15)}</a></section></div>`;
  } catch (e) {
    view.innerHTML = emptyState(
      'cloud-sun',
      tr(
        'The forecast is unavailable. Check your connection and retry.',
        'मौसम उपलब्ध नहीं है। इंटरनेट जाँचकर फिर कोशिश करें।',
        'हवामान उपलब्ध नाही. इंटरनेट तपासून पुन्हा प्रयत्न करा.',
      ),
      `<button id="retry" class="btn small">${icon('refresh-cw', 17)} ${t('common.retry')}</button>`,
    );
    $('#retry', view).onclick = () => screenWeather(app);
  }
}
function cropName(s) {
  if (/onion/i.test(s)) return tr('Onion', 'प्याज़', 'कांदा');
  if (/grapes/i.test(s)) return tr('Grapes', 'अंगूर', 'द्राक्षे');
  if (/tomato/i.test(s)) return tr('Tomato', 'टमाटर', 'टोमॅटो');
  return s;
}
async function screenMandi(app) {
  app.innerHTML =
    serviceHead(
      'mandi',
      t('mandi.title'),
      `<h2>${tr('Nashik markets', 'नाशिक की मंडियाँ', 'नाशिक बाजार')}</h2><p>${t('mandi.note')}</p>`,
    ) + `<div id="rates">${skeleton(3)}</div>`;
  const { prices, source } = await api('/api/mandi');
  if (!app.isConnected) return;
  const label = source === 'sample-demo' ? tr('Sample prices', 'नमूना भाव', 'नमुना दर') : source;
  const area = $('#rates', app);
  area.innerHTML = `<div class="results-head"><b>${esc(label)}</b><span>${tr('₹ per quintal', '₹ प्रति क्विंटल', '₹ प्रति क्विंटल')}</span></div><div class="panel rate-list">
  ${
    prices
      .map(
        (
          p,
        ) => `<article class="rate"><div><h3>${esc(cropName(p.commodity))}</h3><div class="meta">${esc(p.market)} · ${esc(dateLabel(p.date))}</div></div>
   <div><b class="price">${inr(p.modalPrice)}</b><div class="meta">${inr(p.minPrice)} – ${inr(p.maxPrice)}</div></div></article>`,
      )
      .join('') || emptyState('trending-up', t('common.error'))
  }</div>`;
  $$('.price', area).forEach((el, i) => countUp(el, prices[i].modalPrice));
}
function describeScheme(s) {
  const copy = [
    [
      'pmkisan',
      'पात्र किसान परिवारों को सालाना ₹6,000 तीन किस्तों में।',
      'पात्र शेतकरी कुटुंबांना वर्षाला ₹6,000 तीन हप्त्यांत.',
    ],
    [
      'pmfby',
      'अधिसूचित फसलों का बीमा। आखिरी तारीख और प्रीमियम पोर्टल पर देखें।',
      'अधिसूचित पिकांसाठी विमा. अंतिम तारीख आणि हप्ता पोर्टलवर तपासा.',
    ],
    [
      'mahadbt',
      'सिंचाई, खेत तालाब और कृषि उपकरणों के लिए महाराष्ट्र सरकार की मदद।',
      'सिंचन, शेततळे आणि शेतीच्या यंत्रांसाठी महाराष्ट्र शासनाचे अनुदान.',
    ],
    ['myscheme', 'अपनी पात्रता के अनुसार सरकारी योजनाएँ खोजें।', 'पात्रतेनुसार सरकारी योजना शोधा.'],
  ].find(([k]) => s.link.includes(k));
  return copy ? tr(s.desc, copy[1], copy[2]) : s.desc;
}
async function screenSchemes(app) {
  app.innerHTML =
    serviceHead('schemes', t('schemes.title'), `<p>${t('schemes.note')}</p>`) +
    `<div class="two-col" id="schemeList">${skeleton(2)}</div>`;
  const { schemes } = await api('/api/schemes');
  $('#schemeList', app).innerHTML =
    schemes
      .map(
        (s) => `<article class="panel scheme reveal">
 <h3>${esc(tr(s.title, s.titleHi, s.titleMr) || s.title)}</h3><p class="meta">${esc(describeScheme(s))}</p>
 <a class="link" href="${esc(/^https:\/\//i.test(s.link) ? s.link : '#/schemes')}" target="_blank" rel="noopener">${t('schemes.apply')} ${icon('external-link', 16)}</a></article>`,
      )
      .join('') || emptyState('landmark', t('common.error'));
}
async function screenLabour(app) {
  app.innerHTML =
    serviceHead(
      'labour',
      t('labour.title'),
      `<h2>${tr('Local teams', 'स्थानीय टीमें', 'स्थानिक गट')}</h2><p>${tr('Confirm dates and daily wages with the team leader.', 'टीम लीडर से तारीख और मज़दूरी की पुष्टि करें।', 'गटप्रमुखाकडे तारीख आणि रोजंदारीची खात्री करा.')}</p>`,
    ) + `<div class="two-col" id="teams">${skeleton(1)}</div>`;
  const { teams } = await api('/api/labour/teams');
  const area = $('#teams', app);
  area.innerHTML =
    teams
      .map((tm) => {
        const work =
          tm.demo || STATIC_DEMO
            ? tr(
                'Grape pruning and onion planting',
                'अंगूर की छँटाई और प्याज़ की रोपाई',
                'द्राक्ष छाटणी आणि कांदा लागवड',
              )
            : tm.work;
        const ready = tm.online || tm.status === 'online';
        return `<article class="panel team reveal">
   <span class="status ${ready ? '' : 'closed'}">${ready ? t('labour.available') : tr('Offline', 'ऑफलाइन', 'ऑफलाइन')}</span><h3>${esc(tm.name)}</h3>
   <div class="meta">${icon('map-pin', 16)} ${esc(tm.village)} · ${esc(tm.count)} ${t('home.labour')}</div>
   <p>${esc(work)}</p><b class="price">${t('labour.ratePerDay', { amount: inr(tm.rate) })}</b>
   <div class="chips">${tm.leaderMobile ? `<a class="btn small secondary" href="tel:${esc(tm.leaderMobile)}">${icon('phone', 17)}${t('common.call')}</a>` : ''}
   <button class="btn small" ${ready ? '' : 'disabled'} data-req="${esc(tm.id)}">${t('labour.request')}</button></div></article>`;
      })
      .join('') ||
    emptyState('users-round', tr('No teams listed yet', 'कोई टीम उपलब्ध नहीं', 'सध्या गट उपलब्ध नाहीत'));
  $$('[data-req]', area).forEach(
    (b) =>
      (b.onclick = async () => {
        if (STATIC_DEMO)
          return toast(
            tr(
              'Work requests need the connected app.',
              'काम के अनुरोध के लिए पूरा ऐप चाहिए।',
              'विनंतीसाठी पूर्ण ॲप लागेल.',
            ),
          );
        if (!user) {
          location.hash = '#/auth?next=labour';
          return;
        }
        b.disabled = true;
        try {
          const r = await api('/api/labour/requests', { method: 'POST', body: { teamId: b.dataset.req } });
          b.innerHTML = icon('check') + tr('Requested', 'अनुरोध भेजा', 'विनंती पाठवली');
          toast(r.message);
        } catch (e) {
          toast(e.message);
          b.disabled = false;
        }
      }),
  );
}
function sampleReply({ message, image }) {
  if (image || /photo|फोटो|फ़ोटो|पानाच्या/i.test(message))
    return tr(
      'For a useful leaf photo, show both sides in daylight and include one full plant. This preview cannot diagnose an image.',
      'दिन की रोशनी में पत्ते के दोनों तरफ़ और पूरे पौधे की तस्वीर लें। इस डेमो में फ़ोटो की जाँच नहीं होती।',
      'दिवसा पानाच्या दोन्ही बाजूंचे आणि संपूर्ण झाडाचे फोटो घ्या. डेमोमध्ये फोटोवरून निदान होत नाही.',
    );
  if (/yellow|पील|पिवळ/i.test(message))
    return tr(
      'Check whether older or newer leaves are yellowing. Look for waterlogged soil and spots under the leaves. Share the crop name and age with a local agriculture officer.',
      'देखें कि पुराने पत्ते पीले हुए हैं या नए। मिट्टी में जलभराव और पत्तों के नीचे धब्बे देखें। फसल का नाम और उम्र कृषि अधिकारी को बताएँ।',
      'जुनी पाने पिवळी झाली की नवीन हे पाहा. पाणी साचले आहे का आणि पानांखाली डाग आहेत का ते तपासा. पिकाचे नाव व वय कृषी अधिकाऱ्याला सांगा.',
    );
  if (/spray|छिड़क|छिडक|फवारणी/i.test(message))
    return tr(
      'Check the wind and rain forecast first. Avoid spraying in high winds or before rain. Follow the product label and local guidance.',
      'हवा और बारिश का अनुमान देखें। तेज़ हवा में या बारिश से पहले छिड़काव न करें। लेबल और स्थानीय सलाह मानें।',
      'वारा आणि पावसाचा अंदाज पाहा. जोरदार वाऱ्यात किंवा पावसाआधी फवारणी टाळा. लेबल आणि स्थानिक सल्ला पाळा.',
    );
  return tr(
    'This preview has sample answers about yellow leaves, leaf photos and spray timing. Choose a topic below.',
    'इस डेमो में पीले पत्ते, फ़ोटो और छिड़काव के समय पर नमूना जवाब हैं। नीचे एक विषय चुनें।',
    'या डेमोमध्ये पिवळी पाने, फोटो आणि फवारणीची वेळ यावर नमुना उत्तरे आहेत. खाली विषय निवडा.',
  );
}
function screenAI(app) {
  const suggestions = [
    ['leaf', 'leaf', 'Leaf'],
    ['yellow', 'sun', 'Yellow'],
    ['spray', 'cloud-sun', 'Spray'],
  ];
  app.innerHTML =
    pageTitle(tr('Ask AI', 'AI से पूछें', 'AI ला विचारा')) +
    `<section class="panel ai-panel">
  <div class="ai-top"><i class="assistant-mark">${icon('sparkles', 26)}</i>
  <div><h2>AgriNex Mitra</h2><div class="meta">${config.aiMode === 'demo' ? t('ai.demoMode') : t('ai.title')}</div></div>
  <button class="round" id="audio" aria-label="${tr('Read replies aloud', 'जवाब सुनें', 'उत्तर ऐका')}" aria-pressed="false">${icon('volume-x')}</button></div>
  <div id="chat" role="log" aria-live="polite"><div class="bubble bot">${esc(t('ai.hello'))}</div></div>
  <div class="chips">${suggestions.map(([q, ic, key]) => `<button class="chip" data-q="${key}">${icon(ic, 17)}${esc(t('ai.chip' + key))}</button>`).join('')}</div>
  <form id="compose" class="chatbar">
    <button id="photoBtn" type="button" aria-label="${t('ai.photo')}">${icon('camera', 21)}</button>
    <input type="file" id="photoInput" accept="image/jpeg,image/png,image/webp" hidden>
    <input id="aiText" type="text" maxlength="2000" autocomplete="off" placeholder="${tr('Ask about your crop…', 'फसल के बारे में पूछें…', 'पिकाबद्दल विचारा…')}" aria-label="${esc(t('ai.title'))}">
    <button id="micBtn" type="button" aria-label="${t('ai.listening')}">${icon('mic', 21)}</button>
    <button id="sendBtn" aria-label="${t('ai.send')}">${icon('send-horizontal', 21)}</button>
  </form></section>
  <p class="advice">${icon('info', 17)} ${esc(t('ai.disclaimer'))}</p>`;
  const chat = $('#chat', app),
    field = $('#aiText', app),
    file = $('#photoInput', app),
    sound = $('#audio', app);
  let speaking = false;
  sound.onclick = () => {
    speaking = !speaking;
    sound.setAttribute('aria-pressed', speaking);
    sound.innerHTML = icon(speaking ? 'volume-2' : 'volume-x');
    if (speaking) speak($('.bot:last-child', chat)?.textContent || t('ai.hello'));
    else window.speechSynthesis?.cancel();
  };
  const scroll = () =>
    chat.scrollTo({ top: chat.scrollHeight, behavior: reduced.matches ? 'instant' : 'smooth' });
  function bubble(html, who) {
    const el = document.createElement('div');
    el.className = 'bubble ' + who;
    el.innerHTML = html;
    chat.append(el);
    scroll();
    return el;
  }
  async function ask(message, image) {
    if (!message && !image) return;
    field.value = '';
    bubble((image ? `<img alt="" src="${image}">` : '') + esc(message), 'me');
    const wait = bubble(t('ai.thinking'), 'bot waiting');
    try {
      const [r] = await Promise.all([
        api('/api/ai/chat', { method: 'POST', body: { message, image, lang } }),
        STATIC_DEMO && !reduced.matches ? delay(370) : null,
      ]);
      if (!app.isConnected) return;
      wait.textContent = r.reply;
      if (speaking) speak(r.reply);
    } catch (e) {
      wait.textContent = e.message;
    }
    wait.classList.remove('waiting');
    scroll();
  }
  $('#compose', app).onsubmit = (e) => {
    e.preventDefault();
    ask(field.value.trim());
  };
  $('#micBtn', app).onclick = () =>
    voiceSearch((text) => {
      field.value = text;
      field.focus();
    });
  $$('[data-q]', app).forEach((b) => (b.onclick = () => ask(t('ai.q' + b.dataset.q))));
  $('#photoBtn', app).onclick = () => {
    if (STATIC_DEMO) return ask(t('ai.qLeaf'));
    file.click();
  };
  file.onchange = async () => {
    const f = file.files[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const scale = Math.min(1, 1024 / Math.max(img.width, img.height)),
        cv = document.createElement('canvas');
      cv.width = Math.max(1, img.width * scale);
      cv.height = Math.max(1, img.height * scale);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      if (app.isConnected) ask(field.value.trim(), cv.toDataURL('image/jpeg', 0.82));
    } catch {
      toast(t('common.error'));
    } finally {
      URL.revokeObjectURL(url);
      file.value = '';
    }
  };
}
function voiceSearch(cb) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    toast(
      tr(
        'Voice input unavailable. Please type instead.',
        'वॉइस उपलब्ध नहीं। टाइप करें।',
        'आवाज उपलब्ध नाही. टाइप करा.',
      ),
    );
    return;
  }
  const r = new SR();
  r.lang = { mr: 'mr-IN', hi: 'hi-IN', en: 'en-IN' }[lang] || 'mr-IN';
  r.onresult = (e) => cb(e.results[0][0].transcript);
  r.onerror = () =>
    toast(
      tr(
        'Voice input unavailable. Please type instead.',
        'वॉइस उपलब्ध नहीं। टाइप करें।',
        'आवाज उपलब्ध नाही. टाइप करा.',
      ),
    );
  r.start();
  toast(t('ai.listening'));
}
function speak(text) {
  try {
    if (!window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(String(text).slice(0, 300));
    u.lang = { mr: 'mr-IN', hi: 'hi-IN', en: 'en-IN' }[lang] || 'mr-IN';
    const v = speechSynthesis.getVoices().find((v) => v.lang === u.lang);
    if (!v && lang !== 'en') return; // never read Marathi in wrong voice silently
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch (_) {}
}
