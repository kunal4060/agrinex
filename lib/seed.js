'use strict';
/* Demo seed: only when DB has no users AND (SEED_DEMO=1 or non-production).
   Demo accounts are clearly labelled; remove before real launch. */
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DEMO_PASSWORD = 'agrinex123';
async function seedIfEmpty(store) {
  const db = store.read();
  if (db.users.length) return false;
  if (process.env.NODE_ENV === 'production' && process.env.SEED_DEMO !== '1') return false;
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const now = new Date().toISOString();
  const mk = (name, mobile, email, role, village, extra = {}) => ({
    id: crypto.randomUUID(), name, mobile, email, role, village,
    passwordHash: hash, status: 'active', demo: true, createdAt: now, ...extra
  });
  const admin = mk('AgriNex Admin (Demo)', '9000000001', 'admin@agrinex.demo', 'admin', 'Nashik');
  const farmer = mk('Ramesh Patil (Demo Farmer)', '9000000002', 'farmer@agrinex.demo', 'farmer', 'Pimpalgaon Baswant', { latitude: 20.1652, longitude: 73.9871, address: 'Near Kilbil School, Pimpalgaon Baswant' });
  const shopkeeper = mk('Suresh Agro (Demo Shopkeeper)', '9000000003', 'shop@agrinex.demo', 'shopkeeper', 'Pimpalgaon Baswant', { latitude: 20.166, longitude: 73.988 });
  const shopkeeper2 = mk('Vijay Krishi (Demo Shopkeeper)', '9000000004', 'shop2@agrinex.demo', 'shopkeeper', 'Niphad', { latitude: 20.083, longitude: 74.103 });
  const delivery = mk('Akash Delivery (Demo)', '9000000005', 'delivery@agrinex.demo', 'delivery', 'Pimpalgaon Baswant', { latitude: 20.165, longitude: 73.987 });
  const labour = mk('Balu Labour Team (Demo)', '9000000006', 'labour@agrinex.demo', 'labour', 'Lasalgaon');
  const master = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'farm-products.json'), 'utf8')).products;
  const pick = (names) => names.map(n => master.find(p => p.name.toUpperCase().includes(n))).filter(Boolean);
  const shop1Products = pick(['ACORELI', 'ROKO', 'KAVACH', 'ALIKA', 'PROCLAIM', 'UREA', 'DAP', 'NPK']);
  const shop2Products = pick(['MERIVON', 'FUSION', 'DETECT', 'ACTRA', 'MATADOR', 'POTASH', 'ZINC']);
  const mkProducts = (list, shopId, ownerId) => list.map((p, i) => ({
    id: 'sp-' + crypto.randomUUID(), shopId, createdBy: ownerId, sourceProductId: p.id,
    name: p.name, pack: p.pack, category: p.category, brand: p.brand, price: p.price,
    composition: p.composition, desc: p.desc, crops: p.crops, image: p.image || '',
    stock: 20 + i * 5, createdAt: now
  }));
  const shop1 = { id: 'shop-' + crypto.randomUUID(), ownerUserId: shopkeeper.id, name: 'Suresh Agro Center', ownerName: 'Suresh Patil', village: 'Pimpalgaon Baswant', location: 'Main Road, Pimpalgaon Baswant', latitude: 20.166, longitude: 73.988, phone: shopkeeper.mobile, approvalStatus: 'approved', isOpen: true, rating: 4.6, demo: true, createdAt: now };
  const shop2 = { id: 'shop-' + crypto.randomUUID(), ownerUserId: shopkeeper2.id, name: 'Vijay Krishi Seva Kendra', ownerName: 'Vijay Shinde', village: 'Niphad', location: 'Station Road, Niphad', latitude: 20.083, longitude: 74.103, phone: shopkeeper2.mobile, approvalStatus: 'approved', isOpen: true, rating: 4.4, demo: true, createdAt: now };
  shopkeeper.shopId = shop1.id; shopkeeper2.shopId = shop2.id;
  store.mutate(d => {
    d.users.push(admin, farmer, shopkeeper, shopkeeper2, delivery, labour);
    d.shops.push(shop1, shop2);
    d.products.push(...mkProducts(shop1Products, shop1.id, shopkeeper.id), ...mkProducts(shop2Products, shop2.id, shopkeeper2.id));
    d.deliveryBoys.push({ id: delivery.id, name: delivery.name, mobile: delivery.mobile, village: delivery.village, online: true, approvalStatus: 'approved', vehicle: 'Bike', rating: 4.8, totalDeliveries: 0, latitude: 20.165, longitude: 73.987, lastSeenAt: now });
    d.labourTeams.push({ id: crypto.randomUUID(), ownerUserId: labour.id, name: 'Balu ani Team', village: 'Lasalgaon', count: 8, labourNames: 'Balu, Sunil, Prakash, Raju, Anil, Vijay, Sandeep, Kiran', leaderMobile: labour.mobile, rate: 450, work: 'द्राक्ष छाटणी / कांदा लागवड (Grape pruning / Onion planting)', online: true, status: 'online', demo: true, updatedAt: now });
    const today = now.slice(0, 10);
    d.mandiPrices.push(
      { id: crypto.randomUUID(), commodity: 'कांदा (Onion)', market: 'Lasalgaon APMC', minPrice: 1400, maxPrice: 2100, modalPrice: 1800, unit: '₹/quintal', date: today, source: 'sample-demo', demo: true },
      { id: crypto.randomUUID(), commodity: 'कांदा (Onion)', market: 'Pimpalgaon Baswant', minPrice: 1350, maxPrice: 2000, modalPrice: 1725, unit: '₹/quintal', date: today, source: 'sample-demo', demo: true },
      { id: crypto.randomUUID(), commodity: 'द्राक्ष (Grapes)', market: 'Nashik APMC', minPrice: 4500, maxPrice: 7500, modalPrice: 6000, unit: '₹/quintal', date: today, source: 'sample-demo', demo: true },
      { id: crypto.randomUUID(), commodity: 'टोमॅटो (Tomato)', market: 'Nashik APMC', minPrice: 800, maxPrice: 1600, modalPrice: 1200, unit: '₹/quintal', date: today, source: 'sample-demo', demo: true }
    );
    d.schemes.push(
      { id: crypto.randomUUID(), title: 'PM-KISAN Samman Nidhi', titleMr: 'पीएम-किसान सन्मान निधी', titleHi: 'पीएम-किसान सम्मान निधि', desc: '₹6,000 per year in 3 instalments to eligible farmer families. Check status on the official site.', link: 'https://pmkisan.gov.in', lastVerified: today },
      { id: crypto.randomUUID(), title: 'PM Fasal Bima Yojana (Crop Insurance)', titleMr: 'पीएम पीक विमा योजना', titleHi: 'पीएम फसल बीमा योजना', desc: 'Crop insurance for notified crops. Enrolment dates and premium change every season — check the official portal.', link: 'https://pmfby.gov.in', lastVerified: today },
      { id: crypto.randomUUID(), title: 'MahaDBT Farmer Schemes (Maharashtra)', titleMr: 'महाडीबीटी शेतकरी योजना', titleHi: 'महाडीबीटी किसान योजनाएँ', desc: 'Maharashtra agriculture subsidies (drip, farm pond, mechanisation etc.) via MahaDBT Farmer portal.', link: 'https://mahadbt.maharashtra.gov.in/Farmer', lastVerified: today },
      { id: crypto.randomUUID(), title: 'myScheme — find schemes you are eligible for', titleMr: 'myScheme — तुमच्यासाठी योजना शोधा', titleHi: 'myScheme — आपके लिए योजनाएँ खोजें', desc: 'Government of India scheme discovery portal.', link: 'https://www.myscheme.gov.in', lastVerified: today }
    );
    d.announcements.push({ id: crypto.randomUUID(), message: 'Welcome to AgriNex demo. Prices and mandi rates shown are sample/demo until real shops join.', audience: 'all', createdAt: now });
  });
  store.flush();
  console.log('[seed] Demo data seeded (see README for demo accounts).');
  return true;
}
module.exports = { seedIfEmpty, DEMO_PASSWORD };
