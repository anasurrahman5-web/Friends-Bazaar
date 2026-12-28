import React, { useEffect, useMemo, useState } from 'react';
import { supabase, isConfigured } from './lib/supabase';

const DEFAULT_SETTINGS = {
  owner: {
    name: 'Md. Anasur Rahman',
    email: 'anasurrahman5@gmail.com',
    phone: '01722023943',
    address: 'আশুগঞ্জ, ব্রাহ্মণবাড়িয়া, বাংলাদেশ',
    description: 'খাঁটি, নিরাপদ ও প্রিমিয়াম কোয়ালিটি পণ্য অর্ডার করুন খুব সহজেই ঘরে বসে।'
  },
  payment: { methodName: 'বিকাশ পার্সোনাল', accountNumber: '01722023943' },
  logo: '',
  banner: 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=1200&q=80',
  dashboardBg: 'https://images.unsplash.com/photo-1557683316-973673baf926?auto=format&fit=crop&w=1200&q=80'
};

const money = n => `৳ ${Number(n || 0).toLocaleString('en-BD')}`;
const inputStyle = { padding: 12, borderRadius: 10, border: '1px solid #cbd5e1', width: '100%', boxSizing: 'border-box', fontSize: '15px' };
const btn = (bg='#0f172a') => ({ background:bg, color:'#fff', border:0, padding:'12px 18px', borderRadius:10, cursor:'pointer', fontWeight:700 });
const panel = { background:'#fff', padding:25, borderRadius:16, border:'1px solid #e2e8f0', marginBottom:25, boxShadow:'0 4px 6px -1px rgba(0,0,0,0.05)' };

function lineKey(pid, vid) { return `${pid}:${vid || ''}`; }

function makeLine(p, v, qty) {
  return {
    id: p.id,
    vkey: lineKey(p.id, v?.id),
    variantId: v?.id || null,
    variantLabel: v?.label || '',
    name: p.name,
    price: Number(v ? v.price : p.price),
    stock: Number(v ? v.stock : p.stock),
    image_url: v?.image_url || p.image_url,
    qty
  };
}

function normalizeProduct(p) {
  const vars = (p.product_variants || []).slice().sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  if (!vars.length) return { ...p, product_variants: [] };
  return {
    ...p,
    product_variants: vars,
    price: Math.min(...vars.map(v => Number(v.price) || 0)),
    stock: p.shared_pool ? Number(p.base_stock || 0) : vars.reduce((s, v) => s + (Number(v.stock) || 0), 0)
  };
}

function PointList({ text, empty = 'No information available.', color = '#0284c7' }) {
  const rawLines = String(text || '').split('\n').map(s => s.replace(/\*\*|__|\*|`|#+/g, '').replace(/^\s*[-•>]+\s*/, '').replace(/\s+/g, ' ').trim()).filter(Boolean);

  // প্রতিটি লাইন ইংরেজি ও বাংলা অংশে ভাগ করা: ইংরেজি উপরে, বাংলা নিচে
  const enLines = [];
  const bnLines = [];
  rawLines.forEach(s => {
    const bnPart = (s.match(/\(?[\u0980-\u09FF][\u0980-\u09FF\s\u0964\u0965,.()\-–:;'"!?\/0-9]*/g) || []).join(' ').replace(/\s+/g, ' ').trim();
    const enPart = s.replace(/\(\s*[\u0980-\u09FF\u0964\u0965][^()]*\)?|[\u0980-\u09FF\u0964\u0965]+/g, ' ').replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').replace(/^[\s:;,.\-–—|]+|[\s:;,\-–—|]+$/g, '').trim();
    if (/[A-Za-z]/.test(enPart)) enLines.push(enPart);
    if (/[\u0980-\u09FF]/.test(bnPart)) bnLines.push(bnPart);
  });
  const lines = [...enLines, ...bnLines];
  if (!lines.length) return <span style={{ color: '#64748b' }}>{empty}</span>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
      {lines.map((l, i) => (
        <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 15, lineHeight: 1.6 }}>
          {!/^\d/.test(l) && <span style={{ color, fontWeight: 700 }}>•</span>}
          <span>{l}</span>
        </div>
      ))}
    </div>
  );
}

// ওয়েবসাইট বাংলা থাকলে nav-এ বাংলা লেখা থাকে; ব্রাউজার অটো-ট্রান্সলেট করলে ইংরেজি হয়ে যায়
function currentPageLang() {
  if (typeof document === 'undefined' || !document.body) return 'bn';
  // পুরো পেজের লেখা দেখে ঠিক করা: ব্রাউজার অটো-ট্রান্সলেট করলে ইংরেজি অক্ষর বেশি হয়
  const txt = document.body.innerText || '';
  const bn = (txt.match(/[\u0980-\u09FF]/g) || []).length;
  const en = (txt.match(/[A-Za-z]/g) || []).length;
  return en > bn ? 'en' : 'bn';
}

const unitsOf = v => (Number(v.units) > 0 ? Number(v.units) : 1);
const UNIT_BN = { kg: 'কেজি', g: 'গ্রাম', pcs: 'পিস' };
// কাস্টমার পেজে কোনো বাংলা অক্ষর বা বাংলা অঙ্ক যেন না আসে
const invName = n => /[A-Za-z]/.test(String(n ?? '')) ? String(n).replace(/আধা কেজি/g, 'half kg').replace(/কেজি/g, 'kg').replace(/গ্রাম/g, 'g').replace(/পিস/g, 'pcs').replace(/প্যাক/g, 'packs') : String(n ?? '');
const enOnlyText = s => String(s ?? '').replace(/[\u0980-\u09FF]+/g, '').replace(/[ \t]{2,}/g, ' ').trim();

const LANGS = [
  { code: 'bn', label: 'বাংলা', locale: 'bn-BD', dir: 'ltr' },
  { code: 'en', label: 'English', locale: 'en-GB', dir: 'ltr' },
  { code: 'ar', label: 'العربية', locale: 'ar', dir: 'rtl' },
  { code: 'ur', label: 'اردو', locale: 'ur-PK', dir: 'rtl' },
  { code: 'fr', label: 'Français', locale: 'fr-FR', dir: 'ltr' },
];
const I18N = {
  totalOrders: { bn: 'মোট অর্ডার', en: 'Total Orders', ar: 'إجمالي الطلبات', ur: 'کل آرڈرز', fr: 'Total des commandes' },
  totalRevenue: { bn: 'মোট রেভিনিউ', en: 'Total Revenue', ar: 'إجمالي الإيرادات', ur: 'کل آمدنی', fr: 'Chiffre d’affaires total' },
  totalProfit: { bn: 'মোট প্রফিট', en: 'Total Profit', ar: 'إجمالي الربح', ur: 'کل منافع', fr: 'Bénéfice total' },
  orderWord: { bn: 'টি অর্ডার', en: 'Orders', ar: 'طلب', ur: 'آرڈرز', fr: 'commandes' },
  dailyProfit: { bn: 'আজকের প্রফিট (Daily)', en: 'Today’s Profit (Daily)', ar: 'ربح اليوم (يومي)', ur: 'آج کا منافع (روزانہ)', fr: 'Bénéfice du jour (quotidien)' },
  weeklyProfit: { bn: 'সাপ্তাহিক প্রফিট (Weekly)', en: 'Weekly Profit', ar: 'الربح الأسبوعي', ur: 'ہفتہ وار منافع', fr: 'Bénéfice hebdomadaire' },
  yearlyProfit: { bn: 'বার্ষিক প্রফিট (Yearly)', en: 'Yearly Profit', ar: 'الربح السنوي', ur: 'سالانہ منافع', fr: 'Bénéfice annuel' },
  profitGrowth: { bn: 'প্রফিট গ্রোথ ওভারভিউ', en: 'Profit Growth Overview', ar: 'نظرة عامة على نمو الربح', ur: 'منافع میں اضافے کا جائزہ', fr: 'Aperçu de la croissance du bénéfice' },
  dailyGrowth: { bn: 'ডেইলি গ্রোথ (Daily Growth)', en: 'Daily Growth', ar: 'النمو اليومي', ur: 'روزانہ اضافہ', fr: 'Croissance quotidienne' },
  weeklyGrowth: { bn: 'সাপ্তাহিক গ্রোথ (Weekly Growth)', en: 'Weekly Growth', ar: 'النمو الأسبوعي', ur: 'ہفتہ وار اضافہ', fr: 'Croissance hebdomadaire' },
  monthlyGrowth: { bn: 'মাসিক গ্রোথ (Monthly Growth)', en: 'Monthly Growth', ar: 'النمو الشهري', ur: 'ماہانہ اضافہ', fr: 'Croissance mensuelle' },
  salesAnalytics: { bn: 'সেলস পরিসংখ্যান (Sales Analytics)', en: 'Sales Analytics', ar: 'تحليلات المبيعات', ur: 'فروخت کے اعداد و شمار', fr: 'Analyse des ventes' },
  monthSales: { bn: 'চলতি মাসের মোট সেলস (Monthly Sales)', en: 'This month’s total sales (Monthly Sales)', ar: 'إجمالي مبيعات الشهر الحالي', ur: 'اس ماہ کی کل فروخت', fr: 'Ventes totales du mois' },
  yearSales: { bn: 'চলতি বছরের মোট সেলস (Yearly Sales)', en: 'This year’s total sales (Yearly Sales)', ar: 'إجمالي مبيعات السنة الحالية', ur: 'اس سال کی کل فروخت', fr: 'Ventes totales de l’année' },
  logout: { bn: 'লগআউট', en: 'Logout', ar: 'تسجيل الخروج', ur: 'لاگ آؤٹ', fr: 'Déconnexion' },
  dashTitle: { bn: 'বিজনেস অ্যানালিটিক্স ও অ্যাডমিন প্যানেল', en: 'Business Analytics & Admin Panel', ar: 'تحليلات الأعمال ولوحة الإدارة', ur: 'کاروباری تجزیات اور ایڈمن پینل', fr: "Analyses d'entreprise et panneau admin" },
  pdfDownload: { bn: 'ওভারভিউ PDF ডাউনলোড:', en: 'Download overview PDF:', ar: 'تحميل تقرير PDF:', ur: 'PDF رپورٹ ڈاؤنلوڈ کریں:', fr: 'Télécharger le PDF :' },
  daily: { bn: 'প্রতিদিন', en: 'Daily', ar: 'يومي', ur: 'روزانہ', fr: 'Quotidien' },
  weekly: { bn: 'সাপ্তাহিক', en: 'Weekly', ar: 'أسبوعي', ur: 'ہفتہ وار', fr: 'Hebdomadaire' },
  monthly: { bn: 'মাসিক', en: 'Monthly', ar: 'شهري', ur: 'ماہانہ', fr: 'Mensuel' },
  monthlyProfit: { bn: 'মাসিক প্রফিট', en: 'Monthly Profit', ar: 'الربح الشهري', ur: 'ماہانہ منافع', fr: 'Bénéfice mensuel' },
  monthlySales: { bn: 'মাসিক সেল', en: 'Monthly Sales', ar: 'المبيعات الشهرية', ur: 'ماہانہ فروخت', fr: 'Ventes mensuelles' },
  clickHere: { bn: 'ক্লিক করুন', en: 'Click here', ar: 'انقر هنا', ur: 'یہاں کلک کریں', fr: 'Cliquez ici' },
  month: { bn: 'মাস', en: 'Month', ar: 'الشهر', ur: 'مہینہ', fr: 'Mois' },
  sales: { bn: 'বিক্রয় (আদায়কৃত)', en: 'Sales (collected)', ar: 'المبيعات (المحصّلة)', ur: 'فروخت (وصول شدہ)', fr: 'Ventes (encaissées)' },
  cost: { bn: 'ক্রয়মূল্য (বিক্রিত মাল)', en: 'Cost of goods sold', ar: 'تكلفة البضاعة المباعة', ur: 'فروخت شدہ مال کی لاگت', fr: 'Coût des marchandises vendues' },
  gross: { bn: 'গ্রস প্রফিট', en: 'Gross profit', ar: 'الربح الإجمالي', ur: 'مجموعی منافع', fr: 'Bénéfice brut' },
  expense: { bn: 'দৈনন্দিন খরচ', en: 'Daily expenses', ar: 'المصروفات اليومية', ur: 'روزمرہ اخراجات', fr: 'Dépenses quotidiennes' },
  net: { bn: 'নেট প্রফিট', en: 'Net profit', ar: 'صافي الربح', ur: 'خالص منافع', fr: 'Bénéfice net' },
  purchase: { bn: 'কেনা (কাঁচামাল)', en: 'Raw material purchases', ar: 'مشتريات المواد الخام', ur: 'خام مال کی خریداری', fr: 'Achats de matières premières' },
  asset: { bn: 'সম্পদ কেনা', en: 'Asset purchases', ar: 'مشتريات الأصول', ur: 'اثاثوں کی خریداری', fr: "Achats d'actifs" },
  invest: { bn: 'বিনিয়োগ', en: 'Investments', ar: 'الاستثمارات', ur: 'سرمایہ کاری', fr: 'Investissements' },
  monthSummary: { bn: 'প্রতি মাসের হিসাব', en: 'Month-wise summary', ar: 'ملخص شهري', ur: 'ماہ وار خلاصہ', fr: 'Récapitulatif mensuel' },
  stockTitle: { bn: 'বর্তমান স্টক ও বিক্রয় মূল্য', en: 'Current stock & selling value', ar: 'المخزون الحالي وقيمة البيع', ur: 'موجودہ اسٹاک اور فروخت کی قیمت', fr: 'Stock actuel et valeur de vente' },
  product: { bn: 'পণ্য', en: 'Product', ar: 'المنتج', ur: 'پروڈکٹ', fr: 'Produit' },
  curStock: { bn: 'বর্তমান স্টক', en: 'Current stock', ar: 'المخزون الحالي', ur: 'موجودہ اسٹاک', fr: 'Stock actuel' },
  value: { bn: 'বিক্রয় মূল্যে মূল্য', en: 'Value at selling price', ar: 'القيمة بسعر البيع', ur: 'فروخت کی قیمت پر ویلیو', fr: 'Valeur au prix de vente' },
  none: { bn: 'কোনো তথ্য নেই', en: 'No data', ar: 'لا توجد بيانات', ur: 'کوئی ڈیٹا نہیں', fr: 'Aucune donnée' },
  period: { bn: 'সময়কাল', en: 'Period', ar: 'الفترة', ur: 'مدت', fr: 'Période' },
  generated: { bn: 'তৈরির সময়', en: 'Generated', ar: 'تاريخ الإنشاء', ur: 'تیار کیا گیا', fr: 'Généré le' },
  phone: { bn: 'ফোন', en: 'Phone', ar: 'الهاتف', ur: 'فون', fr: 'Téléphone' },
  print: { bn: 'প্রিন্ট / PDF', en: 'Print / Save as PDF', ar: 'طباعة / حفظ PDF', ur: 'پرنٹ / PDF', fr: 'Imprimer / PDF' },
  todayTitle: { bn: 'প্রতিদিনের হিসাব', en: 'Daily Report', ar: 'التقرير اليومي', ur: 'روزانہ رپورٹ', fr: 'Rapport quotidien' },
  weekTitle: { bn: 'গত ৭ দিনের হিসাব', en: 'Last 7 Days', ar: 'آخر 7 أيام', ur: 'گزشتہ 7 دن', fr: '7 derniers jours' },
  popup: { bn: 'পপ-আপ ব্লক হয়েছে। ব্রাউজারে অনুমতি দিন।', en: 'Popup blocked. Please allow popups.', ar: 'تم حظر النافذة المنبثقة. يرجى السماح بها.', ur: 'پاپ اپ بلاک ہو گیا۔ براہ کرم اجازت دیں۔', fr: 'Fenêtre bloquée. Veuillez autoriser les pop-ups.' },
};
const tr = (lang, key) => (I18N[key] && (I18N[key][lang] || I18N[key].en)) || key;

const PRESET_SIZES = [
  // ৫ গ্রাম থেকে ১০০ গ্রাম পর্যন্ত ৫-এর গুণিতক (৫, ১০, ১৫ ... ১০০)
  ...Array.from({ length: 20 }, (_, i) => ({ label: `${(i + 1) * 5} গ্রাম`, g: (i + 1) * 5 })),
  { label: '250 গ্রাম', g: 250 },
  { label: '500 গ্রাম (আধা কেজি)', g: 500 },
  { label: '1 কেজি', g: 1000 }
];
// সাইজের গ্রাম থেকে পুলের ইউনিটে প্যাকের মান: কেজি পুলে 50g = 0.05, গ্রাম পুলে 50, পিস পুলে 1
const presetUnits = (g, unit) => (unit === 'kg' ? g / 1000 : unit === 'g' ? g : 1);

export default function App() {
  const [tab, setTab] = useState(() => {
    if (typeof window === 'undefined') return 'shop';
    const h = window.location.hash.replace('#', '');
    return ['cart', 'admin', 'account', 'accounts'].includes(h) ? h : 'shop';
  });
  // অ্যাডমিন বাটন শুধু গোপন লিংক (আপনার-সাইট/#admin) দিয়ে ঢুকলে বা লগইন থাকলে দেখা যাবে
  const [adminLink] = useState(() => typeof window !== 'undefined' && window.location.hash === '#admin');
  const [session, setSession] = useState(null);
  const [adminRole, setAdminRole] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [partners, setPartners] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [cart, setCart] = useState(() => {
    try {
      const s = localStorage.getItem('fb_cart');
      const list = s ? JSON.parse(s) : [];
      return list.map(x => ({ ...x, variantId: x.variantId || null, variantLabel: x.variantLabel || '', vkey: lineKey(x.id, x.variantId) }));
    } catch (e) { return []; }
  });
  const [checkout, setCheckout] = useState({ name:'', phone:'', email:'', address:'', paymentMethod:'Cash on Delivery', trxId:'' });
  const [lastOrder, setLastOrder] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNoticeRaw] = useState('');
  // ক্রেতার পাতায় (শপ / কার্ট / অ্যাকাউন্ট) বার্তা ইংরেজিতে দেখাবে; অ্যাডমিনে আগের মতো
  const CUST_MSG = {
    'কার্টটি মুছে ফেলা হয়েছে।': 'Item removed from cart.',
    'মোবাইল নম্বর অবশ্যই ১১ ডিজিটের হতে হবে।': 'Mobile number must be 11 digits.',
    'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।': 'Password must be at least 6 characters.',
    '🎉 অ্যাকাউন্ট তৈরি হয়েছে, আপনি লগইন অবস্থায় আছেন।': '🎉 Account created. You are logged in.',
    'অ্যাকাউন্ট তৈরি হয়েছে। ইমেইলে পাঠানো লিংকে ক্লিক করে ভেরিফাই করে তারপর লগইন করুন।': 'Account created. Please verify using the link sent to your email, then log in.',
    'লগইন সফল হয়েছে।': 'Logged in successfully.',
    'দুঃখিত, পণ্যটি বর্তমানে স্টকে নেই।': 'Sorry, this product is currently out of stock.',
    'স্টকের অতিরিক্ত পণ্য কার্টে যোগ করা যাবে না।': 'You cannot add more than the available stock.',
    'বিকাশ পেমেন্টের জন্য ট্রানজেকশন আইডি (TrxID) দেওয়া বাধ্যতামূলক।': 'Please enter the bKash transaction ID (TrxID).',
    '🎉 আপনার অর্ডারটি সফলভাবে কনফার্ম হয়েছে!': '🎉 Your order has been confirmed!',
    'আপনার মোবাইল নম্বর যোগ হয়েছে।': 'Your mobile number has been saved.',
    'মোবাইল নম্বর ১১ ডিজিটের হতে হবে।': 'Mobile number must be 11 digits.',
  };
  const CUST_TABS = ['shop', 'cart', 'account'];
  const custNav = CUST_TABS.includes(tab);
  const enUnits = s => enOnlyText(String(s ?? '').replace(/আধা কেজি/g,'half kg').replace(/কেজি/g,'kg').replace(/গ্রাম/g,'g').replace(/পিস/g,'pcs').replace(/প্যাক/g,'packs'));
  const setNotice = msg => {
    const m = String(msg ?? '');
    const isCust = CUST_TABS.includes(tab);
    setNoticeRaw(isCust && CUST_MSG[m] ? CUST_MSG[m] : m);
  };
  
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selVariant, setSelVariant] = useState(null);
  const [mainImg, setMainImg] = useState(null);
  const [dragVIdx, setDragVIdx] = useState(null);
  const [saveErr, setSaveErr] = useState('');
  const [editOrig, setEditOrig] = useState(null);
  const [priceEdit, setPriceEdit] = useState(null);
  const [orderEdit, setOrderEdit] = useState(null);
  const [entries, setEntries] = useState([]);
  const [pAcc, setPAcc] = useState({});
  const [orderSearch, setOrderSearch] = useState('');
  const [rowEdit, setRowEdit] = useState(null);
  const [entryEdit, setEntryEdit] = useState(null);
  const [recovery, setRecovery] = useState(false);
  const [newPw, setNewPw] = useState('');
  const [newPw2, setNewPw2] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [entryForm, setEntryForm] = useState({ type: 'purchase', product_id: '', partner: 'owner', amount: '', qty: '', qty_unit: 'kg', note: '', entry_date: new Date().toISOString().slice(0, 10) });
  const [dragIdx, setDragIdx] = useState(null);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isZoomed, setIsZoomed] = useState(false);
  const [newProduct, setNewProduct] = useState({ name: '', cost: '', price: '', stock: '', description: '', benefits: '', drawbacks: '', image_url: '', images: [], variants: [] });
  const [editing, setEditing] = useState(null);
  const [newPartnerEmail, setNewPartnerEmail] = useState('');
  const [tempSettings, setTempSettings] = useState(DEFAULT_SETTINGS);

  const isAdmin = ['admin', 'owner'].includes(adminRole);



  const selVarObj = selectedProduct?.product_variants?.find(v => v.id === selVariant) || null;
  const modalStock = selVarObj ? Number(selVarObj.stock) : Number(selectedProduct?.stock || 0);
  const modalPrice = selVarObj ? Number(selVarObj.price) : Number(selectedProduct?.price || 0);

  // ---- নতুন: কাস্টমার অ্যাকাউন্ট ও কার্ট ----
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({ name:'', phone:'', email:'', password:'' });
  const [profileForm, setProfileForm] = useState({ name:'', phone:'', address:'' });
  const [customerCarts, setCustomerCarts] = useState([]);
  const [cartSyncedFor, setCartSyncedFor] = useState('');

  // পেজ বদলানো (ব্রাউজারের Back বাটন যেন সাইটের ভেতরেই কাজ করে)
  function goTab(next) {
    if (next === tab) return;
    window.history.pushState({ tab: next }, '', next === 'shop' ? window.location.pathname + window.location.search : '#' + next);
    setTab(next);
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    const read = () => {
      const h = window.location.hash.replace('#', '');
      return ['cart', 'admin', 'account', 'accounts'].includes(h) ? h : 'shop';
    };
    window.history.replaceState({ tab: read() }, '');
    const onPop = () => { setTab(read()); setSelectedProduct(null); setIsZoomed(false); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const slimCart = list => list.map(x => ({ id: x.id, vkey: x.vkey, variantId: x.variantId, variantLabel: x.variantLabel, name: x.name, price: x.price, stock: x.stock, image_url: x.image_url, qty: x.qty }));

  // কার্ট ব্রাউজারে সেভ (রিফ্রেশ বা ব্রাউজার বন্ধ করলেও থাকবে)
  useEffect(() => {
    try { localStorage.setItem('fb_cart', JSON.stringify(slimCart(cart))); } catch (e) {}
  }, [cart]);

  // পণ্যের সর্বশেষ দাম ও স্টকের সাথে কার্ট মিলিয়ে নেওয়া (ভ্যারিয়েন্টসহ)
  useEffect(() => {
    if (!products.length) return;
    setCart(old => {
      const next = old.map(x => {
        const p = products.find(pp => String(pp.id) === String(x.id));
        if (!p) return null;
        let v = null;
        if (x.variantId) {
          v = (p.product_variants || []).find(vv => String(vv.id) === String(x.variantId));
          if (!v) return null;
        }
        const stock = v ? Number(v.stock) : Number(p.stock);
        const qty = Math.min(Number(x.qty), stock);
        if (qty < 1) return null;
        return { ...x, name: p.name, image_url: p.image_url, price: Number(v ? v.price : p.price), stock, qty, vkey: lineKey(x.id, x.variantId) };
      }).filter(Boolean);
      return JSON.stringify(next) === JSON.stringify(old) ? old : next;
    });
  }, [products, cart.length]);

  // লগইন করা কাস্টমারের সার্ভারে রাখা কার্ট ফিরিয়ে আনা
  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid || isAdmin) { setCartSyncedFor(''); return; }
    let active = true;
    (async () => {
      const { data } = await supabase.from('customer_carts').select('items').eq('user_id', uid).maybeSingle();
      if (!active) return;
      const saved = Array.isArray(data?.items) ? data.items : [];
      if (saved.length) {
        setCart(old => old.length ? old : saved.map(i => ({ id: i.product_id, vkey: lineKey(i.product_id, i.variant_id), variantId: i.variant_id || null, variantLabel: i.variant_label || '', name: i.name, price: i.price, stock: 9999, image_url: '', qty: i.qty })));
      }
      setCartSyncedFor(uid);
    })();
    return () => { active = false; };
  }, [session?.user?.id, isAdmin]);

  // লগইন করা কাস্টমারের কার্ট সার্ভারে সেভ (অ্যাডমিন দেখতে পারবে)
  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid || isAdmin || cartSyncedFor !== uid) return;
    const timer = setTimeout(async () => {
      if (!cart.length) { await supabase.from('customer_carts').delete().eq('user_id', uid); return; }
      const m = session.user.user_metadata || {};
      await supabase.from('customer_carts').upsert({
        user_id: uid,
        email: session.user.email,
        full_name: m.full_name || '',
        phone: m.phone || '',
        items: cart.map(x => ({ product_id: x.id, variant_id: x.variantId, variant_label: x.variantLabel, name: x.name, price: Number(x.price), qty: x.qty })),
        total: cart.reduce((sum, x) => sum + Number(x.price) * x.qty, 0),
        updated_at: new Date().toISOString()
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [cart, session, isAdmin, cartSyncedFor]);

  function accountDefaults() {
    const u = session?.user;
    const m = u?.user_metadata || {};
    return { name: m.full_name || '', phone: m.phone || '', email: u?.email || '', address: m.address || '' };
  }

  // লগইন থাকলে চেকআউট ফর্মে নাম/ফোন/ইমেইল/ঠিকানা আগে থেকে বসানো
  useEffect(() => {
    if (!session?.user) return;
    const d = accountDefaults();
    setCheckout(c => ({ ...c, name: c.name || d.name, phone: c.phone || d.phone, email: c.email || d.email, address: c.address || d.address }));
    setProfileForm({ name: d.name, phone: d.phone, address: d.address });
  }, [session?.user?.id]);

  async function deleteCustomerCart(c) {
    if (!confirm('এই কাস্টমারের কার্টটি মুছে ফেলতে চান?')) return;
    const { error } = await supabase.from('customer_carts').delete().eq('user_id', c.user_id);
    if (error) return setNotice('কার্ট মোছা যায়নি: ' + error.message);
    await loadCarts();
    setNotice('কার্টটি মুছে ফেলা হয়েছে।');
  }

  async function loadCarts() {
    const { data, error } = await supabase.from('customer_carts').select('*').order('updated_at', { ascending: false });
    if (!error) setCustomerCarts((data || []).filter(c => Array.isArray(c.items) && c.items.length));
  }
  useEffect(() => { if (isAdmin) loadCarts(); }, [isAdmin]);

  async function customerRegister(e) {
    e.preventDefault();
    if (authForm.phone.length !== 11) return setNotice('মোবাইল নম্বর অবশ্যই ১১ ডিজিটের হতে হবে।');
    if (authForm.password.length < 6) return setNotice('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({
      email: authForm.email.trim(),
      password: authForm.password,
      options: { data: { full_name: authForm.name.trim(), phone: authForm.phone.trim() } }
    });
    setBusy(false);
    if (error) return setNotice('অ্যাকাউন্ট খোলা যায়নি: ' + error.message);
    setAuthForm({ name:'', phone:'', email:'', password:'' });
    if (data.session) setNotice('🎉 অ্যাকাউন্ট তৈরি হয়েছে, আপনি লগইন অবস্থায় আছেন।');
    else setNotice('অ্যাকাউন্ট তৈরি হয়েছে। ইমেইলে পাঠানো লিংকে ক্লিক করে ভেরিফাই করে তারপর লগইন করুন।');
  }

  async function customerLogin(e) {
    e.preventDefault(); setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: authForm.email.trim(), password: authForm.password });
    setBusy(false);
    if (error) setNotice('লগইন হয়নি: ' + error.message);
    else { setAuthForm({ name:'', phone:'', email:'', password:'' }); setNotice('লগইন সফল হয়েছে।'); }
  }

  async function saveProfile(e) {
    e.preventDefault();
    if (profileForm.phone && profileForm.phone.length !== 11) return setNotice('মোবাইল নম্বর অবশ্যই ১১ ডিজিটের হতে হবে।');
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ data: { full_name: profileForm.name.trim(), phone: profileForm.phone.trim(), address: profileForm.address.trim() } });
    setBusy(false);
    setNotice(error ? 'সেভ হয়নি: ' + error.message : 'আপনার তথ্য সংরক্ষিত হয়েছে।');
  }


  useEffect(() => {
    if (!isConfigured) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => listener.subscription.unsubscribe();
  }, []);

  async function loadAll() {
    if (!isConfigured) return;
    const [p, s] = await Promise.all([
      supabase.from('products').select('id,name,price,stock,description,benefits,drawbacks,image_url,images,created_at,shared_pool,base_stock,stock_unit,product_variants(id,product_id,label,price,stock,sort,units,image_url,description,benefits,drawbacks,created_at)').order('created_at', { ascending:false }),
      supabase.from('site_settings').select('value').eq('id', 1).maybeSingle()
    ]);
    if (p.error) setNotice(p.error.message);
    else {
      let prodList = (p.data || []).map(normalizeProduct);
      if (isAdmin) {
        const [pc, vc] = await Promise.all([supabase.from('product_costs').select('*'), supabase.from('variant_costs').select('*')]);
        const cm = {}; (pc.data || []).forEach(r => { cm[String(r.product_id)] = Number(r.cost || 0); });
        const vm = {}; (vc.data || []).forEach(r => { vm[String(r.variant_id)] = Number(r.cost || 0); });
        prodList = prodList.map(x => ({ ...x, cost: cm[String(x.id)] ?? 0, product_variants: (x.product_variants || []).map(v => ({ ...v, cost: vm[String(v.id)] ?? 0 })) }));
      }
      setProducts(prodList);
    }
    
    const nextSettings = s.data?.value || DEFAULT_SETTINGS;
    const mergedSettings = { 
      ...DEFAULT_SETTINGS, 
      ...nextSettings,
      owner: { ...DEFAULT_SETTINGS.owner, ...(nextSettings.owner || {}) },
      payment: { ...DEFAULT_SETTINGS.payment, ...(nextSettings.payment || {}) }
    };
    setSettings(mergedSettings);
    setTempSettings(mergedSettings);

    if (session) {
      const o = await supabase.from('orders').select('id,order_no,order_code,customer_name,phone,customer_email,address,trx_id,status,payment_status,due_amount,discount_pct,total,created_at,user_id,order_items(id,order_id,product_id,variant_id,variant_label,product_name,qty,price,unit_price,line_total)').order('order_no', { ascending:true });
      if (!o.error) {
        let ordList = o.data || [];
        if (isAdmin) {
          const [fo, oc] = await Promise.all([supabase.from('order_finance').select('*'), supabase.from('order_item_costs').select('*')]);
          const fm = {}; (fo.data || []).forEach(r => { fm[String(r.order_id)] = Number(r.profit || 0); });
          const cmi = {}; (oc.data || []).forEach(r => { cmi[String(r.order_item_id)] = Number(r.unit_cost || 0); });
          ordList = ordList.map(x => ({ ...x, profit: fm[String(x.id)] ?? 0, order_items: (x.order_items || []).map(i => ({ ...i, unit_cost: cmi[String(i.id)] ?? 0 })) }));
        }
        setOrders(ordList);
      }
      const pt = await supabase.from('partners').select('*').order('created_at');
      if (!pt.error) setPartners(pt.data || []);
    }
  }

  useEffect(() => {
    let active = true;
    async function checkRole() {
      if (!session?.user?.id) { setAdminRole(''); return; }
      const { data, error } = await supabase.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
      if (active) setAdminRole(error ? '' : (data?.role || ''));
    }
    checkRole();
    return () => { active = false; };
  }, [session]);

  useEffect(() => { loadAll(); }, [session, isAdmin]);

  const cartTotal = useMemo(() => cart.reduce((sum, item) => sum + Number(item.price) * item.qty, 0), [cart]);
  
  // টাকা ও প্রফিটের হিসাবে শুধু পেইড ও বাতিল নয় এমন অর্ডার যোগ হবে। অর্ডার সংখ্যা (Total Orders) সব অর্ডার ধরে হবে।
  const validOrders = useMemo(() => orders.filter(o => o.status !== 'Cancelled' && o.payment_status === 'paid'), [orders]);
  const orderRatio = o => {
    const tot = Number(o.total || 0);
    if (tot <= 0 || o.status === 'Cancelled' || o.payment_status === 'payable') return 0;
    if (o.payment_status === 'paid') return 1;
    return Math.max(0, Math.min(1, (tot - Number(o.due_amount || 0)) / tot));
  };
  const revenue = orders.reduce((sum, o) => sum + Number(o.total || 0) * orderRatio(o), 0);
  const totalProfit = orders.reduce((sum, o) => sum + Number(o.profit || 0) * orderRatio(o), 0);


  const fmtTk = n => '৳ ' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const shopMoney = n => 'Tk ' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const [lang, setLang] = useState(() => {
    try { return localStorage.getItem('fb_lang') || 'bn'; } catch (e) { return 'bn'; }
  });
  useEffect(() => {
    const L = LANGS.find(x => x.code === lang) || LANGS[0];
    const adminView = tab === 'admin' || tab === 'accounts';
    document.documentElement.lang = adminView ? L.code : 'en';
    document.documentElement.dir = adminView ? L.dir : 'ltr';
    try { localStorage.setItem('fb_lang', lang); } catch (e) {}
  }, [lang, tab]);
  const T = k => tr(lang, k);
  const locale = (LANGS.find(x => x.code === lang) || LANGS[0]).locale;
  const [shopSearch, setShopSearch] = useState('');
  const shopQ = shopSearch.trim().toLowerCase();
  const shopList = shopQ
    ? [...products]
        .filter(p => (enUnits(p.name) + ' ' + (p.product_variants || []).map(v => enUnits(v.label)).join(' ')).toLowerCase().includes(shopQ))
        .sort((a, b) => (enUnits(a.name).toLowerCase().startsWith(shopQ) ? 0 : 1) - (enUnits(b.name).toLowerCase().startsWith(shopQ) ? 0 : 1))
    : products;
  const [openMonthly, setOpenMonthly] = useState(false);
  const [openSales, setOpenSales] = useState(false);

  // প্রতি মাসের বিক্রি, ক্রয়মূল্য ও প্রফিট (আদায়কৃত অংশ অনুযায়ী), রিসেন্ট মাস উপরে
  const monthlyRows = useMemo(() => {
    const m = {};
    orders.forEach(o => {
      const r = orderRatio(o);
      if (r <= 0) return;
      const d = new Date(o.created_at);
      const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      if (!m[key]) m[key] = { key, sales: 0, profit: 0 };
      m[key].sales += Number(o.total || 0) * r;
      m[key].profit += Number(o.profit || 0) * r;
    });
    return Object.values(m)
      .map(x => ({ ...x, cost: x.sales - x.profit }))
      .sort((a, b) => (a.key < b.key ? 1 : -1));
  }, [orders]);

  // বিক্রয় মূল্যে অবিক্রিত মাল (এখনকার স্টক × বিক্রয় দর)
  const sellValueOf = p => {
    const vars = p.product_variants || [];
    if (p.shared_pool && vars.length) {
      const big = vars.reduce((b, v) => (!b || unitsOf(v) > unitsOf(b) ? v : b), null);
      const perUnit = big && Number(big.price || 0) > 0 ? Number(big.price) / unitsOf(big) : 0;
      return Number(p.base_stock || 0) * perUnit;
    }
    if (vars.length) return vars.reduce((a, v) => a + Number(v.stock || 0) * Number(v.price || 0), 0);
    return Number(p.stock || 0) * Number(p.price || 0);
  };
  const stockSellNow = products.reduce((s, p) => s + sellValueOf(p), 0);

  const isEn = lang === 'en';
  function monthKeyOf(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function monthLabel(key, en, withYear = true) {
    const [y, m] = key.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString(locale, withYear ? { month: 'long', year: 'numeric' } : { month: 'long' });
  }

  function buildOverviewHTML(spec) {
    const en = lang === 'en';
    const now = new Date();
    let start, end, title;
    if (spec.type === 'month') {
      const [y, m] = spec.key.split('-').map(Number);
      start = new Date(y, m - 1, 1); end = new Date(y, m, 1);
      title = monthLabel(spec.key, en);
    } else if (spec.type === 'daily') {
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      end = new Date(start.getTime() + 86400000);
      title = T('todayTitle');
    } else if (spec.type === 'weekly') {
      start = new Date(now.getTime() - 7 * 86400000); end = new Date(now.getTime() + 1000);
      title = T('weekTitle');
    } else {
      start = new Date(now.getFullYear(), now.getMonth(), 1); end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      title = monthLabel(monthKeyOf(now), en);
    }
    const sKey = ymd(start), eKey = ymd(end);
    const ord = orders.filter(o => o.status !== 'Cancelled' && new Date(o.created_at) >= start && new Date(o.created_at) < end);
    const sales = ord.reduce((s, o) => s + Number(o.total || 0) * orderRatio(o), 0);
    const profit = ord.reduce((s, o) => s + Number(o.profit || 0) * orderRatio(o), 0);
    const inEnt = e => e.entry_date && e.entry_date >= sKey && e.entry_date < eKey;
    const sumP = type => entries.filter(e => e.entry_type === type && inEnt(e)).reduce((s, e) => s + Number(e.amount || 0), 0);
    const daily = sumP('expense');
    const L = {
      period: T('period'), generated: T('generated'), sales: T('sales'), cost: T('cost'), gross: T('gross'),
      expense: T('expense'), net: T('net'), purchase: T('purchase'), asset: T('asset'), invest: T('invest'),
      month: T('month'), monthly: T('monthSummary'), stock: T('stockTitle'), product: T('product'),
      cur: T('curStock'), value: T('value'), none: T('none'), phone: T('phone'), print: T('print')
    };
    const card = (k, v) => `<div class="c">${k}<b>${fmtTk(v)}</b></div>`;
    const rowsSrc = spec.type === 'month' ? monthlyRows.filter(m => m.key === spec.key) : monthlyRows;
    const monthRows = rowsSrc.map(m => `<tr><td>${monthLabel(m.key, en)}</td><td>${fmtTk(m.sales)}</td><td>${fmtTk(m.cost)}</td><td>${fmtTk(m.profit)}</td></tr>`).join('');
    const prodRows = products.map(p => {
      const st = p.shared_pool
        ? `${p.stock} ${UNIT_BN[p.stock_unit || 'kg']}`
        : (p.product_variants || []).length
          ? (p.product_variants || []).map(v => `${v.label}: ${v.stock}`).join(', ')
          : `${p.stock}`;
      return `<tr><td>${p.name}</td><td>${st}</td><td>${fmtTk(sellValueOf(p))}</td></tr>`;
    }).join('');
    const logo = settings.logo ? `<img src="${settings.logo}" alt="Logo" style="height:56px;width:56px;border-radius:50%;object-fit:cover;" />` : '';
    const owner = settings.owner || {};
    return `<!doctype html><html><head><meta charset="utf-8"><title>Friends Bazaar - ${title}</title>
<style>
body{font-family:Arial,sans-serif;padding:28px;color:#0f172a;max-width:900px;margin:auto}
.head{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #0f172a;padding-bottom:14px}
.brand{display:flex;align-items:center;gap:12px}.brand h1{margin:0;font-size:24px}
.sub{margin:6px 0 0 0;font-size:12px;color:#64748b}
.right{text-align:right}.right h2{margin:0;font-size:18px;color:#0284c7}.right p{margin:4px 0 0 0;font-size:12px;color:#64748b}
h3{font-size:15px;margin:22px 0 8px;border-bottom:1px solid #e2e8f0;padding-bottom:4px}
.grid{display:flex;gap:10px;flex-wrap:wrap}.c{border:1px solid #cbd5e1;border-radius:8px;padding:10px 14px;min-width:200px;font-size:12px}.c b{display:block;font-size:16px;margin-top:4px}
table{width:100%;border-collapse:collapse;margin:6px 0 10px}td,th{border:1px solid #cbd5e1;padding:6px 8px;font-size:12px;text-align:left}th{background:#f1f5f9}
.foot{margin-top:24px;font-size:11px;color:#94a3b8;text-align:center}
@media print{button{display:none}}
</style></head><body>
<div class="head">
  <div class="brand">${logo}<div><h1>Friends Bazaar</h1><p class="sub">${owner.address || ''} | ${L.phone}: ${owner.phone || ''}</p></div></div>
  <div class="right"><h2>${title}</h2><p>${L.period}: ${fmtDate(start)} – ${fmtDate(new Date(end.getTime() - 86400000))}</p><p>${L.generated}: ${new Date().toLocaleString(en ? 'en-GB' : 'bn-BD')}</p></div>
</div>
<h3>${title}</h3>
<div class="grid">
${card(L.sales, sales)}${card(L.cost, sales - profit)}${card(L.gross, profit)}${card(L.expense, daily)}${card(L.net, profit - daily)}${card(L.purchase, sumP('purchase'))}${card(L.asset, sumP('asset'))}${card(L.invest, sumP('investment'))}
</div>
<h3>${L.monthly}</h3>
<table><thead><tr><th>${L.month}</th><th>${L.sales}</th><th>${L.cost}</th><th>${L.gross}</th></tr></thead><tbody>${monthRows || `<tr><td colspan="4">${L.none}</td></tr>`}</tbody></table>
<h3>${L.stock}</h3>
<table><thead><tr><th>${L.product}</th><th>${L.cur}</th><th>${L.value}</th></tr></thead><tbody>${prodRows}</tbody></table>
<div class="foot">Friends Bazaar</div>
<button onclick="window.print()">${L.print}</button>
</body></html>`;
  }

  function fmtDate(d) { return d.toLocaleDateString(isEn ? 'en-GB' : 'bn-BD'); }

  function openOverviewPdf(spec) {
    const w = window.open('', '_blank');
    if (!w) return setNotice(T('popup'));
    w.document.write(buildOverviewHTML(spec));
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 500);
  }

  function renderMonthTable(kind) {
    return (
      <table style={{width:'100%',marginTop:10,fontSize:13,borderCollapse:'collapse'}}>
        <thead><tr>
          <th style={{textAlign:'left',padding:6}}>{T('month')}</th>
          <th style={{textAlign:'right',padding:6}}>{T('sales')}</th>
          <th style={{textAlign:'right',padding:6}}>{T('cost')}</th>
          <th style={{textAlign:'right',padding:6}}>{T('gross')}</th>
          <th style={{padding:6}}></th>
        </tr></thead>
        <tbody>{monthlyRows.map(m => (
          <tr key={m.key} style={{borderTop:'1px solid #e2e8f0'}} onClick={e => e.stopPropagation()}>
            <td style={{padding:6}}>{monthLabel(m.key, isEn)}</td>
            <td style={{padding:6,textAlign:'right'}}>{money(m.sales)}</td>
            <td style={{padding:6,textAlign:'right'}}>{money(m.cost)}</td>
            <td style={{padding:6,textAlign:'right'}}>{money(m.profit)}</td>
            <td style={{padding:6,textAlign:'right'}}>
              <button onClick={e => { e.stopPropagation(); openOverviewPdf({ type: 'month', key: m.key }); }} style={{...btn('#0284c7'),padding:'4px 10px',fontSize:12}}>PDF</button>
            </td>
          </tr>
        ))}</tbody>
      </table>
    );
  }

  const analytics = useMemo(() => {
    const now = new Date();
    const todayStr = now.toDateString();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    let dailyP = 0, weeklyP = 0, monthlyP = 0, yearlyP = 0;
    let monthlyS = 0, yearlyS = 0;
    
    const oneWeekAgo = new Date();
    oneWeekAgo.setDate(now.getDate() - 7);

    validOrders.forEach(o => {
      const oDate = new Date(o.created_at);
      const p = Number(o.profit || 0);
      const t = Number(o.total || 0);

      if (oDate.toDateString() === todayStr) dailyP += p;
      if (oDate >= oneWeekAgo) weeklyP += p;
      if (oDate.getMonth() === currentMonth && oDate.getFullYear() === currentYear) {
        monthlyP += p;
        monthlyS += t;
      }
      if (oDate.getFullYear() === currentYear) {
        yearlyP += p;
        yearlyS += t;
      }
    });

    return { dailyP, weeklyP, monthlyP, yearlyP, monthlyS, yearlyS };
  }, [validOrders]);

  // পাসওয়ার্ড রিসেট লিংকে ক্লিক করে এলে নতুন পাসওয়ার্ড সেটের ফর্ম দেখাবে
  useEffect(() => {
    if (!isConfigured) return;
    const { data: sub } = supabase.auth.onAuthStateChange(async (event, sess) => {
      if (event !== 'PASSWORD_RECOVERY') return;
      // পাসওয়ার্ড বদলানো শুধু ওনারের অধিকার। অন্য কেউ রিসেট লিংক ব্যবহার করলে বন্ধ হবে।
      const { data: pr } = await supabase.from('profiles').select('role').eq('id', sess?.user?.id).maybeSingle();
      if (pr?.role === 'owner') setRecovery(true);
      else {
        setNotice('পাসওয়ার্ড বদলানোর অনুমতি শুধু ওনারের। ওনারের সাথে যোগাযোগ করুন।');
        await supabase.auth.signOut();
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  async function sendReset(e) {
    e.preventDefault();
    const em = forgotEmail.trim();
    if (!em) return;
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(em, { redirectTo: window.location.origin + '/' });
    setBusy(false);
    setNotice(error ? 'ইমেইল পাঠানো যায়নি: ' + error.message : 'পাসওয়ার্ড রিসেট লিংক ইমেইলে পাঠানো হয়েছে। ইনবক্স বা Spam ফোল্ডার দেখুন।');
  }

  async function changePassword(e) {
    e.preventDefault();
    if (newPw.length < 8) return setNotice('পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।');
    if (newPw !== newPw2) return setNotice('দুটি পাসওয়ার্ড মিলছে না।');
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: newPw });
    setBusy(false);
    if (error) return setNotice('পাসওয়ার্ড বদলানো যায়নি: ' + error.message);
    setNewPw(''); setNewPw2(''); setShowPw(false); setRecovery(false); setShowForgot(false);
    setNotice('পাসওয়ার্ড সফলভাবে বদলানো হয়েছে।');
  }

  async function login(e) {
    e.preventDefault(); setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setNotice('লগইন হয়নি: ' + error.message);
    else { setPassword(''); setNotice('লগইন সফল হয়েছে।'); }
  }

  async function logout() {
    await supabase.auth.signOut();
    setOrders([]); setPartners([]); setAdminRole(''); goTab('shop');
  }

  function addToCart(p, variant = null) {
    const stock = variant ? Number(variant.stock) : Number(p.stock);
    if (stock < 1) return setNotice('দুঃখিত, পণ্যটি বর্তমানে স্টকে নেই।');
    const key = lineKey(p.id, variant?.id);
    const found = cart.find(x => x.vkey === key);
    if (found && found.qty >= stock) return setNotice('স্টকের অতিরিক্ত পণ্য কার্টে যোগ করা যাবে না।');
    setCart(old => found
      ? old.map(x => x.vkey === key ? { ...x, qty: x.qty + 1 } : x)
      : [...old, makeLine(p, variant, 1)]);
  }

  function changeQty(vkey, delta) {
    setCart(old => old.map(x => x.vkey === vkey ? { ...x, qty: Math.max(0, Math.min(Number(x.stock), x.qty + delta)) } : x).filter(x => x.qty > 0));
  }

  async function placeOrder(e) {
    e.preventDefault();
    if (!cart.length) return;

    if (checkout.phone && checkout.phone.length !== 11) {
      return setNotice('মোবাইল নম্বর অবশ্যই ১১ ডিজিটের হতে হবে।');
    }

    if (checkout.paymentMethod === 'bKash' && !checkout.trxId.trim()) {
      return setNotice('বিকাশ পেমেন্টের জন্য ট্রানজেকশন আইডি (TrxID) দেওয়া বাধ্যতামূলক।');
    }

    setBusy(true);
    // আইডি সবসময় টেক্সট হিসেবে পাঠানো হচ্ছে (bigint/uuid সমস্যা এড়াতে)
    const items = cart.map(x => ({ product_id: String(x.id), variant_id: x.variantId ? String(x.variantId) : null, qty: x.qty }));
    
    const { data, error } = await supabase.rpc('create_public_order', {
      p_customer_name: checkout.name.trim(),
      p_phone: checkout.phone.trim(),
      p_email: checkout.email.trim() || null,
      p_address: checkout.address.trim(),
      p_payment_method: checkout.paymentMethod,
      p_trx_id: checkout.paymentMethod === 'bKash' ? checkout.trxId.trim() : (checkout.paymentMethod === 'Hand Cash' ? 'Hand Cash' : 'Cash on Delivery'),
      p_items: items
    });
    
    setBusy(false);
    if (error) { 
      setNotice('অর্ডার সাবমিট হয়নি: ' + error.message); 
      return; 
    }
    
    // লগইন ছাড়া কাস্টমার অর্ডার ডেটা পড়তে পারে না, তাই ফাংশনের রিটার্ন ডেটা থেকেই ইনভয়েস তৈরি
    if (data?.order_id) {
      setLastOrder({
        order_code: data.order_code,
        created_at: data.created_at,
        customer_name: checkout.name,
        phone: checkout.phone,
        address: checkout.address,
        trx_id: checkout.paymentMethod === 'bKash' ? checkout.trxId : (checkout.paymentMethod === 'Hand Cash' ? 'Hand Cash' : 'Cash on Delivery'),
        status: 'Pending',
        payment_status: checkout.paymentMethod === 'Hand Cash' ? 'paid' : 'payable',
        total: data.total,
        order_items: (data.items || []).map(i => ({ qty: i.qty, price: i.price, products: { name: i.name } }))
      });
    }

    setCart([]); 
    // অ্যাডমিন হ্যান্ড ক্যাশ বিক্রি করলে অর্ডার সাথে সাথে Completed হবে (টাকা আগেই নেওয়া হয়েছে)
    if (data?.order_id && isAdmin && checkout.paymentMethod === 'Hand Cash') {
      await updateOrderStatus(data.order_id, 'Completed');
      await supabase.from('orders').update({ payment_status: 'paid' }).eq('id', data.order_id);
    }
    setCheckout({ ...accountDefaults(), paymentMethod:'Cash on Delivery', trxId:'' });
    await loadAll();
    setNotice('🎉 আপনার অর্ডারটি সফলভাবে কনফার্ম হয়েছে!');
  }

  async function uploadImage(file, path) {
    if (!file) return '';
    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const key = `${path}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from('site-assets').upload(key, file);
    if (error) throw error;
    return supabase.storage.from('site-assets').getPublicUrl(key).data.publicUrl;
  }

  async function handleMultipleImagesUpload(e) {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    setBusy(true);
    try {
      const uploadedUrls = [];
      for (const file of files) {
        const url = await uploadImage(file, 'products');
        if (url) uploadedUrls.push(url);
      }
      setImages([...currentImages(), ...uploadedUrls]);
      setNotice('ছবি সফলভাবে আপলোড হয়েছে!');
    } catch (err) { setNotice(err.message); }
    setBusy(false);
  }

function openProduct(p) {
    setSelectedProduct(p);
    setActiveImageIndex(0);
    const first = p.product_variants?.[0] || null;
    setSelVariant(first?.id ?? null);
    setMainImg(first?.image_url || p.images?.[0] || p.image_url || null);
  }

  function pickVariant(v) {
    setSelVariant(v.id);
    setMainImg(v.image_url || selectedProduct?.images?.[0] || selectedProduct?.image_url || null);
  }

  async function uploadVariantImage(idx, file) {
    if (!file) return;
    setBusy(true);
    try {
      const url = await uploadImage(file, 'variants');
      updateVariant(idx, 'image_url', url);
      setNotice('ভ্যারিয়েন্টের ছবি আপলোড হয়েছে!');
    } catch (err) { setNotice(err.message); }
    setBusy(false);
  }

  function currentImages() {
    const t = editing || newProduct;
    return t.images?.length ? t.images : (t.image_url ? [t.image_url] : []);
  }
  function setImages(list) {
    if (editing) setEditing({ ...editing, images: list, image_url: list[0] || '' });
    else setNewProduct({ ...newProduct, images: list, image_url: list[0] || '' });
  }
  function moveImage(from, to) {
    const l = [...currentImages()];
    const [m] = l.splice(from, 1);
    l.splice(to, 0, m);
    setImages(l);
  }
  function removeImage(idx) { setImages(currentImages().filter((_, i) => i !== idx)); }

  function currentVariants() { return (editing || newProduct).variants || []; }
  function setProductField(k, v) {
    if (editing) setEditing({ ...editing, [k]: v });
    else setNewProduct({ ...newProduct, [k]: v });
  }
  function setVariants(list) {
    if (editing) setEditing({ ...editing, variants: list });
    else setNewProduct({ ...newProduct, variants: list });
  }
  function updateVariant(idx, field, value) {
    setVariants(currentVariants().map((v, i) => i === idx ? { ...v, [field]: value } : v));
  }
  function setVariantPreset(idx, label) {
    const base = editing || newProduct;
    const pr = PRESET_SIZES.find(x => x.label === label);
    if (!pr) return;
    const u = base.stock_unit || 'kg';
    setVariants(currentVariants().map((v, i) => i === idx ? { ...v, label: pr.label, units: presetUnits(pr.g, u) } : v));
  }
  function changeStockUnit(u) {
    const base = editing || newProduct;
    const vars = (base.variants || []).map(v => {
      const pr = PRESET_SIZES.find(x => x.label === v.label);
      return pr ? { ...v, units: presetUnits(pr.g, u) } : v;
    });
    const next = { ...base, stock_unit: u, variants: vars };
    if (editing) setEditing(next); else setNewProduct(next);
  }
  function addVariant() { setVariants([...currentVariants(), { label: '', price: '', cost: '', stock: '' }]); }
  function removeVariant(idx) { setVariants(currentVariants().filter((_, i) => i !== idx)); }
  function copyFromAbove(idx) {
    const src = idx === 0 ? (editing || newProduct) : currentVariants()[idx - 1];
    setVariants(currentVariants().map((v, i) => i === idx
      ? { ...v, description: src.description || '', benefits: src.benefits || '', drawbacks: src.drawbacks || '' }
      : v));
  }
  function moveVariant(from, to) {
    const list = currentVariants();
    if (to < 0 || to >= list.length) return;
    const l = [...list];
    const [m] = l.splice(from, 1);
    l.splice(to, 0, m);
    setVariants(l);
  }

  function startEdit(p) {
    const imgs = p.images?.length ? p.images : (p.image_url ? [p.image_url] : []);
    setEditing({ ...p, images: imgs, variants: (p.product_variants || []).map(v => ({ ...v })) });
    setEditOrig({ description: p.description || '', benefits: p.benefits || '', drawbacks: p.drawbacks || '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveVariants(pid, vars) {
    const { data: existing, error: exErr } = await supabase.from('product_variants').select('id').eq('product_id', pid);
    if (exErr) throw exErr;
    const keep = new Set(vars.filter(v => v.id).map(v => String(v.id)));
    const gone = (existing || []).map(e => e.id).filter(id => !keep.has(String(id)));
    if (gone.length) {
      const d = await supabase.from('product_variants').delete().in('id', gone);
      if (d.error) throw d.error;
    }
    const costs = [];
    for (let i = 0; i < vars.length; i++) {
      const v = vars[i];
      const row = {
        product_id: pid, label: String(v.label).trim(), price: Number(v.price) || 0,
        stock: Number(v.stock) || 0, sort: i, image_url: v.image_url || null,
        units: unitsOf(v), description: v.description || '',
        benefits: v.benefits || '', drawbacks: v.drawbacks || ''
      };
      if (v.id) {
        const u = await supabase.from('product_variants').update(row).eq('id', v.id);
        if (u.error) throw u.error;
        costs.push({ variant_id: v.id, cost: Number(v.cost) || 0 });
      } else {
        const n = await supabase.from('product_variants').insert(row).select('id').single();
        if (n.error) throw n.error;
        costs.push({ variant_id: n.data.id, cost: Number(v.cost) || 0 });
      }
    }
    if (costs.length) {
      const c = await supabase.from('variant_costs').upsert(costs);
      if (c.error) throw c.error;
    }
  }

  async function saveProduct(e) {
    e.preventDefault(); setBusy(true); setSaveErr('');
    try {
      const source = editing || newProduct;
      const allImages = source.images?.length ? source.images : (source.image_url ? [source.image_url] : []);
      let vars = (source.variants || []).filter(v => String(v.label || '').trim());
      const shared = !!source.shared_pool && vars.length > 0;
      const pool = shared ? Number(source.base_stock || 0) : 0;
      if (shared) vars = vars.map(v => ({ ...v, stock: Math.floor(pool / unitsOf(v)) }));
      // মূল বিবরণ বদলালে যে সাইজের লেখা আগের মূল লেখার সমান ছিল, সেগুলো নতুনটার সাথে নিজে থেকে আপডেট হবে
      if (editOrig) {
        const same = (a, b) => String(a || '').trim() === String(b || '').trim();
        vars = vars.map(v => {
          const out = { ...v };
          ['description', 'benefits', 'drawbacks'].forEach(k => {
            if (same(v[k], editOrig[k]) || !String(v[k] || '').trim()) out[k] = source[k] || '';
          });
          return out;
        });
      }
      const hasVars = vars.length > 0;
      const row = {
        name: source.name.trim(),
        price: hasVars ? Math.min(...vars.map(v => Number(v.price) || 0)) : Number(source.price),
        stock: shared ? pool : hasVars ? vars.reduce((s, v) => s + (Number(v.stock) || 0), 0) : Number(source.stock),
        description: source.description || '',
        benefits: source.benefits || '',
        drawbacks: source.drawbacks || '',
        image_url: allImages[0] || null,
        images: allImages,
        shared_pool: shared,
        base_stock: shared ? pool : null,
        stock_unit: source.stock_unit || 'kg'
      };
      let pid = editing?.id;
      if (editing) {
        const r = await supabase.from('products').update(row).eq('id', editing.id);
        if (r.error) throw r.error;
      } else {
        const r = await supabase.from('products').insert(row).select('id').single();
        if (r.error) throw r.error;
        pid = r.data.id;
      }
      await saveVariants(pid, vars);
      { const pc = await supabase.from('product_costs').upsert({ product_id: Number(pid), cost: Number(source.cost || 0) }); if (pc.error) throw pc.error; }
      setEditing(null);
      setEditOrig(null);
      setNewProduct({name:'', cost:'', price:'', stock:'', description:'', benefits:'', drawbacks:'', image_url:'', images:[], variants:[]});
      await loadAll();
      setNotice('পণ্য সফলভাবে সংরক্ষিত হয়েছে।');
    } catch (err) { setSaveErr(err.message || 'অজানা সমস্যা'); setNotice('পণ্য আপডেট হয়নি: ' + (err.message || '')); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    setBusy(false);
  }

  async function deleteProduct(id) {
    if (!confirm('পণ্যটি কি মুছে ফেলতে চান?')) return;
    await supabase.from('products').delete().eq('id', id);
    await loadAll();
  }

  async function saveSettings(e) {
    e.preventDefault(); setBusy(true);
    try {
      const formElements = e.currentTarget.elements;
      let next = { ...tempSettings };
      
      const logoFile = formElements.logoInput?.files?.[0];
      const bannerFile = formElements.bannerInput?.files?.[0];
      const bgFile = formElements.bgInput?.files?.[0];

      if (logoFile) next.logo = await uploadImage(logoFile, 'branding');
      if (bannerFile) next.banner = await uploadImage(bannerFile, 'branding');
      if (bgFile) next.dashboardBg = await uploadImage(bgFile, 'branding');

      const { error } = await supabase.from('site_settings').upsert({ id: 1, value: next });
      if (error) throw error;

      setSettings(next);
      setTempSettings(next);
      setNotice('ওয়েবসাইট সেটিংস সফলভাবে আপডেট করা হয়েছে!');
    } catch(err) { setNotice(err.message); }
    setBusy(false);
  }

  async function updateOrderStatus(orderId, status) {
    const { error } = await supabase.from('orders').update({ status }).eq('id', orderId);
    if (error) { setNotice('স্ট্যাটাস আপডেট হয়নি: ' + error.message); return; }

    await loadAll();
    let msg = status === 'Cancelled' ? 'অর্ডার বাতিল হয়েছে, পণ্য স্টকে ফেরত গেছে।' : 'অর্ডারের স্ট্যাটাস আপডেট হয়েছে।';

    // Completed (সম্পন্ন) ও Cancelled (বাতিল) হলে কাস্টমারকে ইমেইলে ইনভয়েস সহ মেসেজ
    if (['Completed', 'Cancelled'].includes(status)) {
      try {
        const { data, error: fnError } = await supabase.functions.invoke('notify-order', { body: { order_id: orderId } });
        if (fnError) throw fnError;
        if (data?.sent?.length) msg += ' কাস্টমারকে মেসেজ পাঠানো হয়েছে (' + data.sent.join(', ') + ')।';
        else if (data?.errors?.length) msg += ' মেসেজ পাঠানো যায়নি: ' + data.errors.join('; ');
        else msg += ' (মেসেজ যায়নি: ' + ((data?.info || []).join(', ') || 'কারণ জানা যায়নি') + ')';
      } catch (err) {
        let detail = err?.message || '';
        try { if (err?.context?.json) { const j = await err.context.json(); detail = j.error || JSON.stringify(j); } } catch (_) {}
        msg += ' মেসেজ পাঠানো যায়নি: ' + detail;
      }
    }
    setNotice(msg);
  }

  async function updatePaymentStatus(orderId, val) {
    let due = 0;
    if (val === 'due') {
      const ord = orders.find(x => String(x.id) === String(orderId));
      const ans = window.prompt('বাকি টাকা (DUE) কত? শুধু সংখ্যা লিখুন', String(ord?.total || 0));
      if (ans === null) return;
      due = Number(ans);
      if (!(due >= 0)) return setNotice('সঠিক সংখ্যা লিখুন।');
    }
    const { error } = await supabase.from('orders').update({ payment_status: val, due_amount: due }).eq('id', orderId);
    if (error) setNotice('পেমেন্ট স্ট্যাটাস আপডেট হয়নি: ' + error.message);
    else { await loadAll(); setNotice('পেমেন্ট স্ট্যাটাস আপডেট হয়েছে।'); }
  }

  async function deleteOrder(order) {
    if (!confirm(`অর্ডার ${order.order_code} স্থায়ীভাবে ডিলিট করতে চান? এটা আর ফেরানো যাবে না।`)) return;
    const { error } = await supabase.rpc('delete_order', { p_order_id: String(order.id) });
    if (error) setNotice('ডিলিট হয়নি: ' + error.message);
    else { await loadAll(); setNotice('অর্ডার ডিলিট করা হয়েছে।'); }
  }

  async function addPartner(e) {
    e.preventDefault();
    if (!newPartnerEmail.trim()) return;
    setBusy(true);
    const { error } = await supabase.from('partners').insert({ name: 'Partner', email: newPartnerEmail.trim() });
    setBusy(false);
    if (error) {
      setNotice('পার্টনার যোগ করা যায়নি: ' + error.message);
    } else {
      setNewPartnerEmail('');
      setNotice('পার্টনার সফলভাবে যুক্ত করা হয়েছে!');
      await loadAll();
    }
  }

  async function deletePartner(id) {
    if (!confirm('পার্টনারকে তালিকা থেকে সরাতে চান?')) return;
    await supabase.from('partners').delete().eq('id', id);
    await loadAll();
  }

  function filteredOrders() {
    const q = orderSearch.trim().toLowerCase();
    if (!q) return orders;
    const qd = q.replace(/\D/g, '');
    return orders.filter(o => {
      const code = String(o.order_code || '').toLowerCase();
      const name = String(o.customer_name || '').toLowerCase();
      const phone = String(o.phone || '').replace(/\D/g, '');
      const prod = (o.order_items || []).map(i => String(i.product_name || '').toLowerCase()).join(' ');
      return code.includes(q) || name.includes(q) || prod.includes(q) || (qd && phone.includes(qd));
    });
  }

  function startOrderEdit(o) {
    const sub = (o.order_items || []).reduce((s, i) => s + Number(i.price ?? i.unit_price ?? 0) * Number(i.qty || 0), 0);
    const trx = o.trx_id || '';
    const pm = trx === 'Hand Cash' ? 'Hand Cash' : trx === 'Cash on Delivery' ? 'Cash on Delivery' : 'bKash';
    setOrderEdit({
      id: o.id,
      order_code: o.order_code || '',
      customer_name: o.customer_name || '',
      phone: o.phone || '',
      customer_email: o.customer_email || '',
      address: o.address || '',
      payment_method: pm,
      trx_id: pm === 'bKash' ? trx : '',
      payment_status: o.payment_status || 'payable',
      due: Number(o.due_amount || 0),
      discount: Number(o.discount_pct || 0),
      total: Number(o.total || 0),
      subtotal: sub
    });
  }

  function setOrderDiscount(d) {
    const pct = Math.min(100, Math.max(0, Number(d) || 0));
    setOrderEdit({ ...orderEdit, discount: pct, total: Math.round(orderEdit.subtotal * (1 - pct / 100) * 100) / 100 });
  }

  async function saveOrderEdit() {
    const e = orderEdit;
    if (!e.order_code.trim()) return setNotice('অর্ডার আইডি খালি রাখা যাবে না।');
    if (!e.customer_name.trim()) return setNotice('গ্রাহকের নাম খালি রাখা যাবে না।');
    if (/^\d+$/.test(e.phone) && e.phone.length !== 11) return setNotice('মোবাইল নম্বর ১১ ডিজিটের হতে হবে, অথবা ডট/হাইফেন বা খালি রাখুন।');
    if (e.payment_method === 'bKash' && !e.trx_id.trim()) return setNotice('বিকাশের ট্রানজেকশন আইডি লিখুন।');
    const trx = e.payment_method === 'bKash' ? e.trx_id.trim() : e.payment_method;
    setBusy(true);
    const { error } = await supabase.rpc('admin_save_order', {
      p_order_id: String(e.id),
      p_order_code: e.order_code.trim(),
      p_customer_name: e.customer_name.trim(),
      p_phone: e.phone.trim(),
      p_email: e.customer_email.trim(),
      p_address: e.address.trim(),
      p_trx: trx,
      p_payment_status: e.payment_status,
      p_discount: Number(e.discount) || 0,
      p_total: Number(e.total),
      p_due: Number(e.due) || 0
    });
    setBusy(false);
    if (error) return setNotice('এডিট হয়নি: ' + error.message);
    setOrderEdit(null);
    await loadAll();
    setNotice('অর্ডার আপডেট হয়েছে।');
  }

  const [phoneDraft, setPhoneDraft] = useState({});
  async function saveCustomerPhone(o) {
    const v = String(phoneDraft[o.id] || '').replace(/\D/g, '');
    if (v.length !== 11) return setNotice('মোবাইল নম্বর ১১ ডিজিটের হতে হবে।');
    const { error } = await supabase.rpc('customer_set_phone', { p_order_id: String(o.id), p_phone: v });
    if (error) return setNotice('নম্বর যোগ হয়নি: ' + error.message);
    setPhoneDraft({ ...phoneDraft, [o.id]: '' });
    await loadAll();
    setNotice('আপনার মোবাইল নম্বর যোগ হয়েছে।');
  }

  async function saveOrderItemPrice(item, value) {
    const v = Number(value);
    if (!(v >= 0) || value === '') return setNotice('সঠিক দাম লিখুন।');
    const { error } = await supabase.rpc('update_order_item_price', { p_item_id: String(item.id), p_new_price: v });
    if (error) setNotice('দাম আপডেট হয়নি: ' + error.message);
    else { setPriceEdit(null); await loadAll(); setNotice('এই অর্ডারের দাম আপডেট হয়েছে। মোট ও প্রফিট নতুন হিসাবে হালনাগাদ হয়েছে।'); }
  }

  async function changeOrderItemQty(item, delta) {
    const next = Number(item.qty) + delta;
    if (next < 1) return setNotice('কমপক্ষে ১ পিস থাকতে হবে। পুরো অর্ডার বাদ দিতে ক্যান্সেল করুন।');
    const { error } = await supabase.rpc('update_order_item_qty', { p_item_id: String(item.id), p_new_qty: next });
    if (error) setNotice('পরিমাণ আপডেট হয়নি: ' + error.message);
    else { await loadAll(); setNotice('অর্ডারের পরিমাণ আপডেট হয়েছে।'); }
  }

  function downloadInvoice(order) {
    // ক্রেতার পাতা থেকে ইনভয়েস সবসময় ইংরেজিতে; অ্যাডমিন থেকে বাছাই করা ভাষায়
    const en = (tab === 'cart' || tab === 'account' || tab === 'shop') ? true : lang === 'en';
    const T = en ? {
      code: 'Order Code', date: 'Date', name: 'Customer Name', phone: 'Phone', address: 'Address',
      pay: 'Payment Method', cod: 'Cash on Delivery', bkash: 'bKash', hand: 'Hand Cash', trx: 'bKash TrxID',
      status: 'Order Status', item: 'Item', qty: 'Qty', price: 'Price', total: 'Total', pcs: 'pcs',
      thanks: 'Thank you for shopping with us!', product: 'Product',
      payable: 'Total Payable', paid: 'Total Paid', due: 'Total Due',
      pending: 'Pending', processing: 'Processing', completed: 'Completed', cancelled: 'Cancelled'
    } : {
      code: 'কোড', date: 'তারিখ', name: 'গ্রাহকের নাম', phone: 'ফোন নম্বর', address: 'ঠিকানা',
      pay: 'পেমেন্ট মাধ্যম', cod: 'ক্যাশ অন ডেলিভারি', bkash: 'বিকাশ', hand: 'হ্যান্ড ক্যাশ', trx: 'বিকাশ TrxID',
      status: 'অর্ডার স্ট্যাটাস', item: 'পণ্যের নাম', qty: 'পরিমাণ', price: 'মূল্য', total: 'মোট', pcs: 'টি',
      thanks: 'আমাদের সাথে থাকার জন্য ধন্যবাদ!', product: 'পণ্য',
      payable: 'মোট পেয়েবল', paid: 'মোট পেইড', due: 'মোট DUE',
      pending: 'অপেক্ষমাণ', processing: 'প্রক্রিয়াধীন', completed: 'সম্পন্ন', cancelled: 'বাতিল'
    };
    const statusTxt = { Pending: T.pending, Processing: T.processing, Completed: T.completed, Cancelled: T.cancelled };
    const payTxt = order.trx_id === 'Hand Cash' ? T.hand : order.trx_id === 'Cash on Delivery' ? T.cod : T.bkash;
    const paySt = order.payment_status || 'payable';
    const totalLbl = paySt === 'paid' ? T.paid : paySt === 'due' ? T.due : T.payable;
    const stampTxt = paySt === 'paid' ? 'PAID' : paySt === 'due' ? 'DUE' : '';
    const stampColor = paySt === 'paid' ? '#059669' : '#059669';
    const money2 = n => '৳ ' + Number(n || 0).toLocaleString('en-BD');
    const dateTxt = new Date(order.created_at).toLocaleDateString(en ? 'en-GB' : 'bn-BD');
    const items = (order.order_items || []).map(item => `
                <tr>
                  <td>${invName(item.product_name || item.products?.name || T.product)}</td>
                  <td>${item.qty} ${T.pcs}</td>
                  <td>${money2(item.price)}</td>
                  <td>${money2(Number(item.price) * Number(item.qty))}</td>
                </tr>`).join('');
    const isCancelled = order.status === 'Cancelled';
    const htmlContent = `
      <!DOCTYPE html>
      <html lang="${en ? 'en' : 'bn'}">
      <head>
        <meta charset="UTF-8">
        <title>INVOICE - ${order.order_code}</title>
        <style>
          body { font-family: 'Inter', Arial, sans-serif; padding: 30px; color: #1e293b; }
          .invoice-box { max-width: 800px; margin: auto; padding: 30px; border: 1px solid #eee; box-shadow: 0 0 10px rgba(0, 0, 0, 0.15); border-radius: 10px; }
          .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 15px; margin-bottom: 20px; }
          .table { width: 100%; border-collapse: collapse; margin-top: 20px; }
          .table th, .table td { border: 1px solid #cbd5e1; padding: 10px; text-align: left; font-size: 14px; }
          .table th { background: #f1f5f9; }
          .total { text-align: right; margin-top: 20px; font-size: 18px; font-weight: bold; color: ${paySt === 'paid' ? '#059669' : paySt === 'due' ? '#059669' : '#0f766e'}; }
          .stamp { display: inline-block; margin-left: 10px; padding: 2px 10px; border: 2px solid ${stampColor}; color: ${stampColor}; border-radius: 6px; font-size: 14px; }
        </style>
      </head>
      <body>
        <div class="invoice-box">
          <div class="header">
            <div>
              <div style="display:flex; align-items:center; gap:12px;">
                ${settings.logo ? `<img src="${settings.logo}" alt="Logo" style="height:50px; width:50px; border-radius:50%; object-fit:cover;" />` : ''}
                <h2 style="margin:0; color:#0f172a;">Friends Bazaar</h2>
              </div>
              <p style="margin:8px 0 0 0; font-size:13px; color:#64748b;">${settings.owner.address} | Phone: ${settings.owner.phone}</p>
            </div>
            <div style="text-align: right;">
              <h3 style="margin:0; color:#0284c7;">INVOICE</h3>
              <p style="margin:5px 0 0 0; font-size:14px;">Order Code: <b>${order.order_code}</b></p>
              <p style="margin:3px 0 0 0; font-size:13px; color:#64748b;">Date: ${new Date(order.created_at).toLocaleDateString('en-GB')}</p>
            </div>
          </div>

          <div style="margin-bottom: 20px;">
            <p style="margin:4px 0;"><b>${T.name}:</b> ${order.customer_name}</p>
            <p style="margin:4px 0;"><b>${T.phone}:</b> ${order.phone || '—'}</p>
            <p style="margin:4px 0;"><b>${T.address}:</b> ${order.address}</p>
            <p style="margin:4px 0;"><b>${T.pay}:</b> ${payTxt}</p>
            ${order.trx_id !== 'Cash on Delivery' && order.trx_id !== 'Hand Cash' ? `<p style="margin:4px 0;"><b>${T.trx}:</b> ${order.trx_id}</p>` : ''}
            <p style="margin:4px 0;"><b>${T.status}:</b> <span style="color:${isCancelled ? '#dc2626' : '#059669'}">${statusTxt[order.status] || order.status}</span></p>
          </div>

          <table class="table">
            <thead>
              <tr>
                <th>${T.item}</th>
                <th>${T.qty}</th>
                <th>${T.price}</th>
                <th>${T.total}</th>
              </tr>
            </thead>
            <tbody>${items}
            </tbody>
          </table>

          <div class="total">
            ${totalLbl}: ${money2(order.total)}${stampTxt ? `<span class="stamp">${stampTxt}</span>` : ''}
          </div>

          <div style="margin-top: 40px; text-align: center; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 15px;">
            ${T.thanks} — Friends Bazaar
          </div>
        </div>
        <script>
          window.onload = function() { window.print(); }
        </script>
      </body>
      </html>
    `;
    const printWindow = window.open('', '_blank');
    printWindow.document.write(htmlContent);
    printWindow.document.close();
  }

  async function loadEntries() {
    const { data, error } = await supabase.from('business_entries').select('*')
      .order('entry_date', { ascending: false }).order('created_at', { ascending: false });
    if (error) setNotice('হিসাব লোড হয়নি: ' + error.message);
    else setEntries(data || []);
  }
  async function loadAccounts() {
    await loadEntries();
    const { data, error } = await supabase.from('product_accounts').select('*');
    if (!error) {
      const m = {};
      (data || []).forEach(r => { m[String(r.product_id)] = r; });
      setPAcc(m);
    }
  }
  useEffect(() => { if (isAdmin && tab === 'accounts') loadAccounts(); }, [isAdmin, tab]);

  async function setAccHidden(p, hidden) {
    const ov = pAcc[String(p.id)] || {};
    const { error } = await supabase.from('product_accounts').upsert({
      product_id: Number(p.id),
      spent_override: ov.spent_override ?? null,
      pieces_override: ov.pieces_override ?? null,
      sold_override: ov.sold_override ?? null,
      profit_override: ov.profit_override ?? null,
      hidden,
      updated_at: new Date().toISOString()
    });
    if (error) return setNotice('হয়নি: ' + error.message);
    await loadAccounts();
    setNotice(hidden ? `"${p.name}" হিসাব থেকে সরানো হয়েছে (দোকানে থাকবে)।` : `"${p.name}" আবার হিসাবে ফিরিয়ে আনা হয়েছে।`);
  }

  function startRowEdit(p, ov) {
    const v = k => (ov[k] === null || ov[k] === undefined ? '' : String(ov[k]));
    setRowEdit({ id: p.id, spent: v('spent'), pieces: v('pieces'), sold: v('sold'), profit: v('profit'), stock: String(p.stock ?? '') });
  }

  async function saveRow() {
    const e = rowEdit;
    const val = x => (x === '' || x === null || x === undefined ? null : Number(x));
    const { error } = await supabase.from('product_accounts').upsert({
      product_id: Number(e.id),
      spent_override: val(e.spent),
      pieces_override: val(e.pieces),
      sold_override: val(e.sold),
      profit_override: val(e.profit),
      updated_at: new Date().toISOString()
    });
    if (error) return setNotice('হিসাব সেভ হয়নি: ' + error.message);
    const prod = products.find(p => p.id === e.id);
    if (prod && e.stock !== '' && Number(e.stock) !== Number(prod.stock)) {
      if (prod.shared_pool) {
        const pool = Number(e.stock);
        const { error: se } = await supabase.from('products').update({ base_stock: pool, stock: pool }).eq('id', e.id);
        if (se) return setNotice('স্টক সেভ হয়নি: ' + se.message);
        for (const v of (prod.product_variants || [])) {
          await supabase.from('product_variants').update({ stock: Math.floor(pool / unitsOf(v)) }).eq('id', v.id);
        }
      } else if ((prod.product_variants || []).length === 0) {
        const { error: se } = await supabase.from('products').update({ stock: Number(e.stock) }).eq('id', e.id);
        if (se) return setNotice('স্টক সেভ হয়নি: ' + se.message);
      }
    }
    setRowEdit(null);
    await loadAccounts();
    await loadAll();
    setNotice('পণ্যের হিসাব আপডেট হয়েছে।');
  }

  function startEntryEdit(en) {
    setEntryEdit({
      id: en.id, entry_type: en.entry_type, product_id: en.product_id ? String(en.product_id) : '',
      partner: en.partner || 'owner', amount: String(en.amount ?? ''), qty: en.qty ? String(en.qty) : '', qty_unit: en.qty_unit || 'kg',
      note: en.note || '', entry_date: en.entry_date
    });
  }

  async function saveEntryEdit() {
    const f = entryEdit;
    const amount = Number(f.amount);
    if (f.amount === '' || !(amount >= 0)) return setNotice('সঠিক টাকার পরিমাণ লিখুন।');
    const row = {
      entry_type: f.entry_type,
      product_id: f.entry_type === 'purchase' && f.product_id ? Number(f.product_id) : null,
      partner: f.entry_type === 'investment' ? f.partner : null,
      amount,
      qty: f.entry_type === 'purchase' && f.qty ? Number(f.qty) : null,
      qty_unit: f.qty_unit || 'kg',
      note: f.note.trim(),
      entry_date: f.entry_date
    };
    const { error } = await supabase.from('business_entries').update(row).eq('id', f.id);
    if (error) return setNotice('এডিট হয়নি: ' + error.message);
    setEntryEdit(null);
    await loadEntries();
    setNotice('হিসাব আপডেট হয়েছে।');
  }

  async function addEntry(e) {
    e.preventDefault();
    const f = entryForm;
    const amount = Number(f.amount);
    if (!(amount > 0)) return setNotice('সঠিক টাকার পরিমাণ লিখুন।');
    if (f.type === 'purchase' && !f.product_id) return setNotice('কোন পণ্যের খরচ তা বাছুন।');
    if (f.type === 'investment' && !f.partner) return setNotice('কে বিনিয়োগ করেছে তা বাছুন।');
    setBusy(true);
    const row = {
      entry_type: f.type,
      product_id: f.type === 'purchase' ? Number(f.product_id) : null,
      partner: f.type === 'investment' ? f.partner : null,
      amount,
      qty: f.type === 'purchase' && f.qty ? Number(f.qty) : null,
      qty_unit: f.qty_unit || 'kg',
      note: f.note.trim(),
      entry_date: f.entry_date
    };
    const { error } = await supabase.from('business_entries').insert(row);
    setBusy(false);
    if (error) return setNotice('যোগ হয়নি: ' + error.message);
    setEntryForm({ ...entryForm, amount: '', qty: '', note: '' });
    await loadEntries();
    setNotice('হিসাবে যোগ হয়েছে।');
  }

  async function deleteEntry(id) {
    if (!confirm('এই হিসাবটি মুছে ফেলতে চান?')) return;
    const { error } = await supabase.from('business_entries').delete().eq('id', id);
    if (error) setNotice('মোছা যায়নি: ' + error.message);
    else await loadEntries();
  }

  function renderAccounts() {
    if (!isAdmin) return null;

    const TYPES = [
      { v: 'investment', l: '💰 বিনিয়োগ (পার্টনারের নগদ টাকা)', c: '#2563eb', bg: '#eff6ff' },
      { v: 'asset', l: '🏭 সম্পদ (মেশিন/সরঞ্জাম, দীর্ঘদিন কাজে লাগবে)', c: '#7c3aed', bg: '#f5f3ff' },
      { v: 'expense', l: '🧾 দৈনন্দিন খরচ (লাভ থেকে বাদ যাবে)', c: '#dc2626', bg: '#fef2f2' },
      { v: 'purchase', l: '🥭 পণ্য কেনা / কাঁচামাল (বিক্রিতে লাভে হিসাব)', c: '#d97706', bg: '#fffbeb' }
    ];
    const typeOf = v => TYPES.find(x => x.v === v) || TYPES[0];
    const whoOf = pt => (pt === 'owner' ? 'আনাস' : 'সবুজ');

    // বিক্রয় (শুধু পেইড, বাতিল নয়)
    // প্রতিটি অর্ডারের কতটুকু আদায় হয়েছে: পেইড = পুরো, DUE = (মোট − বাকি), পেয়েবল = ০
    const activeOrders = orders.filter(o => o.status !== 'Cancelled');
    const ratioOf = o => {
      const tot = Number(o.total || 0);
      if (tot <= 0 || o.payment_status === 'payable') return 0;
      if (o.payment_status === 'paid') return 1;
      return Math.max(0, Math.min(1, (tot - Number(o.due_amount || 0)) / tot));
    };
    const salesCash = activeOrders.reduce((s, o) => s + Number(o.total || 0) * ratioOf(o), 0);
    const pendingRevenue = activeOrders.reduce((s, o) => s + Number(o.total || 0) * (1 - ratioOf(o)), 0);

    // পণ্যভিত্তিক বিক্রি ও বিক্রিত মালের খরচ
    const byProduct = {};
    const ensure = k => (byProduct[k] = byProduct[k] || { sold: 0, cogs: 0, pieces: 0, soldUnits: 0, spent: 0 });
    activeOrders.forEach(o => {
      const rt = ratioOf(o);
      if (rt <= 0) return;
      const items = o.order_items || [];
      const sub = items.reduce((s, oi) => s + Number(oi.price ?? oi.unit_price ?? 0) * Number(oi.qty || 0), 0);
      const dfac = sub > 0 ? Number(o.total || 0) / sub : 1;
      items.forEach(oi => {
        const r = ensure(String(oi.product_id));
        const q = Number(oi.qty || 0);
        r.sold += Number(oi.price ?? oi.unit_price ?? 0) * q * dfac * rt;
        r.cogs += Number(oi.unit_cost || 0) * q * rt;
        r.pieces += q;
        const prodRef = products.find(x => String(x.id) === String(oi.product_id));
        const pvRef = (prodRef?.product_variants || []).find(v => String(v.id) === String(oi.variant_id));
        const unitAtSale = oi.variant_units != null ? Number(oi.variant_units) : (pvRef ? unitsOf(pvRef) : 1);
        r.soldUnits += q * unitAtSale;
      });
    });
    const sumE = (type, partner) => entries
      .filter(e => e.entry_type === type && (partner === undefined || e.partner === partner))
      .reduce((s, e) => s + Number(e.amount || 0), 0);
    entries.filter(e => e.entry_type === 'purchase' && e.product_id)
      .forEach(e => { ensure(String(e.product_id)).spent += Number(e.amount || 0); });

    const purchasesTotal = sumE('purchase');
    const assetsTotal = sumE('asset');
    const dailyExp = sumE('expense');
    const cogsTotal = Object.values(byProduct).reduce((s, r) => s + r.cogs, 0);
    const grossProfit = salesCash - cogsTotal;
    const netProfit = grossProfit - dailyExp;

    // বিনিয়োগ ও সমান অংশ
    const invOwner = sumE('investment', 'owner');
    const invPartner = sumE('investment', 'partner');
    const invTotal = invOwner + invPartner;
    const half = invTotal / 2;
    const diff = invOwner - half;
    const partnerLine = Math.abs(diff) < 0.5
      ? 'দুজনের বিনিয়োগ সমান আছে।'
      : diff > 0
        ? 'সবুজ আনাসকে দিবে ৳ ' + Math.round(diff).toLocaleString('en-BD')
        : 'আনাস সবুজকে দিবে ৳ ' + Math.round(-diff).toLocaleString('en-BD');

    // ব্যবসার নগদ টাকা = বিনিয়োগ + বিক্রয় − পণ্য কেনা − সম্পদ − দৈনন্দিন খরচ
    const cash = invTotal + salesCash - purchasesTotal - assetsTotal - dailyExp;

    // অবিক্রিত মালের মূল্য = বর্তমান স্টক × প্রতি একক খরচ (কেনার এন্ট্রি থেকে)
    const toPoolQty = (qty, fromU, poolU) => {
      const q = Number(qty || 0);
      if (!q) return 0;
      if (poolU === 'kg' && fromU === 'g') return q / 1000;
      if (poolU === 'g' && fromU === 'kg') return q * 1000;
      return q;
    };
    const stockValByProd = {};
    products.forEach(p => {
      const id = String(p.id);
      const vars = p.product_variants || [];
      const pu = p.stock_unit || 'kg';
      if (p.shared_pool && vars.length) {
        const buys = entries.filter(e => e.entry_type === 'purchase' && String(e.product_id) === id);
        const amt = buys.reduce((s, e) => s + Number(e.amount || 0), 0);
        const qty = buys.reduce((s, e) => s + toPoolQty(e.qty, e.qty_unit || pu, pu), 0);
        let perUnit = 0;
        if (amt > 0 && qty > 0) perUnit = amt / qty;
        else {
          const pc = vars.map(v => Number(v.cost || 0) / unitsOf(v)).filter(x => x > 0);
          perUnit = pc.length ? pc.reduce((a, b) => a + b, 0) / pc.length : 0;
        }
        stockValByProd[id] = Number(p.base_stock || 0) * perUnit;
      } else if (vars.length) {
        stockValByProd[id] = vars.reduce((a, v) => a + Number(v.stock || 0) * Number(v.cost || 0), 0);
      } else {
        stockValByProd[id] = Number(p.stock || 0) * Number(p.cost || 0);
      }
    });
    const stockValue = Object.values(stockValByProd).reduce((a, b) => a + b, 0);
    const sellValByProd = {};
    products.forEach(p => { sellValByProd[String(p.id)] = sellValueOf(p); });
    const stockSellValue = stockSellNow;

    // পণ্য তালিকায় কোনটা দেখাবে: হাতে স্টক আছে, অথবা আগে বিক্রি হয়েছে, এবং ম্যানুয়ালি ডিলিট না করা
    const round3 = v => Math.round(Number(v || 0) * 1000) / 1000;
    // কত পরিমাণ বিক্রি হয়েছে কিন্তু পুরো পরিশোধ হয়নি (ডিউ)
    const dueQtyOf = (id, isShared) => {
      let q = 0;
      // ডিউ = বিক্রির যে অংশের টাকা এখনো পাওয়া যায়নি (অর্ডারের বাকি অনুপাতে)
      orders.filter(o => o.status !== 'Cancelled').forEach(o => {
        const unpaid = 1 - orderRatio(o);
        if (unpaid <= 0) return;
        (o.order_items || []).forEach(oi => {
          if (String(oi.product_id) !== id) return;
          const prodRef = products.find(x => String(x.id) === id);
          const pvRef = (prodRef?.product_variants || []).find(v => String(v.id) === String(oi.variant_id));
          const unitAtSale = oi.variant_units != null ? Number(oi.variant_units) : (pvRef ? unitsOf(pvRef) : 1);
          q += Number(oi.qty || 0) * (isShared ? unitAtSale : 1) * unpaid;
        });
      });
      return q;
    };
    const reconRows = products.map(p => {
      const id = String(p.id);
      const pu = p.stock_unit || 'kg';
      const isShared = !!(p.shared_pool && (p.product_variants || []).length);
      const buys = entries.filter(e => e.entry_type === 'purchase' && String(e.product_id) === id);
      const kgBuys = buys.filter(e => (e.qty_unit || 'kg') !== 'pcs');
      const pcsBuys = buys.filter(e => (e.qty_unit || 'kg') === 'pcs');
      const unitMismatch = !isShared && kgBuys.length > 0;
      const bought = isShared
        ? buys.reduce((s, e) => s + toPoolQty(e.qty, e.qty_unit || pu, pu), 0)
        : unitMismatch
          ? kgBuys.reduce((s, e) => s + Number(e.qty || 0), 0)
          : pcsBuys.reduce((s, e) => s + Number(e.qty || 0), 0);
      const r = byProduct[id] || {};
      const sold = isShared ? Number(r.soldUnits || 0) : Number(r.pieces || 0);
      const stock = isShared
        ? Number(p.base_stock || 0)
        : (p.product_variants || []).length
          ? (p.product_variants || []).reduce((a, v) => a + Number(v.stock || 0), 0)
          : Number(p.stock || 0);
      const diff = unitMismatch ? null : bought - sold - stock;
      const dueFlag = null;
      return { p, unit: isShared ? UNIT_BN[pu] : (unitMismatch ? UNIT_BN.kg : UNIT_BN.pcs), bought, sold, stock, diff, unitMismatch, due: dueQtyOf(id, isShared) };
    }).filter(x => x.bought > 0 || x.sold > 0 || x.stock > 0);
    const isShownInAccounts = p => {
      if (pAcc[String(p.id)]?.hidden) return false;
      const r = byProduct[String(p.id)] || { sold: 0, pieces: 0 };
      const ov = pAcc[String(p.id)] || {};
      const pieces = ov.pieces_override ?? r.pieces;
      const sold = ov.sold_override ?? r.sold;
      return Number(p.stock) > 0 || Number(pieces) > 0 || Number(sold) > 0;
    };

    const card = (label, value, color) => (
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderLeft:'5px solid ' + color,borderRadius:12,padding:15}}>
        <div style={{color:'#64748b',fontWeight:600,fontSize:13}}>{label}</div>
        <div style={{fontSize:20,fontWeight:800,color,marginTop:4}}>{value}</div>
      </div>
    );
    const line = (label, value, color, bold) => (
      <div style={{display:'flex',justifyContent:'space-between',padding:'8px 0',borderBottom:'1px dashed #e2e8f0',fontWeight:bold?800:500,color:color||'#1e293b'}}>
        <span>{label}</span><span>{value}</span>
      </div>
    );

    return (
      <div style={{background:'#f8fafc',padding:20,borderRadius:20}}>
        <h2 style={{marginTop:0}}>📊 ব্যবসার হিসাব</h2>
        <p style={{color:'#64748b',marginTop:-8}}>বিক্রি শুধু পেইড অর্ডারের। অর্ডার সংখ্যা সব অর্ডার ধরে হয়।</p>

        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(190px, 1fr))',gap:15,marginBottom:20}}>
          {card('মোট অর্ডার', orders.length + ' টি', '#0f172a')}
          {card('বিক্রয় (পেইড)', money(salesCash), '#059669')}
          {card('নেট প্রফিট', money(netProfit), netProfit >= 0 ? '#7c3aed' : '#dc2626')}
          {card('ব্যবসার নগদ টাকা', money(cash), '#0f766e')}
          {card('অবিক্রিত মালের মূল্য (বিক্রয় দরে)', money(stockSellValue), '#d97706')}
          {card('পেমেন্ট বাকি (DUE/পেয়েবল)', money(pendingRevenue), '#64748b')}
        </div>

        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(300px, 1fr))',gap:20}}>
          <div style={panel}>
            <h3 style={{marginTop:0}}>📈 বিক্রয় ও লাভ-লোকসান</h3>
            {line('বিক্রয় (পেইড)', money(salesCash), '#059669')}
            {line('বিক্রিত মালের ক্রয়মূল্য', '− ' + money(cogsTotal), '#dc2626')}
            {line('গ্রস প্রফিট', money(grossProfit), '#0284c7', true)}
            {line('দৈনন্দিন খরচ', '− ' + money(dailyExp), '#dc2626')}
            {line('নেট প্রফিট', money(netProfit), netProfit >= 0 ? '#7c3aed' : '#dc2626', true)}
            <p style={{fontSize:12,color:'#64748b',marginBottom:0}}>সম্পদ (মেশিন) ও পণ্য কেনার টাকা লাভ থেকে বাদ যায় না। বিক্রি হলে শুধু বিক্রিত মালের ক্রয়মূল্য লাভ থেকে বাদ যায়।</p>
          </div>

          <div style={panel}>
            <h3 style={{marginTop:0}}>🏦 ব্যবসার নগদ টাকা</h3>
            {line('বিনিয়োগ (পার্টনারের টাকা)', '+ ' + money(invTotal), '#2563eb')}
            {line('বিক্রয় (নগদ পেইড)', '+ ' + money(salesCash), '#059669')}
            {line('পণ্য কেনা (কাঁচামাল)', '− ' + money(purchasesTotal), '#d97706')}
            {line('সম্পদ কেনা (মেশিন/সরঞ্জাম)', '− ' + money(assetsTotal), '#7c3aed')}
            {line('দৈনন্দিন খরচ', '− ' + money(dailyExp), '#dc2626')}
            {line('বর্তমান নগদ টাকা', money(cash), '#0f766e', true)}
            <p style={{fontSize:12,color:'#64748b',marginBottom:0}}>অবিক্রিত মাল {money(stockSellValue)} এবং সম্পদ {money(assetsTotal)} আলাদাভাবে আছে।</p>
          </div>
        </div>

        <div style={panel}>
          <h3 style={{marginTop:0}}>🥭 প্রতিটি পণ্যের আলাদা বিস্তারিত লাভ-লোকসান</h3>
          <div style={{background:'#fffbeb',border:'1px solid #fde68a',borderRadius:10,padding:'10px 14px',fontSize:13,color:'#78350f',marginBottom:10,lineHeight:1.7}}>
            <b>গুরুত্বপূর্ণ:</b> এই হিসাবটি সম্পূর্ণ আলাদা একটি স্বতন্ত্র হিসাব। এখানের সংখ্যাগুলো উপরের মোট হিসাবের (নগদ টাকা, নেট প্রফিট ইত্যাদি) সাথে যোগ হবে না। এখানে শুধু দেখা যাবে প্রতিটি পণ্যের জন্য কত টাকা খরচ হয়েছে, কত পিস বিক্রি হয়েছে, কত টাকা লাভ বা লোকসান হয়েছে, এবং বর্তমানে স্টকে কতটুকু আছে। প্রতিটি পণ্যকে আলাদাভাবে বোঝার জন্য এই টেবিল।
          </div>
          <p style={{fontSize:13,color:'#64748b',marginTop:-6}}>বিক্রি শুরু না হলে প্রফিট দেখাবে না। এডিট চাপলে ঘর বদলানো যাবে। ঘর ফাঁকা রাখলে হিসাব নিজে থেকে আসবে।</p>
          <div style={{overflowX:'auto'}}>
            <table style={{width:'100%',borderCollapse:'collapse',fontSize:14}}>
              <thead>
                <tr style={{background:'#f1f5f9',textAlign:'left'}}>
                  <th style={{padding:10}}>পণ্য</th>
                  <th style={{padding:10}}>মোট খরচ (কেনা)</th>
                  <th style={{padding:10}}>বিক্রি (পিস/কেজি/গ্রাম)</th>
                  <th style={{padding:10}}>বিক্রি (টাকা)</th>
                  <th style={{padding:10}}>প্রফিট</th>
                  <th style={{padding:10}}>লোকসান</th>
                  <th style={{padding:10}}>বর্তমান স্টক</th>
                  <th style={{padding:10}}></th>
                </tr>
              </thead>
              <tbody>
                {products.filter(isShownInAccounts).map(p => {
                  const r = byProduct[String(p.id)] || { sold: 0, cogs: 0, pieces: 0, spent: 0 };
                  const ov = pAcc[String(p.id)] || {};
                  const pick = (o, a) => (o === null || o === undefined ? a : Number(o));
                  const auto = { spent: r.spent, pieces: r.pieces, sold: r.sold, profit: r.sold - r.cogs };
                  const spent = pick(ov.spent_override, auto.spent);
                  const pieces = pick(ov.pieces_override, auto.pieces);
                  const sold = pick(ov.sold_override, auto.sold);
                  const profit = pick(ov.profit_override, auto.profit);
                  const started = pieces > 0 || sold > 0;
                  const loss = Math.max(0, -profit); // শুধু বিক্রি হওয়া মালে প্রকৃত ক্ষতি; অবিক্রিত মালের খরচ লোকসান নয়
                  const hasVars = (p.product_variants || []).length > 0;
                  const isEd = rowEdit?.id === p.id;
                  const inp = (k, autoVal, w = 100) => (
                    <input type="number" step="0.01" placeholder={String(Math.round(Number(autoVal) * 100) / 100)}
                      value={rowEdit[k]} onChange={e=>setRowEdit({...rowEdit, [k]: e.target.value})}
                      style={{...inputStyle, width: w, padding: 6}}/>
                  );
                  return (
                    <tr key={p.id} style={{borderBottom:'1px solid #e2e8f0',verticalAlign:'top'}}>
                      <td style={{padding:10,fontWeight:700}}>{p.name}</td>
                      <td style={{padding:10,color:'#dc2626'}}>{isEd ? inp('spent', auto.spent) : money(spent)}</td>
                      <td style={{padding:10}}>{isEd ? inp('pieces', auto.pieces, 80) : (p.shared_pool ? `${Math.round(Number(r.soldUnits || 0) * 1000) / 1000} ${UNIT_BN[p.stock_unit || 'kg']}` : `${pieces} ${UNIT_BN.pcs}`)}</td>
                      <td style={{padding:10,color:'#059669'}}>{isEd ? inp('sold', auto.sold) : money(sold)}</td>
                      <td style={{padding:10,color:'#0284c7',fontWeight:700}}>{isEd ? inp('profit', auto.profit) : (started ? money(profit) : <span style={{color:'#94a3b8',fontWeight:500}}>বিক্রি শুরু হয়নি</span>)}</td>
                      <td style={{padding:10,color:loss>0?'#dc2626':'#64748b',fontWeight:700}}>{started ? money(loss) : '—'}</td>
                      <td style={{padding:10}}>
                        {isEd && (!hasVars || p.shared_pool) ? inp('stock', p.stock, 80) : (<>{p.shared_pool ? `${p.stock} ${UNIT_BN[p.stock_unit || 'kg']}` : p.stock}<div style={{fontSize:11,color:'#64748b'}}>বিক্রয় মূল্য ৳ {money(sellValByProd[String(p.id)] || 0)}</div></>)}
                        {hasVars && !p.shared_pool && <div style={{fontSize:11,color:'#64748b'}}>ভ্যারিয়েন্ট থেকে</div>}
                        {p.shared_pool && <div style={{fontSize:11,color:'#64748b'}}>স্টক পুল ({UNIT_BN[p.stock_unit || 'kg']})</div>}
                      </td>
                      <td style={{padding:10}}>
                        {isEd ? (
                          <div style={{display:'flex',gap:6}}>
                            <button onClick={saveRow} style={{...btn('#059669'),padding:'4px 10px'}}>সেভ</button>
                            <button onClick={()=>setRowEdit(null)} style={{...btn('#64748b'),padding:'4px 10px'}}>বাতিল</button>
                          </div>
                        ) : (
                          <div style={{display:'flex',gap:6}}>
                            <button onClick={()=>startRowEdit(p, { spent: ov.spent_override, pieces: ov.pieces_override, sold: ov.sold_override, profit: ov.profit_override, stock: p.stock })} style={{...btn('#0284c7'),padding:'4px 10px'}}>এডিট</button>
                            <button onClick={()=>{ if (confirm('এই পণ্যটি হিসাব থেকে সরাতে চান? দোকানে পণ্যটি থাকবে।')) setAccHidden(p, true); }} style={{...btn('#dc2626'),padding:'4px 10px'}}>ডিলিট</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div style={{background:'#ffffff',border:'1px solid #e2e8f0',borderRadius:14,padding:20,marginBottom:20}}>
          <h3 style={{marginTop:0}}>🧾 স্টক মিলিয়ে দেখা (কেনা − বিক্রি − স্টক = ০ হওয়া উচিত)</h3>
          <p style={{fontSize:13,color:'#64748b',marginTop:-6}}>কেনার এন্ট্রি, বিক্রির অর্ডার ও বর্তমান স্টক মিলিয়ে দেখা হয়। যেখানে সংখ্যা ০ নয়, সেখানে এন্ট্রি বা অর্ডারে ভুল বা বাদ পড়া থাকতে পারে।</p>
          <div style={{overflowX:'auto'}}>
            <table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}>
              <thead><tr style={{background:'#f8fafc'}}>
                <th style={{textAlign:'left',padding:8}}>পণ্য</th>
                <th style={{textAlign:'right',padding:8}}>কেনা</th>
                <th style={{textAlign:'right',padding:8}}>বিক্রি</th>
                <th style={{textAlign:'right',padding:8}}>ডিউ (বাকি বিক্রি)</th>
                <th style={{textAlign:'right',padding:8}}>বর্তমান স্টক</th>
                <th style={{textAlign:'right',padding:8}}>মিল</th>
              </tr></thead>
              <tbody>{reconRows.map(x => (
                <tr key={x.p.id} style={{borderTop:'1px solid #e2e8f0'}}>
                  <td style={{padding:8}}>{x.p.name}</td>
                  <td style={{padding:8,textAlign:'right'}}>{round3(x.bought)} {x.unit}</td>
                  <td style={{padding:8,textAlign:'right'}}>{round3(x.sold)} {x.unit}</td>
                  <td style={{padding:8,textAlign:'right'}}>{round3(x.due)} {x.unit}</td>
                  <td style={{padding:8,textAlign:'right'}}>{round3(x.stock)} {x.unit}</td>
                  <td style={{padding:8,textAlign:'right',fontWeight:700,color: x.diff === null ? '#b45309' : Math.abs(x.diff) < 0.001 ? '#059669' : '#dc2626'}}>
                    {x.diff === null ? 'কেজি থেকে পিসে রূপান্তর দরকার' : Math.abs(x.diff) < 0.001 ? '✓ মিলেছে' : `⚠ ${round3(x.diff)} ${x.unit} গরমিল`}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
          {products.some(p => pAcc[String(p.id)]?.hidden) && (
            <div style={{background:'#fff',border:'1px dashed #94a3b8',borderRadius:12,padding:15,marginTop:12}}>
              <b>হিসাব থেকে সরানো পণ্য:</b>
              <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:8}}>
                {products.filter(p => pAcc[String(p.id)]?.hidden).map(p => (
                  <span key={p.id} style={{background:'#f1f5f9',padding:'6px 10px',borderRadius:8,display:'flex',gap:8,alignItems:'center'}}>
                    {p.name}
                    <button onClick={()=>setAccHidden(p, false)} style={{...btn('#059669'),padding:'3px 8px',fontSize:12}}>ফিরিয়ে আনুন</button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div style={{...panel, borderLeft:'5px solid #2563eb'}}>
          <h3 style={{marginTop:0}}>💰 বিনিয়োগ ও পার্টনার হিসাব</h3>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(180px, 1fr))',gap:12,marginBottom:15}}>
            {card('আনাসের বিনিয়োগ', money(invOwner), '#2563eb')}
            {card('সবুজের বিনিয়োগ', money(invPartner), '#7c3aed')}
            {card('প্রতিজনের সমান অংশ', money(half), '#0f766e')}
          </div>
          <div style={{padding:15,borderRadius:12,background:'#fef9c3',border:'1px solid #facc15',fontWeight:700,fontSize:16}}>
            হিসাব: {partnerLine}
          </div>
          <p style={{fontSize:13,color:'#64748b'}}>শুধু পার্টনারের নগদ টাকা (বিনিয়োগ) ধরে সমান অংশ হিসাব হয়। মেশিন বা মাল কেনার খরচ এখানে ধরা হয় না।</p>
        </div>

        <div style={{...panel, borderLeft:'5px solid #7c3aed'}}>
          <h3 style={{marginTop:0}}>🏭 সম্পদ (মেশিন ও সরঞ্জাম)</h3>
          <p style={{fontSize:13,color:'#64748b',marginTop:-6}}>এগুলো ব্যবসার মূল টাকা থেকে বের হয়, কিন্তু লাভ থেকে বাদ যায় না। মোট সম্পদ: <b>{money(assetsTotal)}</b></p>
          {entries.filter(e => e.entry_type === 'asset').length === 0
            ? <p style={{color:'#64748b'}}>এখনো কোনো সম্পদ যোগ হয়নি।</p>
            : <ul style={{paddingLeft:18,margin:0}}>
                {entries.filter(e => e.entry_type === 'asset').map(e => (
                  <li key={e.id} style={{marginBottom:6}}>{e.entry_date} — {e.note || 'সম্পদ'} — <b>{money(e.amount)}</b></li>
                ))}
              </ul>
          }
        </div>

        <div style={panel}>
          <h3 style={{marginTop:0}}>➕ নতুন হিসাব যোগ করুন</h3>
          <form onSubmit={addEntry} style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(180px, 1fr))',gap:12}}>
            <select style={inputStyle} value={entryForm.type} onChange={e=>setEntryForm({...entryForm, type:e.target.value})}>
              {TYPES.map(x => <option key={x.v} value={x.v}>{x.l}</option>)}
            </select>
            {entryForm.type === 'purchase' && (
              <select style={inputStyle} required value={entryForm.product_id} onChange={e=>setEntryForm({...entryForm, product_id:e.target.value})}>
                <option value="">পণ্য বাছুন</option>
                {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            )}
            {entryForm.type === 'investment' && (
              <select style={inputStyle} value={entryForm.partner} onChange={e=>setEntryForm({...entryForm, partner:e.target.value})}>
                <option value="owner">আনাস</option>
                <option value="partner">সবুজ</option>
              </select>
            )}
            <input style={inputStyle} required type="number" min="0" step="0.01" placeholder="টাকার পরিমাণ" value={entryForm.amount} onChange={e=>setEntryForm({...entryForm, amount:e.target.value})}/>
            {entryForm.type === 'purchase' && (
              <div style={{display:'flex',gap:6}}>
                  <input style={{...inputStyle,flex:'1 1 0'}} type="number" min="0" step="any" placeholder="পরিমাণ (ঐচ্ছিক)" value={entryForm.qty} onChange={e=>setEntryForm({...entryForm, qty:e.target.value})}/>
                  <select style={{...inputStyle,flex:'0 0 110px'}} value={entryForm.qty_unit} onChange={e=>setEntryForm({...entryForm, qty_unit:e.target.value})}>
                    <option value="kg">কেজি</option>
                    <option value="g">গ্রাম</option>
                    <option value="pcs">পিস</option>
                  </select>
                
                </div>
            )}
            <input style={inputStyle} placeholder="কী বাবদ (নোট)" value={entryForm.note} onChange={e=>setEntryForm({...entryForm, note:e.target.value})}/>
            <input style={inputStyle} type="date" value={entryForm.entry_date} onChange={e=>setEntryForm({...entryForm, entry_date:e.target.value})}/>
            <button style={btn('#059669')} disabled={busy}>হিসাবে যোগ করুন</button>
          </form>
        </div>

        <div style={panel}>
          <h3 style={{marginTop:0}}>📋 সব হিসাবের তালিকা</h3>
          <div style={{overflowX:'auto'}}>
            <table style={{width:'100%',borderCollapse:'collapse',fontSize:14}}>
              <thead>
                <tr style={{background:'#f1f5f9',textAlign:'left'}}>
                  <th style={{padding:10}}>তারিখ</th>
                  <th style={{padding:10}}>ধরন</th>
                  <th style={{padding:10}}>বিবরণ</th>
                  <th style={{padding:10}}>টাকা</th>
                  <th style={{padding:10}}></th>
                </tr>
              </thead>
              <tbody>
                {entries.map(en => {
                  if (entryEdit?.id === en.id) {
                    const f = entryEdit;
                    return (
                      <tr key={en.id} style={{borderBottom:'1px solid #e2e8f0',verticalAlign:'top',background:'#fffbeb'}}>
                        <td style={{padding:8}}><input style={{...inputStyle,padding:6}} type="date" value={f.entry_date} onChange={e=>setEntryEdit({...f, entry_date:e.target.value})}/></td>
                        <td style={{padding:8}}>
                          <select style={{...inputStyle,padding:6,marginBottom:6}} value={f.entry_type} onChange={e=>setEntryEdit({...f, entry_type:e.target.value})}>
                            {TYPES.map(x => <option key={x.v} value={x.v}>{x.l}</option>)}
                          </select>
                          {f.entry_type === 'purchase' && (
                            <select style={{...inputStyle,padding:6}} value={f.product_id} onChange={e=>setEntryEdit({...f, product_id:e.target.value})}>
                              <option value="">পণ্য বাছুন</option>
                              {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                          )}
                          {f.entry_type === 'investment' && (
                            <select style={{...inputStyle,padding:6}} value={f.partner} onChange={e=>setEntryEdit({...f, partner:e.target.value})}>
                              <option value="owner">আনাস</option>
                              <option value="partner">সবুজ</option>
                            </select>
                          )}
                        </td>
                        <td style={{padding:8}}>
                          <input style={{...inputStyle,padding:6,marginBottom:6}} placeholder="কী বাবদ" value={f.note} onChange={e=>setEntryEdit({...f, note:e.target.value})}/>
                          {f.entry_type === 'purchase' && (
                            <div style={{display:'flex',gap:4}}>
                              <input style={{...inputStyle,padding:6,flex:'1 1 0'}} type="number" step="any" placeholder="পরিমাণ" value={f.qty} onChange={e=>setEntryEdit({...f, qty:e.target.value})}/>
                              <select style={{...inputStyle,padding:6,flex:'0 0 90px'}} value={f.qty_unit || 'kg'} onChange={e=>setEntryEdit({...f, qty_unit:e.target.value})}>
                                <option value="kg">কেজি</option>
                                <option value="g">গ্রাম</option>
                                <option value="pcs">পিস</option>
                              </select>
                            </div>
                          )}
                        </td>
                        <td style={{padding:8}}><input style={{...inputStyle,padding:6,width:110}} type="number" min="0" step="0.01" value={f.amount} onChange={e=>setEntryEdit({...f, amount:e.target.value})}/></td>
                        <td style={{padding:8}}>
                          <div style={{display:'flex',gap:6}}>
                            <button onClick={saveEntryEdit} style={{...btn('#059669'),padding:'4px 10px'}}>সেভ</button>
                            <button onClick={()=>setEntryEdit(null)} style={{...btn('#64748b'),padding:'4px 10px'}}>বাতিল</button>
                          </div>
                        </td>
                      </tr>
                    );
                  }
                  const prod = products.find(p => String(p.id) === String(en.product_id));
                  const ty = typeOf(en.entry_type);
                  const what = en.entry_type === 'purchase' ? (prod?.name || 'পণ্য') : '';
                  const who = en.entry_type === 'investment' ? whoOf(en.partner) : '';
                  const label = ty.l.replace(/^\S+\s/, '');
                  return (
                    <tr key={en.id} style={{borderBottom:'1px solid #e2e8f0',background:ty.bg}}>
                      <td style={{padding:10}}>{en.entry_date}</td>
                      <td style={{padding:10,color:ty.c,fontWeight:700}}>{label}{who ? ' (' + who + ')' : ''}</td>
                      <td style={{padding:10}}>{[what, en.qty ? en.qty + ' ' + ({kg:'কেজি', g:'গ্রাম', pcs:'পিস'}[en.qty_unit || 'kg'] || 'কেজি') : '', en.note].filter(Boolean).join(' — ')}</td>
                      <td style={{padding:10,fontWeight:700}}>{money(en.amount)}</td>
                      <td style={{padding:10}}>
                        <div style={{display:'flex',gap:6}}>
                          <button onClick={()=>startEntryEdit(en)} style={{...btn('#0284c7'),padding:'4px 10px'}}>এডিট</button>
                          <button onClick={()=>deleteEntry(en.id)} style={{...btn('#dc2626'),padding:'4px 10px'}}>ডিলিট</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {entries.length === 0 && <p style={{color:'#64748b'}}>এখনো কোনো হিসাব যোগ হয়নি।</p>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{fontFamily:"Inter,Arial,sans-serif",background:'#f8fafc',minHeight:'100vh',color:'#1e293b',display:'flex',flexDirection:'column',justifyContent:'space-between'}}>
      <div>
        <nav style={{background:'#0f172a',color:'#fff',padding:'15px 30px',display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:10,boxShadow:'0 2px 10px rgba(0,0,0,0.1)'}}>
          <div onClick={()=>goTab('shop')} style={{cursor:'pointer',fontSize:24,fontWeight:900,color:'#38bdf8',display:'flex',alignItems:'center',gap:10}}>
            {settings.logo && <img src={settings.logo} alt="Logo" style={{height:35,width:35,borderRadius:'50%',objectFit:'cover'}}/>}

            Friends Bazaar
          </div>
          <div style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap'}}>
            <button style={btn(tab==='shop'?'#38bdf8':'#334155')} onClick={()=>goTab('shop')}>{custNav ? '🛍️ Shop' : '🛍️ শপ'}</button>
            <button style={btn(tab==='cart'?'#38bdf8':'#334155')} onClick={()=>goTab('cart')}>{custNav ? '🛒 Cart (' : '🛒 কার্ট ('}{cart.reduce((a,b)=>a+b.qty,0)})</button>
            <button style={btn(tab==='account'?'#38bdf8':'#334155')} onClick={()=>goTab('account')}>{session ? (custNav ? '👤 My account' : '👤 আমার অ্যাকাউন্ট') : (custNav ? '👤 Login' : '👤 লগইন')}</button>
            
            {isAdmin && (
              <button style={btn(tab==='accounts'?'#38bdf8':'#334155')} onClick={()=>goTab('accounts')}>📊 হিসাব</button>
            )}
            {(isAdmin || adminLink) && (
              <button style={btn(tab==='admin'?'#e11d48':'#334155')} onClick={()=>goTab('admin')}>⚙️ অ্যাডমিন</button>
            )}
          </div>
        </nav>

        {recovery && (
          <div style={{...panel, maxWidth:520, margin:'20px auto', borderLeft:'5px solid #d97706'}}>
            <h3 style={{marginTop:0}}>🔑 নতুন পাসওয়ার্ড সেট করুন</h3>
            <form onSubmit={changePassword} style={{display:'flex',flexDirection:'column',gap:12}}>
              <div style={{display:'flex',gap:8}}>
                <input style={{...inputStyle,flex:1}} type={showPw ? 'text' : 'password'} required minLength={8} placeholder="নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)" value={newPw} onChange={e=>setNewPw(e.target.value)}/>
                <button type="button" onClick={()=>setShowPw(!showPw)} style={btn('#64748b')}>{showPw ? '🙈' : '👁'}</button>
              </div>
              <input style={inputStyle} type={showPw ? 'text' : 'password'} required placeholder="নতুন পাসওয়ার্ড আবার লিখুন" value={newPw2} onChange={e=>setNewPw2(e.target.value)}/>
              <button style={btn('#d97706')} disabled={busy}>পাসওয়ার্ড সেভ করুন</button>
            </form>
          </div>
        )}

        {notice && <div onClick={()=>setNotice('')} style={{background:'#38bdf8',color:'#0f172a',padding:12,textAlign:'center',cursor:'pointer',fontWeight:600}}>{notice} ✕</div>}
        
        <main className="fb-wrap" style={{width:'100%',maxWidth:'100%',boxSizing:'border-box',margin:'20px 0',padding:'0 14px'}}>
          <style>{`.fb-wrap table{width:100%;table-layout:auto;border-collapse:collapse}.fb-wrap th,.fb-wrap td{padding:8px 6px !important;font-size:13px;vertical-align:middle;white-space:normal;overflow-wrap:anywhere}.fb-wrap td > div{min-height:0}.fb-wrap input,.fb-wrap select,.fb-wrap textarea{min-width:0;max-width:100%}.fb-wrap td input[type=number]{width:90px}.fb-wrap td select{max-width:170px}`}</style>
          {tab==='shop' && (
            <div>
              <section style={{backgroundImage:`linear-gradient(#0f172acc,#1e293bcc),url("${settings.banner}")`,backgroundSize:'cover',backgroundPosition:'center',padding:'80px 20px',borderRadius:20,textAlign:'center',color:'#fff',marginBottom:40,boxShadow:'0 10px 25px rgba(0,0,0,0.1)'}}>
                <h1 style={{fontSize:42,color:'#38bdf8',marginBottom:15}}>Welcome to Friends Bazaar</h1>
                <p style={{fontSize:18,maxWidth:700,margin:'0 auto',lineHeight:1.6}}>{enUnits(settings.owner.description)}</p>
              </section>
              
              <div style={{maxWidth:560,margin:'0 auto 25px',display:'flex',gap:8,alignItems:'center'}}>
          <input value={shopSearch} onChange={e=>setShopSearch(e.target.value)} placeholder="Search products by name..." style={{...inputStyle,flex:1}}/>
          {shopSearch && <button onClick={()=>setShopSearch('')} style={btn('#64748b')}>Clear</button>}
        </div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill, minmax(280px, 1fr))',gap:25}}>
                {shopList.map(p=>(
                  <div key={p.id} style={{background:'#fff',borderRadius:16,overflow:'hidden',boxShadow:'0 4px 20px rgba(0,0,0,0.04)',display:'flex',flexDirection:'column',border:'1px solid #e2e8f0',transition:'transform 0.2s'}}>
                    <div onClick={()=>openProduct(p)} style={{cursor:'pointer',height:220,background:'#f1f5f9',position:'relative'}}>
                      <img src={p.product_variants?.[0]?.image_url || p.image_url || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=500&q=80'} alt={p.name} style={{width:'100%',height:'100%',objectFit:'cover'}}/>
                      <span style={{position:'absolute',top:12,right:12,background:p.stock>0?'#059669':'#dc2626',color:'#fff',padding:'4px 10px',borderRadius:20,fontSize:12,fontWeight:700}}>
                        {p.stock>0 ? `Stock: ${p.stock}${p.shared_pool ? ' ' + ({kg:'kg',g:'g',pcs:'pcs'}[p.stock_unit || 'kg']) : ''}` : 'Out of stock'}
                      </span>
                    </div>
                    <div style={{padding:20,flex:1,display:'flex',flexDirection:'column',justifyContent:'space-between'}}>
                      <div>
                        <h3 onClick={()=>openProduct(p)} style={{cursor:'pointer',fontSize:18,marginBottom:8,color:'#0f172a'}}>{enUnits(p.name)}</h3>
                        <strong style={{color:'#059669',fontSize:22}}>{p.product_variants?.length ? 'From ' : ''}{shopMoney(p.price)}</strong>
                      </div>
                      <div style={{display:'flex',gap:10,marginTop:20}}>
                        <button style={{...btn('#0284c7'),flex:1}} disabled={p.stock<1} onClick={()=>p.product_variants?.length?openProduct(p):addToCart(p)}>Add to cart</button>
                        <button style={{...btn('#059669'),flex:1}} disabled={p.stock<1} onClick={()=>{ if (p.product_variants?.length) openProduct(p); else { addToCart(p); goTab('cart'); } }}>Order now</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {selectedProduct && (
                <div style={{position:'fixed',top:0,left:0,right:0,bottom:0,background:'rgba(0,0,0,0.75)',display:'flex',justifyContent:'center',alignItems:'center',zIndex:3000,padding:20}}>
                  <div style={{background:'#fff',padding:30,borderRadius:20,maxWidth:750,width:'100%',maxHeight:'90vh',overflowY:'auto',position:'relative'}}>
                    <button onClick={()=>setSelectedProduct(null)} style={{position:'absolute',top:15,right:15,background:'#ef4444',color:'#fff',border:0,borderRadius:'50%',width:32,height:32,cursor:'pointer',fontWeight:700}}>✕</button>
                    <h2 style={{fontSize:24,marginBottom:5}}>{enUnits(selectedProduct.name)}{selVarObj ? ' (' + enUnits(selVarObj.label) + ')' : ''}</h2>
                    <strong style={{color:'#059669',fontSize:26}}>{shopMoney(modalPrice)}</strong>
                    <p style={{fontSize:14,color:modalStock>0?'#059669':'#dc2626',fontWeight:600,marginTop:5}}>
                      {modalStock>0 ? `Available: ${modalStock} ${selVarObj ? (selectedProduct?.shared_pool ? 'packs' : 'pcs') : (selectedProduct?.shared_pool ? ({kg:'kg',g:'g',pcs:'pcs'}[selectedProduct.stock_unit || 'kg']) : 'pcs')}` : 'Out of stock'}
                    </p>

                    {selectedProduct.product_variants?.length > 0 && (
                      <div style={{marginTop:15}}>
                        <div style={{fontWeight:700,marginBottom:4}}>Choose size / weight</div>
                        <div style={{fontSize:13,color:'#64748b',marginBottom:10}}>Click a size to show its photo, name and price above. Your selection goes to the cart.</div>
                        <div style={{display:'flex',gap:12,overflowX:'auto',paddingBottom:6}}>
                          {selectedProduct.product_variants.map(v=>{
                            const out = Number(v.stock) < 1;
                            const on = selVariant === v.id;
                            return (
                              <button key={v.id} type="button" disabled={out} onClick={()=>pickVariant(v)}
                                style={{flex:'0 0 auto',display:'flex',flexDirection:'column',alignItems:'center',gap:6,padding:8,width:130,borderRadius:14,background:on?'#e0f2fe':'#fff',border:on?'2px solid #0284c7':'1px solid #cbd5e1',cursor:out?'not-allowed':'pointer',opacity:out?0.5:1,boxShadow:on?'0 4px 12px rgba(2,132,199,0.25)':'none'}}>
                                {v.image_url
                                  ? <img src={v.image_url} alt={enUnits(v.label)} style={{width:110,height:110,objectFit:'cover',borderRadius:10}}/>
                                  : <div style={{width:110,height:110,borderRadius:10,background:'#f1f5f9',display:'flex',alignItems:'center',justifyContent:'center',color:'#94a3b8',fontSize:12}}>No photo</div>}
                                <b style={{fontSize:15}}>{enUnits(v.label)}</b>
                                <span style={{color:'#059669',fontWeight:700}}>{shopMoney(v.price)}</span>
                                {on && <span style={{fontSize:11,background:'#0284c7',color:'#fff',borderRadius:10,padding:'2px 8px'}}>Selected</span>}
                                {out && <small style={{color:'#dc2626'}}>Out of stock</small>}
                              </button>
                            );
                          })}
                        </div>
                        {selVarObj && (
                          <div style={{marginTop:12,padding:12,borderRadius:12,background:'#f8fafc',border:'1px solid #e2e8f0'}}>
                            <div style={{fontWeight:700,fontSize:17}}>{enUnits(selectedProduct.name)} — {enUnits(selVarObj.label)}</div>
                            <div style={{color:'#059669',fontWeight:700,fontSize:20,marginTop:4}}>{shopMoney(selVarObj.price)}</div>
                            <div style={{fontSize:13,color:Number(selVarObj.stock)>0?'#059669':'#dc2626',marginTop:2}}>
                              {Number(selVarObj.stock)>0 ? `In stock for this size: ${selVarObj.stock} ${selectedProduct?.shared_pool ? 'packs' : 'pcs'}` : 'This size is out of stock'}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div style={{textAlign:'center',margin:'20px 0',position:'relative'}}>
                      <img 
                        src={mainImg || selectedProduct.image_url} 
                        alt="" 
                        onClick={()=>setIsZoomed(true)} 
                        style={{maxHeight:280,width:'100%',objectFit:'contain',borderRadius:10,cursor:'zoom-in',border:'1px solid #e2e8f0'}}
                        title="Click to zoom"
                      />
                      <p style={{fontSize:12,color:'#64748b',marginTop:5}}>Click the photo to enlarge</p>
                      
                      {selectedProduct.images?.length > 1 && (
                        <div style={{display:'flex',gap:8,justifyContent:'center',marginTop:12,overflowX:'auto',paddingBottom:5}}>
                          {selectedProduct.images.map((img, idx)=>(
                            <img key={idx} src={img} alt="" onClick={()=>setMainImg(img)} style={{width:60,height:60,objectFit:'cover',borderRadius:8,border:mainImg===img?'2px solid #0284c7':'2px solid #cbd5e1',cursor:'pointer'}}/>
                          ))}
                        </div>
                      )}
                    </div>

                    <div style={{display:'flex',flexDirection:'column',gap:12,background:'#f8fafc',padding:15,borderRadius:12,marginTop:15}}>
                      <div><b>Description:</b><PointList text={selVarObj?.description || selectedProduct.description} empty="No description provided." color="#0284c7" /></div>
                      <div><b>Benefits:</b><PointList text={selVarObj?.benefits || selectedProduct.benefits} color="#059669" /></div>
                      <div><b>Warnings / notes:</b><PointList text={selVarObj?.drawbacks || selectedProduct.drawbacks} color="#d97706" /></div>
                    </div>

                    <button style={{...btn('#0284c7'),width:'100%',marginTop:20,padding:14,fontSize:16}} disabled={modalStock<1} onClick={()=>{addToCart(selectedProduct, selVarObj); setSelectedProduct(null); setNotice('🛒 Added to cart. You can add more items and order together.');}}>
                      🛒 Add to cart
                    </button>
                    <button style={{...btn('#059669'),width:'100%',marginTop:10,padding:14,fontSize:16}} disabled={modalStock<1} onClick={()=>{addToCart(selectedProduct, selVarObj);setSelectedProduct(null);goTab('cart');}}>
                      🛒 Buy now
                    </button>
                  </div>
                </div>
              )}

              {/* ইমেজ জুম মোড */}
              {isZoomed && selectedProduct && (
                <div onClick={()=>setIsZoomed(false)} style={{position:'fixed',top:0,left:0,right:0,bottom:0,background:'rgba(0,0,0,0.9)',display:'flex',justifyContent:'center',alignItems:'center',zIndex:4000,cursor:'zoom-out'}}>
                  <img src={mainImg || selectedProduct.image_url} alt="" style={{maxWidth:'95vw',maxHeight:'95vh',objectFit:'contain'}}/>
                </div>
              )}
            </div>
          )}

          {tab==='cart' && (
            <div style={{maxWidth:800,margin:'0 auto',...panel}}>
              <h2>🛒 Shopping Cart &amp; Checkout</h2>
              {lastOrder ? (
                <div style={{background:'#d1fae5',color:'#065f46',padding:20,borderRadius:12,marginBottom:20,border:'1px solid #34d399'}}>
                  <h3 style={{margin:'0 0 5px 0'}}>🎉 Thank you! Your order is confirmed.</h3>
                  <p style={{margin:'0 0 15px 0'}}>Order ID: <b>{lastOrder.order_code}</b></p>
                  <button style={btn('#0284c7')} onClick={()=>downloadInvoice(lastOrder)}>📥 Download / print invoice</button>
                </div>
              ) : null}

              {!cart.length ? (
                <div style={{textAlign:'center',padding:'40px 0'}}>
                  <p style={{fontSize:18,color:'#64748b'}}>Your cart is empty.</p>
                  <button style={{...btn('#0284c7'),marginTop:10}} onClick={()=>goTab('shop')}>Back to shop</button>
                </div>
              ) : (
                <div>
                  <div style={{marginBottom:20}}>
                    {cart.map(x=>(
                      <div key={x.vkey} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'12px 0',borderBottom:'1px solid #e2e8f0'}}>
                        <div>
                          <h4 style={{margin:0}}>{enUnits(x.name)}{x.variantLabel ? ' ('+x.variantLabel+')' : ''}</h4>
                          <span style={{fontSize:14,color:'#64748b'}}>{shopMoney(x.price)} × {x.qty}</span>
                        </div>
                        <div style={{display:'flex',alignItems:'center',gap:12}}>
                          <strong>{shopMoney(x.price * x.qty)}</strong>
                          <div style={{display:'flex',gap:5,alignItems:'center'}}>
                            <button onClick={()=>changeQty(x.vkey,-1)} style={{padding:'4px 10px',background:'#cbd5e1',border:0,borderRadius:6,cursor:'pointer',fontWeight:700}}>-</button>
                            <span>{x.qty}</span>
                            <button onClick={()=>changeQty(x.vkey,1)} style={{padding:'4px 10px',background:'#cbd5e1',border:0,borderRadius:6,cursor:'pointer',fontWeight:700}}>+</button>
                          </div>
                        </div>
                      </div>
                    ))}
                    <div style={{display:'flex',justifyContent:'space-between',fontSize:20,fontWeight:700,marginTop:20}}>
                      <span>Total payable:</span>
                      <span style={{color:'#059669'}}>{shopMoney(cartTotal)}</span>
                    </div>
                  </div>

                  {/* পেমেন্ট পদ্ধতি সিলেকশন */}
                  <div style={{background:'#f1f5f9',padding:20,borderRadius:12,marginBottom:20}}>
                    <h4 style={{margin:'0 0 10px 0',color:'#0f172a'}}>Select payment method:</h4>
                    <div style={{display:'flex',gap:20,marginBottom:15}}>
                      <label style={{display:'flex',alignItems:'center',gap:8,cursor:'pointer',fontWeight:600}}>
                        <input 
                          type="radio" 
                          name="paymentMethod" 
                          checked={checkout.paymentMethod === 'Cash on Delivery'} 
                          onChange={()=>setCheckout({...checkout, paymentMethod: 'Cash on Delivery'})}
                        /> ক্যাশ অন ডেলিভারি (Cash on Delivery)
                      </label>
                      <label style={{display:'flex',alignItems:'center',gap:8,cursor:'pointer',fontWeight:600}}>
                        <input 
                          type="radio" 
                          name="paymentMethod" 
                          checked={checkout.paymentMethod === 'bKash'} 
                          onChange={()=>setCheckout({...checkout, paymentMethod: 'bKash'})}
                        /> বিকাশ পেমেন্ট (bKash)
                      </label>
                      {isAdmin && (
                        <label style={{display:'flex',alignItems:'center',gap:8,cursor:'pointer',fontWeight:600}}>
                          <input
                            type="radio"
                            name="paymentMethod"
                            checked={checkout.paymentMethod === 'Hand Cash'}
                            onChange={()=>setCheckout({...checkout, paymentMethod: 'Hand Cash'})}
                          /> হ্যান্ড ক্যাশ (সরাসরি টাকা)
                        </label>
                      )}
                    </div>

                    {checkout.paymentMethod === 'bKash' && (
                      <div style={{background:'#fff',padding:15,borderRadius:8,border:'1px solid #cbd5e1'}}>
                        <p style={{margin:'0 0 5px 0'}}>First, send money to the number below:</p>
                        <p style={{margin:0,fontSize:16}}><b>{settings.payment.methodName}:</b> <span style={{color:'#0284c7',fontWeight:700}}>{settings.payment.accountNumber}</span></p>
                      </div>
                    )}
                  </div>

                  <form onSubmit={placeOrder} style={{display:'flex',flexDirection:'column',gap:15}}>
                    <input style={inputStyle} required placeholder="Full name" value={checkout.name} onChange={e=>setCheckout({...checkout,name:e.target.value})}/>
                    
                    {/* ফোন নম্বর (১১ ডিজিট নিশ্চিতকরণ) */}
                    <input 
                      style={inputStyle} 
                      
                      type="tel"
                      maxLength={11}
                      placeholder="Mobile number (optional, you can add later)" 
                      value={checkout.phone} 
                      onChange={e=>{
                        const val = e.target.value.replace(/\D/g, '');
                        if(val.length <= 11) setCheckout({...checkout, phone: val});
                      }}
                    />
                    
                    <input style={inputStyle} type="email" placeholder="Email (optional, to receive order updates)" value={checkout.email} onChange={e=>setCheckout({...checkout,email:e.target.value})}/>

                    <textarea style={{...inputStyle,height:80}} required placeholder="Full address (house, road, area, district)" value={checkout.address} onChange={e=>setCheckout({...checkout,address:e.target.value})}/>
                    
                    {/* বিকাশ সিলেক্ট করলে ট্রানজেকশন আইডি ফিল্ড দেখাবে */}
                    {checkout.paymentMethod === 'bKash' && (
                      <input style={inputStyle} required placeholder="bKash TrxID (transaction ID)" value={checkout.trxId} onChange={e=>setCheckout({...checkout,trxId:e.target.value})}/>
                    )}

                    <button style={btn('#e11d48')} disabled={busy}>Confirm order</button>
                  </form>
                </div>
              )}
            </div>
          )}

          {tab==='account' && (
            <div style={{maxWidth:800,margin:'0 auto'}}>
              {!session ? (
                <div style={{maxWidth:440,margin:'20px auto',...panel}}>
                  <div style={{display:'flex',gap:10,marginBottom:20}}>
                    <button type="button" onClick={()=>setAuthMode('login')} style={{...btn(authMode==='login'?'#0284c7':'#94a3b8'),flex:1}}>Login</button>
                    <button type="button" onClick={()=>setAuthMode('register')} style={{...btn(authMode==='register'?'#0284c7':'#94a3b8'),flex:1}}>New account</button>
                  </div>
                  {authMode==='login' ? (
                    <form onSubmit={customerLogin} style={{display:'flex',flexDirection:'column',gap:15}}>
                      <h2 style={{margin:0}}>👤 Customer login</h2>
                      <input style={inputStyle} type="email" required placeholder="Email address" value={authForm.email} onChange={e=>setAuthForm({...authForm,email:e.target.value})}/>
                      <input style={inputStyle} type="password" required placeholder="Password" value={authForm.password} onChange={e=>setAuthForm({...authForm,password:e.target.value})}/>
                      <button style={btn('#059669')} disabled={busy}>Log in</button>
                    </form>
                  ) : (
                    <form onSubmit={customerRegister} style={{display:'flex',flexDirection:'column',gap:15}}>
                      <h2 style={{margin:0}}>✨ Create an account</h2>
                      <input style={inputStyle} required placeholder="Full name" value={authForm.name} onChange={e=>setAuthForm({...authForm,name:e.target.value})}/>
                      <input style={inputStyle} required type="tel" maxLength={11} placeholder="Mobile number (11 digits)" value={authForm.phone} onChange={e=>{ const v=e.target.value.replace(/\D/g,''); if(v.length<=11) setAuthForm({...authForm,phone:v}); }}/>
                      <input style={inputStyle} type="email" required placeholder="Email address" value={authForm.email} onChange={e=>setAuthForm({...authForm,email:e.target.value})}/>
                      <input style={inputStyle} type="password" required minLength={6} placeholder="Password (at least 6 characters)" value={authForm.password} onChange={e=>setAuthForm({...authForm,password:e.target.value})}/>
                      <button style={btn('#059669')} disabled={busy}>Create account</button>
                    </form>
                  )}
                </div>
              ) : (
                <div>
                  <div style={panel}>
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:10}}>
                      <h2 style={{margin:0}}>👤 My account</h2>
                      <button style={btn('#ef4444')} onClick={logout}>{T('logout')}</button>
                    </div>
                    <p style={{color:'#64748b'}}>Email: <b>{session.user.email}</b></p>
                    <form onSubmit={saveProfile} style={{display:'flex',flexDirection:'column',gap:12}}>
                      <input style={inputStyle} placeholder="Your name" value={profileForm.name} onChange={e=>setProfileForm({...profileForm,name:e.target.value})}/>
                      <input style={inputStyle} type="tel" maxLength={11} placeholder="Mobile number" value={profileForm.phone} onChange={e=>{ const v=e.target.value.replace(/\D/g,''); if(v.length<=11) setProfileForm({...profileForm,phone:v}); }}/>
                      <textarea style={{...inputStyle,height:70}} placeholder="Delivery address (auto-filled on your next order)" value={profileForm.address} onChange={e=>setProfileForm({...profileForm,address:e.target.value})}/>
                      <button style={btn('#0284c7')} disabled={busy}>Save details</button>
                    </form>
                  </div>

                  <div style={panel}>
                    <h3 style={{marginTop:0}}>📦 My orders</h3>
                    {orders.filter(o=>o.user_id===session.user.id).length === 0 ? (
                      <p style={{color:'#64748b'}}>You have not placed any orders yet.</p>
                    ) : orders.filter(o=>o.user_id===session.user.id).map(o=>(
                      <div key={o.id} style={{border:'1px solid #e2e8f0',borderRadius:12,padding:15,marginBottom:12,background:o.status==='Cancelled'?'#fef2f2':'#f8fafc'}}>
                        <div style={{display:'flex',justifyContent:'space-between',flexWrap:'wrap',gap:8}}>
                          <b>{o.order_code}</b>
                          <span style={{fontWeight:700,color:o.status==='Cancelled'?'#dc2626':o.status==='Completed'?'#059669':'#d97706'}}>{o.status}</span>
                        </div>
                        <div style={{fontSize:13,color:'#64748b',margin:'4px 0'}}>{new Date(o.created_at).toLocaleString()}</div>
                        {(!o.phone || !/\d/.test(o.phone)) && (
                          <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',margin:'6px 0'}}>
                            <input style={{...inputStyle,width:200,padding:8}} type="tel" maxLength={11} placeholder="Add your mobile number" value={phoneDraft[o.id] || ''} onChange={e=>setPhoneDraft({...phoneDraft,[o.id]:e.target.value.replace(/\D/g,'')})}/>
                            <button type="button" onClick={()=>saveCustomerPhone(o)} style={{...btn('#0284c7'),padding:'8px 12px',fontSize:13}}>Save number</button>
                          </div>
                        )}
                        {(o.order_items||[]).map(item=>(
                          <div key={item.id} style={{fontSize:14}}>• {enUnits(item.product_name || item.products?.name || 'Product')} × {item.qty}</div>
                        ))}
                        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginTop:10,flexWrap:'wrap',gap:8}}>
                          <strong style={{color:'#059669'}}>Total: {shopMoney(o.total)}</strong>
                          <button onClick={()=>downloadInvoice(o)} style={{padding:'6px 12px',background:'#0284c7',color:'#fff',border:0,borderRadius:6,cursor:'pointer',fontWeight:600}}>📥 Invoice</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {orderEdit && (
          <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.6)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:5000,padding:15}}>
            <div style={{background:'#fff',borderRadius:16,padding:22,maxWidth:640,width:'100%',maxHeight:'92vh',overflowY:'auto'}}>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12}}>
                <h3 style={{margin:0}}>✏️ অর্ডার এডিট: {orderEdit.order_code}</h3>
                <button onClick={()=>setOrderEdit(null)} style={{...btn('#64748b'),padding:'4px 10px'}}>✕</button>
              </div>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(230px, 1fr))',gap:12}}>
                <label style={{display:'flex',flexDirection:'column',gap:4,fontWeight:600}}>অর্ডার আইডি
                  <input style={inputStyle} value={orderEdit.order_code} onChange={e=>setOrderEdit({...orderEdit,order_code:e.target.value})}/>
                </label>
                <label style={{display:'flex',flexDirection:'column',gap:4,fontWeight:600}}>গ্রাহকের নাম
                  <input style={inputStyle} value={orderEdit.customer_name} onChange={e=>setOrderEdit({...orderEdit,customer_name:e.target.value})}/>
                </label>
                <label style={{display:'flex',flexDirection:'column',gap:4,fontWeight:600}}>মোবাইল নম্বর
                  <input style={inputStyle} type="text" maxLength={30} value={orderEdit.phone} onChange={e=>setOrderEdit({...orderEdit,phone:e.target.value})}/>
                </label>
                <label style={{display:'flex',flexDirection:'column',gap:4,fontWeight:600}}>ইমেইল (ঐচ্ছিক)
                  <input style={inputStyle} type="email" value={orderEdit.customer_email} onChange={e=>setOrderEdit({...orderEdit,customer_email:e.target.value})}/>
                </label>
                <label style={{display:'flex',flexDirection:'column',gap:4,fontWeight:600,gridColumn:'1 / -1'}}>ঠিকানা
                  <textarea style={{...inputStyle,height:70}} value={orderEdit.address} onChange={e=>setOrderEdit({...orderEdit,address:e.target.value})}/>
                </label>
                <label style={{display:'flex',flexDirection:'column',gap:4,fontWeight:600}}>পেমেন্ট মাধ্যম
                  <select style={inputStyle} value={orderEdit.payment_method} onChange={e=>setOrderEdit({...orderEdit,payment_method:e.target.value})}>
                    <option value="Cash on Delivery">ক্যাশ অন ডেলিভারি</option>
                    <option value="bKash">বিকাশ</option>
                    <option value="Hand Cash">হ্যান্ড ক্যাশ</option>
                  </select>
                </label>
                {orderEdit.payment_method === 'bKash' && (
                  <label style={{display:'flex',flexDirection:'column',gap:4,fontWeight:600}}>বিকাশ TrxID
                    <input style={inputStyle} value={orderEdit.trx_id} onChange={e=>setOrderEdit({...orderEdit,trx_id:e.target.value})}/>
                  </label>
                )}
                <label style={{display:'flex',flexDirection:'column',gap:4,fontWeight:600}}>পেমেন্ট স্ট্যাটাস
                  <select style={inputStyle} value={orderEdit.payment_status} onChange={e=>setOrderEdit({...orderEdit,payment_status:e.target.value})}>
                    <option value="payable">পেয়েবল</option>
                    <option value="paid">পেইড</option>
                    <option value="due">Due</option>
                  </select>
                </label>
                {orderEdit.payment_status === 'due' && (
                  <label style={{display:'flex',flexDirection:'column',gap:4,fontWeight:600}}>বাকি টাকা (DUE)
                    <input style={inputStyle} type="number" min="0" step="0.01" value={orderEdit.due} onChange={e=>setOrderEdit({...orderEdit,due:e.target.value})}/>
                  </label>
                )}
                <label style={{display:'flex',flexDirection:'column',gap:4,fontWeight:600}}>ডিসকাউন্ট (%)
                  <input style={inputStyle} type="number" min="0" max="100" step="0.5" value={orderEdit.discount} onChange={e=>setOrderDiscount(e.target.value)}/>
                </label>
                <label style={{display:'flex',flexDirection:'column',gap:4,fontWeight:600}}>মোট টাকা (ম্যানুয়াল)
                  <input style={inputStyle} type="number" min="0" step="0.01" value={orderEdit.total} onChange={e=>setOrderEdit({...orderEdit,total:e.target.value})}/>
                </label>
              </div>
              <div style={{marginTop:12,padding:12,borderRadius:10,background:'#f8fafc',border:'1px solid #e2e8f0',fontSize:14}}>
                পণ্যের সাবটোটাল: <b>{money(orderEdit.subtotal)}</b> · ডিসকাউন্ট: <b>{money(orderEdit.subtotal - Number(orderEdit.total || 0))}</b> · কাস্টমার দিবে: <b style={{color:'#059669'}}>{money(orderEdit.total)}</b>
              </div>
              <div style={{display:'flex',gap:10,marginTop:14}}>
                <button onClick={saveOrderEdit} disabled={busy} style={btn('#059669')}>সেভ করুন</button>
                <button onClick={()=>setOrderEdit(null)} style={btn('#64748b')}>বাতিল</button>
              </div>
            </div>
          </div>
        )}

          {tab==='accounts' && isAdmin && renderAccounts()}

          {tab==='admin' && (
            <div>
              {!isAdmin ? (
                <div style={{maxWidth:400,margin:'40px auto',...panel,textAlign:'center'}}>
                  {session ? (
                    <div>
                      <h2>⛔ অ্যাডমিন অনুমতি পাওয়া যায়নি</h2>
                      <p style={{color:'#64748b'}}>আপনি লগইন করেছেন ({session.user.email}), কিন্তু এই অ্যাকাউন্টের অ্যাডমিন রোল সেট করা নেই। ওনারকে রোল সেট করতে বলুন, তারপর আবার লগইন করুন।</p>
                      <button onClick={logout} style={btn('#ef4444')}>লগআউট করুন</button>
                    </div>
                  ) : (<h2>🔐 অ্যাডমিন / পার্টনার লগইন</h2>)}
                  {!session && <form onSubmit={login} style={{display:'flex',flexDirection:'column',gap:15,marginTop:20}}>
                    <input style={inputStyle} type="email" required placeholder="ইমেইল অ্যাড্রেস" value={email} onChange={e=>setEmail(e.target.value)}/>
                    <input style={inputStyle} type="password" required placeholder="পাসওয়ার্ড" value={password} onChange={e=>setPassword(e.target.value)}/>
                    <button style={btn()}>লগইন করুন</button>
                  </form>}
                  <div style={{marginTop:12}}>
                    {!showForgot ? (
                      <button type="button" onClick={()=>{ setShowForgot(true); setForgotEmail(email); }} style={{background:'none',border:0,color:'#0284c7',cursor:'pointer',fontWeight:600,textDecoration:'underline'}}>পাসওয়ার্ড ভুলে গেছেন?</button>
                    ) : (
                      <form onSubmit={sendReset} style={{display:'flex',flexDirection:'column',gap:10}}>
                        <input style={inputStyle} type="email" required placeholder="আপনার Gmail / ইমেইল" value={forgotEmail} onChange={e=>setForgotEmail(e.target.value)}/>
                        <button style={btn('#0284c7')} disabled={busy}>রিসেট লিংক পাঠান</button>
                        <button type="button" onClick={()=>setShowForgot(false)} style={{background:'none',border:0,color:'#64748b',cursor:'pointer'}}>ফিরে যান</button>
                      </form>
                    )}
                  </div>
                </div>
              ) : (
                <div style={{backgroundImage:`linear-gradient(#f8fafcee,#f8fafcee),url("${settings.dashboardBg}")`,backgroundSize:'cover',padding:20,borderRadius:20}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:25}}>
                    <h2>⚙️ বিজনেস অ্যানালিটিক্স ও অ্যাডমিন প্যানেল</h2>
                <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',margin:'8px 0 14px'}}>
                  <select value={lang} onChange={e=>setLang(e.target.value)} aria-label="Language" style={{padding:'7px 10px',borderRadius:10,border:'1px solid #cbd5e1',background:'#fff',fontWeight:600}}>
                    {LANGS.map(x => <option key={x.code} value={x.code}>{x.label}</option>)}
                  </select>
                  <span style={{fontWeight:600,color:'#334155'}}>{T('pdfDownload')}</span>
                  <button onClick={()=>openOverviewPdf({ type: 'daily' })} style={btn('#0284c7')}>{T('daily')}</button>
                  <button onClick={()=>openOverviewPdf({ type: 'weekly' })} style={btn('#0284c7')}>{T('weekly')}</button>
                  <button onClick={()=>openOverviewPdf({ type: 'monthly' })} style={btn('#0284c7')}>{T('monthly')}</button>
                </div>
                    <button style={btn('#ef4444')} onClick={logout}>{T('logout')}</button>
                  </div>

                  {/* মূল পরিসংখ্যান কার্ড */}
                  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(220px, 1fr))',gap:20,marginBottom:20}}>
                    <div style={{background:'#0f172a',color:'#fff',padding:20,borderRadius:12}}>
                      <p style={{margin:'0 0 5px 0',color:'#94a3b8'}}>{T('totalOrders')}</p>
                      <h3 style={{margin:0,fontSize:26}}>{orders.length} {T('orderWord')}</h3>
                    </div>
                    <div style={{background:'#059669',color:'#fff',padding:20,borderRadius:12}}>
                      <p style={{margin:'0 0 5px 0',color:'#d1fae5'}}>{T('totalRevenue')}</p>
                      <h3 style={{margin:0,fontSize:26}}>{money(revenue)}</h3>
                    </div>
                    <div style={{background:'#0284c7',color:'#fff',padding:20,borderRadius:12}}>
                      <p style={{margin:'0 0 5px 0',color:'#bae6fd'}}>{T('totalProfit')}</p>
                      <h3 style={{margin:0,fontSize:26}}>{money(totalProfit)}</h3>
                    </div>
                  </div>

                  {/* প্রফিট অ্যানালিটিক্স */}
                  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(220px, 1fr))',gap:20,marginBottom:30}}>
                    <div style={{background:'#fff',padding:20,borderRadius:12,borderLeft:'5px solid #10b981',boxShadow:'0 2px 5px rgba(0,0,0,0.05)'}}>
                      <p style={{margin:'0 0 5px 0',color:'#64748b',fontWeight:600}}>{T('dailyProfit')}</p>
                      <h4 style={{margin:0,fontSize:20,color:'#059669'}}>{money(analytics.dailyP)}</h4>
                    </div>
                    <div style={{background:'#fff',padding:20,borderRadius:12,borderLeft:'5px solid #3b82f6',boxShadow:'0 2px 5px rgba(0,0,0,0.05)'}}>
                      <p style={{margin:'0 0 5px 0',color:'#64748b',fontWeight:600}}>{T('weeklyProfit')}</p>
                      <h4 style={{margin:0,fontSize:20,color:'#0284c7'}}>{money(analytics.weeklyP)}</h4>
                    </div>
                    <>
                    <div onClick={()=>setOpenMonthly(!openMonthly)} style={{background:'#fff',padding:20,borderRadius:12,borderLeft:'5px solid #8b5cf6',boxShadow:'0 2px 5px rgba(0,0,0,0.05)',cursor:'pointer',gridColumn: openMonthly ? '1 / -1' : undefined}}>
                      <p style={{margin:'0 0 5px 0',color:'#64748b',fontWeight:600}}>{T('monthlyProfit')} · {(monthlyRows[0] ? monthLabel(monthlyRows[0].key, isEn, false) : '—')}</p>
                      <h4 style={{margin:0,fontSize:20,color:'#7c3aed'}}>{money(monthlyRows[0] ? monthlyRows[0].profit : 0)}</h4>
                      <small style={{color:'#7c3aed',fontWeight:600}}>{T('clickHere')}</small>
                      {openMonthly && renderMonthTable('profit')}
                    </div>
                    <div onClick={()=>setOpenSales(!openSales)} style={{background:'#fff',padding:20,borderRadius:12,borderLeft:'5px solid #059669',boxShadow:'0 2px 5px rgba(0,0,0,0.05)',cursor:'pointer',gridColumn: openSales ? '1 / -1' : undefined}}>
                      <p style={{margin:'0 0 5px 0',color:'#64748b',fontWeight:600}}>{T('monthlySales')} · {(monthlyRows[0] ? monthLabel(monthlyRows[0].key, isEn, false) : '—')}</p>
                      <h4 style={{margin:0,fontSize:20,color:'#059669'}}>{money(monthlyRows[0] ? monthlyRows[0].sales : 0)}</h4>
                      <small style={{color:'#059669',fontWeight:600}}>{T('clickHere')}</small>
                      {openSales && renderMonthTable('sales')}
                    </div>
                    </>
                    <div style={{background:'#fff',padding:20,borderRadius:12,borderLeft:'5px solid #f59e0b',boxShadow:'0 2px 5px rgba(0,0,0,0.05)'}}>
                      <p style={{margin:'0 0 5px 0',color:'#64748b',fontWeight:600}}>{T('yearlyProfit')}</p>
                      <h4 style={{margin:0,fontSize:20,color:'#d97706'}}>{money(analytics.yearlyP)}</h4>
                    </div>
                  </div>

                  {/* গ্রাফ ও সেলস গ্রোথ ড্যাশবোর্ড সেকশন */}
                  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(320px, 1fr))',gap:25,marginBottom:25}}>
                    <div style={panel}>
                      <h3 style={{marginTop:0,marginBottom:15}}>📊 প্রফিট গ্রোথ ওভারভিউ</h3>
                      <div style={{display:'flex',flexDirection:'column',gap:12}}>
                        <div>
                          <div style={{display:'flex',justifyContent:'space-between',fontSize:14,marginBottom:4}}>
                            <span>{T('dailyGrowth')}</span>
                            <span style={{fontWeight:700}}>{money(analytics.dailyP)}</span>
                          </div>
                          <div style={{background:'#e2e8f0',height:12,borderRadius:6,overflow:'hidden'}}>
                            <div style={{background:'#10b981',width:`${Math.min(100, (analytics.dailyP / 5000) * 100)}%`,height:'100%'}}></div>
                          </div>
                        </div>
                        <div>
                          <div style={{display:'flex',justifyContent:'space-between',fontSize:14,marginBottom:4}}>
                            <span>{T('weeklyGrowth')}</span>
                            <span style={{fontWeight:700}}>{money(analytics.weeklyP)}</span>
                          </div>
                          <div style={{background:'#e2e8f0',height:12,borderRadius:6,overflow:'hidden'}}>
                            <div style={{background:'#3b82f6',width:`${Math.min(100, (analytics.weeklyP / 30000) * 100)}%`,height:'100%'}}></div>
                          </div>
                        </div>
                        <div>
                          <div style={{display:'flex',justifyContent:'space-between',fontSize:14,marginBottom:4}}>
                            <span>{T('monthlyGrowth')}</span>
                            <span style={{fontWeight:700}}>{money(analytics.monthlyP)}</span>
                          </div>
                          <div style={{background:'#e2e8f0',height:12,borderRadius:6,overflow:'hidden'}}>
                            <div style={{background:'#8b5cf6',width:`${Math.min(100, (analytics.monthlyP / 120000) * 100)}%`,height:'100%'}}></div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div style={panel}>
                      <h3 style={{marginTop:0,marginBottom:15}}>📈 সেলস পরিসংখ্যান (Sales Analytics)</h3>
                      <div style={{display:'flex',flexDirection:'column',gap:14}}>
                        <div>
                          <div style={{display:'flex',justifyContent:'space-between',fontSize:14,marginBottom:4}}>
                            <span style={{fontWeight:600}}>{T('monthSales')}</span>
                            <span style={{fontWeight:700, color:'#059669'}}>{money(analytics.monthlyS)}</span>
                          </div>
                          <div style={{background:'#e2e8f0',height:12,borderRadius:6,overflow:'hidden'}}>
                            <div style={{background:'#059669',width:`${Math.min(100, (analytics.monthlyS / 250000) * 100)}%`,height:'100%'}}></div>
                          </div>
                        </div>
                        <div>
                          <div style={{display:'flex',justifyContent:'space-between',fontSize:14,marginBottom:4}}>
                            <span style={{fontWeight:600}}>{T('yearSales')}</span>
                            <span style={{fontWeight:700, color:'#0284c7'}}>{money(analytics.yearlyS)}</span>
                          </div>
                          <div style={{background:'#e2e8f0',height:12,borderRadius:6,overflow:'hidden'}}>
                            <div style={{background:'#0284c7',width:`${Math.min(100, (analytics.yearlyS / 3000000) * 100)}%`,height:'100%'}}></div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {adminRole === 'owner' ? (
                  <div style={{...panel, borderLeft:'5px solid #0f766e'}}>
                    <h3 style={{marginTop:0}}>🔐 লগইন ও পাসওয়ার্ড (শুধু ওনার)</h3>
                    <p style={{margin:'4px 0'}}>লগইন ইমেইল: <b>{session?.user?.email}</b></p>
                    <p style={{fontSize:13,color:'#64748b'}}>নিরাপত্তার কারণে পুরনো পাসওয়ার্ড দেখানো যায় না, কারণ সিস্টেমে পাসওয়ার্ড লেখা অবস্থায় থাকে না। নতুন পাসওয়ার্ড দিয়ে যেকোনো সময় বদলাতে পারবেন। ভুলে গেলে লগইন পেজে "পাসওয়ার্ড ভুলে গেছেন?" থেকে Gmail-এ রিসেট লিংক নিন।</p>
                    <form onSubmit={changePassword} style={{display:'flex',flexDirection:'column',gap:10,maxWidth:420}}>
                      <div style={{display:'flex',gap:8}}>
                        <input style={{...inputStyle,flex:1}} type={showPw ? 'text' : 'password'} required minLength={8} placeholder="নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)" value={newPw} onChange={e=>setNewPw(e.target.value)}/>
                        <button type="button" onClick={()=>setShowPw(!showPw)} style={btn('#64748b')}>{showPw ? '🙈' : '👁'}</button>
                      </div>
                      <input style={inputStyle} type={showPw ? 'text' : 'password'} required placeholder="নতুন পাসওয়ার্ড আবার লিখুন" value={newPw2} onChange={e=>setNewPw2(e.target.value)}/>
                      <button style={btn('#0f766e')} disabled={busy}>পাসওয়ার্ড পরিবর্তন করুন</button>
                    </form>
                  </div>
                ) : null}

                  {adminRole === 'owner' && (
                  <>
                  {/* পার্টনার ম্যানেজমেন্ট */}
                  <div style={panel}>
                    <h3>👥 পার্টনার ম্যানেজমেন্ট (অ্যাক্সেস প্রদান)</h3>
                    <form onSubmit={addPartner} style={{display:'flex',gap:10,marginTop:15}}>
                      <input style={{...inputStyle, flex:1}} type="email" required placeholder="পার্টনারের ইমেইল অ্যাড্রেস দিন" value={newPartnerEmail} onChange={e=>setNewPartnerEmail(e.target.value)}/>
                      <button style={btn('#059669')}>পার্টনার যুক্ত করুন</button>
                    </form>
                    <div style={{marginTop:15,display:'flex',flexWrap:'wrap',gap:10}}>
                      {partners.map(pt=>(
                        <div key={pt.id} style={{background:'#f1f5f9',padding:'8px 15px',borderRadius:8,display:'flex',alignItems:'center',gap:10,border:'1px solid #cbd5e1'}}>
                          <span>{pt.email}</span>
                          <button onClick={()=>deletePartner(pt.id)} style={{background:'#dc2626',color:'#fff',border:0,borderRadius:4,padding:'2px 8px',cursor:'pointer'}}>✕</button>
                        </div>
                      ))}
                    </div>
                  </div>
                  </>
                  )}

                  {/* ওয়েবসাইট সেটিংস ও ব্র‍্যান্ডিং */}
                  <div style={panel}>
                    <h3>🎨 ওয়েবসাইট কাস্টমাইজেশন ও ব্র‍্যান্ডিং</h3>
                    <form onSubmit={saveSettings} style={{display:'flex',flexDirection:'column',gap:15,marginTop:15}}>
                      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:15}}>
                        <div>
                          <label style={{display:'block',marginBottom:5,fontWeight:600}}>ওয়েবসাইটের নাম</label>
                          <input style={inputStyle} value={tempSettings.owner.name} onChange={e=>setTempSettings({...tempSettings, owner:{...tempSettings.owner, name:e.target.value}})}/>
                        </div>
                        <div>
                          <label style={{display:'block',marginBottom:5,fontWeight:600}}>যোগাযোগ নম্বর</label>
                          <input style={inputStyle} value={tempSettings.owner.phone} onChange={e=>setTempSettings({...tempSettings, owner:{...tempSettings.owner, phone:e.target.value}})}/>
                        </div>
                      </div>
                      <div>
                        <label style={{display:'block',marginBottom:5,fontWeight:600}}>ঠিকানা</label>
                        <input style={inputStyle} value={tempSettings.owner.address} onChange={e=>setTempSettings({...tempSettings, owner:{...tempSettings.owner, address:e.target.value}})}/>
                      </div>
                      <div>
                        <label style={{display:'block',marginBottom:5,fontWeight:600}}>Friends Bazaar পরিচিতি (Bio / Description)</label>
                        <textarea style={{...inputStyle,height:70}} value={tempSettings.owner.description} onChange={e=>setTempSettings({...tempSettings, owner:{...tempSettings.owner, description:e.target.value}})}/>
                      </div>

                      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(250px, 1fr))',gap:15,marginTop:10}}>
                        <div>
                          <label style={{display:'block',marginBottom:5,fontWeight:600}}>লোগো ইমেজ ফাইল</label>
                          <input type="file" id="logoInput" accept="image/*" style={inputStyle}/>
                        </div>
                        <div>
                          <label style={{display:'block',marginBottom:5,fontWeight:600}}>শপ ব্যানার ইমেজ ফাইল</label>
                          <input type="file" id="bannerInput" accept="image/*" style={inputStyle}/>
                        </div>
                        <div>
                          <label style={{display:'block',marginBottom:5,fontWeight:600}}>ড্যাশবোর্ড ব্যাকগ্রাউন্ড ইমেজ</label>
                          <input type="file" id="bgInput" accept="image/*" style={inputStyle}/>
                        </div>
                      </div>

                      <button style={{...btn('#0284c7'),marginTop:10}}>সেটিংস ও ব্র‍্যান্ডিং সেভ করুন</button>
                    </form>
                  </div>

                  {/* প্রোডাক্ট ম্যানেজমেন্ট (বিবরণ, উপকারিতা, সতর্কতা ও মাল্টি-ইমেজ সহ) */}
                  <div style={panel}>
                    <h3>{editing ? '✏️ পণ্য এডিট করুন' : '➕ নতুন পণ্য যোগ করুন'}</h3>
                    <form onSubmit={saveProduct} style={{display:'flex',flexDirection:'column',gap:12,marginTop:15}}>
                      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(200px, 1fr))',gap:12}}>
                        <input style={inputStyle} required placeholder="পণ্যের নাম" value={(editing||newProduct).name} onChange={e=>editing?setEditing({...editing,name:e.target.value}):setNewProduct({...newProduct,name:e.target.value})}/>
                        {!currentVariants().length && <input style={inputStyle} type="number" placeholder="ক্রয়মূল্য (Cost)" value={(editing||newProduct).cost} onChange={e=>editing?setEditing({...editing,cost:e.target.value}):setNewProduct({...newProduct,cost:e.target.value})}/>}
                        {!currentVariants().length && <input style={inputStyle} type="number" placeholder="বিক্রয়মূল্য (Price)" value={(editing||newProduct).price} onChange={e=>editing?setEditing({...editing,price:e.target.value}):setNewProduct({...newProduct,price:e.target.value})}/>}
                        {!currentVariants().length && <input style={inputStyle} type="number" placeholder="স্টক পরিমাণ" value={(editing||newProduct).stock} onChange={e=>editing?setEditing({...editing,stock:e.target.value}):setNewProduct({...newProduct,stock:e.target.value})}/>}
                      </div>
                      <textarea style={inputStyle} placeholder="পণ্যের বিবরণ (প্রতিটি পয়েন্ট আলাদা লাইনে, Enter চেপে লিখুন)" value={(editing||newProduct).description||''} onChange={e=>editing?setEditing({...editing,description:e.target.value}):setNewProduct({...newProduct,description:e.target.value})}/>
                      <textarea style={inputStyle} placeholder="উপকারিতা (প্রতিটি পয়েন্ট আলাদা লাইনে, Enter চেপে লিখুন)" value={(editing||newProduct).benefits||''} onChange={e=>editing?setEditing({...editing,benefits:e.target.value}):setNewProduct({...newProduct,benefits:e.target.value})}/>
                      <textarea style={inputStyle} placeholder="সতর্কতা / বিশেষ দ্রষ্টব্য (প্রতিটি পয়েন্ট আলাদা লাইনে)" value={(editing||newProduct).drawbacks||''} onChange={e=>editing?setEditing({...editing,drawbacks:e.target.value}):setNewProduct({...newProduct,drawbacks:e.target.value})}/>
                      
                      <div style={{border:'1px dashed #94a3b8',borderRadius:12,padding:15,marginBottom:4}}>
                        <div style={{fontWeight:700,marginBottom:4}}>ভ্যারিয়েন্ট / সাইজ / ওজন (ঐচ্ছিক)</div>
                        <div style={{fontSize:13,color:'#64748b',marginBottom:10}}>যেমন: 20 গ্রাম, 30 গ্রাম, 40 গ্রাম। প্রতিটির আলাদা দাম ও স্টক দিন। ভ্যারিয়েন্ট দিলে উপরের দাম ও স্টক ঘর ফাঁকা রাখতে পারেন।</div>
                                                <label style={{display:'flex',alignItems:'center',gap:8,fontWeight:600,margin:'8px 0'}}>
                          <input type="checkbox" checked={!!(editing||newProduct).shared_pool} onChange={e=>setProductField('shared_pool', e.target.checked)}/>
                          একই স্টক পুল (যেমন 250g, 500g, 1kg একই মাল থেকে ভাগ হয়)
                        </label>
                        {(editing||newProduct).shared_pool && (
                          <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:10}}>
                            <select style={{...inputStyle,flex:'0 0 130px'}} value={(editing||newProduct).stock_unit || 'kg'} onChange={e=>changeStockUnit(e.target.value)}>
                              <option value="kg">কেজি</option>
                              <option value="g">গ্রাম</option>
                              <option value="pcs">পিস</option>
                            </select>
                            <input style={{...inputStyle,flex:'1 1 220px'}} type="number" min="0" placeholder={`মোট স্টক (${UNIT_BN[(editing||newProduct).stock_unit || 'kg']}-এ, যেমন 740)`} step="any" value={(editing||newProduct).base_stock ?? ''} onChange={e=>setProductField('base_stock', e.target.value)}/>
                          </div>
                        )}
                        {currentVariants().map((v, idx) => (
                          <div key={v.id || ('new' + idx)} style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:8,alignItems:'center',padding:8,borderRadius:10,background:idx===0?'#ecfdf5':'transparent',border:idx===0?'1px solid #34d399':'1px solid transparent'}}>
                            <div style={{display:'flex',flexDirection:'column',gap:2}}>
                              <button type="button" disabled={idx===0} onClick={()=>moveVariant(idx,idx-1)} style={{...btn('#64748b'),padding:'2px 8px'}}>▲</button>
                              <button type="button" disabled={idx===currentVariants().length-1} onClick={()=>moveVariant(idx,idx+1)} style={{...btn('#64748b'),padding:'2px 8px'}}>▼</button>
                            </div>
                            <span style={{fontSize:12,color:'#64748b',minWidth:44}}>{idx===0 ? 'প্রথম' : (idx+1)+' নং'}</span>
                            {(editing||newProduct).shared_pool && (() => {
                              const packs = Math.floor(Number((editing||newProduct).base_stock || 0) / unitsOf(v));
                              const pool = Number((editing||newProduct).base_stock || 0);
                              return (
                                <div style={{flex:'1 1 100%',fontSize:12,color: packs === 0 && pool > 0 ? '#dc2626' : '#059669'}}>
                                  এই সাইজে স্টক: {packs} প্যাক{packs === 0 && pool > 0 ? ' — সতর্কতা: "এক প্যাকে কত" ঘরের মান পুলের ইউনিটে লিখুন (যেমন কেজি পুলে 50 গ্রাম = 0.05, গ্রাম পুলে 50)' : ''}
                                </div>
                              );
                            })()}
                            <select style={{...inputStyle,flex:'2 1 160px'}} value={PRESET_SIZES.some(x => x.label === v.label) ? v.label : '__custom'} onChange={e=>{ if (e.target.value === '__custom') updateVariant(idx,'label',''); else setVariantPreset(idx, e.target.value); }}>
                              <option value="__custom">— নিজে লিখুন —</option>
                              {PRESET_SIZES.map(x => <option key={x.label} value={x.label}>{x.label}</option>)}
                            </select>
                            {!PRESET_SIZES.some(x => x.label === v.label) && (
                              <input style={{...inputStyle,flex:'2 1 140px'}} placeholder="নাম (যেমন 20 গ্রাম)" value={v.label} onChange={e=>updateVariant(idx,'label',e.target.value)}/>
                            )}
                            <input style={{...inputStyle,flex:'1 1 100px'}} type="number" placeholder="বিক্রয়মূল্য" value={v.price} onChange={e=>updateVariant(idx,'price',e.target.value)}/>
                            <input style={{...inputStyle,flex:'1 1 100px'}} type="number" placeholder="ক্রয়মূল্য" value={v.cost ?? ''} onChange={e=>updateVariant(idx,'cost',e.target.value)}/>
                            <input style={{...inputStyle,flex:'1 1 110px'}} type="number" min="0.001" step="any" placeholder={`এক প্যাকে কত (${UNIT_BN[(editing||newProduct).stock_unit || 'kg']}): যেমন 500 গ্রাম = 500, 1 কেজি = 1`} value={v.units ?? 1} onChange={e=>updateVariant(idx,'units',e.target.value)}/>
                            <input style={{...inputStyle,flex:'1 1 100px'}} type="number" placeholder="স্টক" disabled={!!(editing||newProduct).shared_pool}
                              value={(editing||newProduct).shared_pool ? Math.floor(Number((editing||newProduct).base_stock || 0) / unitsOf(v)) : v.stock}
                              onChange={e=>updateVariant(idx,'stock',e.target.value)}/>
                            <button type="button" onClick={()=>removeVariant(idx)} style={{...btn('#dc2626'),padding:'10px 14px'}}>✕</button>
                            <div style={{flexBasis:'100%',display:'flex',alignItems:'center',gap:10,flexWrap:'wrap'}}>
                              {v.image_url
                                ? <img src={v.image_url} alt="" style={{width:60,height:60,objectFit:'cover',borderRadius:8,border:'2px solid #059669'}}/>
                                : <div style={{width:60,height:60,borderRadius:8,background:'#f1f5f9',display:'flex',alignItems:'center',justifyContent:'center',fontSize:11,color:'#94a3b8'}}>ছবি নেই</div>}
                              <input type="file" accept="image/*" onChange={e=>uploadVariantImage(idx, e.target.files?.[0])}/>
                              {v.image_url && <button type="button" onClick={()=>updateVariant(idx,'image_url',null)} style={{...btn('#64748b'),padding:'6px 10px'}}>ছবি সরান</button>}
                            </div>
                            <div style={{flexBasis:'100%',display:'flex',flexDirection:'column',gap:8,marginTop:6}}>
                              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:8}}>
                                <b style={{fontSize:14}}>এই সাইজের বিবরণ / উপকারিতা / সতর্কতা</b>
                                <button type="button" onClick={()=>copyFromAbove(idx)} style={{...btn('#7c3aed'),padding:'6px 12px',fontSize:13}}>{idx===0 ? 'পণ্যের মূল লেখার মতো' : 'উপরের সাইজের মতো'}</button>
                              </div>
                              <textarea style={{...inputStyle,height:80}} placeholder="বিবরণ (প্রতিটি পয়েন্ট আলাদা লাইনে)" value={v.description || ''} onChange={e=>updateVariant(idx,'description',e.target.value)}/>
                              <textarea style={{...inputStyle,height:60}} placeholder="উপকারিতা (প্রতিটি পয়েন্ট আলাদা লাইনে)" value={v.benefits || ''} onChange={e=>updateVariant(idx,'benefits',e.target.value)}/>
                              <textarea style={{...inputStyle,height:60}} placeholder="সতর্কতা / বিশেষ দ্রষ্টব্য" value={v.drawbacks || ''} onChange={e=>updateVariant(idx,'drawbacks',e.target.value)}/>
                            </div>
                          </div>
                        ))}
                        <button type="button" onClick={addVariant} style={btn('#0284c7')}>+ ভ্যারিয়েন্ট যোগ করুন</button>
                      </div>

                      {!currentVariants().length && (<div>
                        <label style={{display:'block',marginBottom:8,fontWeight:600}}>ছবি (ড্র্যাগ করে সাজান। প্রথম ছবিটি কাস্টমার আগে দেখবে। ✕ চেপে মুছুন)</label>
                        <div style={{display:'flex',flexWrap:'wrap',gap:12,marginBottom:12}}>
                          {currentImages().map((img, idx, arr) => (
                            <div key={img + idx} style={{display:'flex',flexDirection:'column',alignItems:'center',gap:4}}>
                              <div draggable
                                onDragStart={()=>setDragIdx(idx)}
                                onDragOver={e=>e.preventDefault()}
                                onDrop={()=>{ if (dragIdx !== null && dragIdx !== idx) moveImage(dragIdx, idx); setDragIdx(null); }}
                                onDragEnd={()=>setDragIdx(null)}
                                style={{position:'relative',width:90,height:90,borderRadius:10,overflow:'hidden',border: idx===0 ? '3px solid #059669' : '2px solid #cbd5e1',cursor:'grab',background:'#f1f5f9'}}>
                                <img src={img} alt="" style={{width:'100%',height:'100%',objectFit:'cover',pointerEvents:'none'}}/>
                                <button type="button" onClick={()=>removeImage(idx)} style={{position:'absolute',top:3,right:3,background:'#dc2626',color:'#fff',border:0,borderRadius:'50%',width:22,height:22,cursor:'pointer',fontWeight:700,padding:0,lineHeight:'22px'}}>✕</button>
                                {idx===0 && <span style={{position:'absolute',left:0,right:0,bottom:0,background:'#059669',color:'#fff',fontSize:11,textAlign:'center'}}>প্রথম ছবি</span>}
                              </div>
                              <div style={{display:'flex',gap:6}}>
                                <button type="button" disabled={idx===0} onClick={()=>moveImage(idx, idx-1)} style={{...btn('#64748b'),padding:'2px 8px'}}>◀</button>
                                <button type="button" disabled={idx===arr.length-1} onClick={()=>moveImage(idx, idx+1)} style={{...btn('#64748b'),padding:'2px 8px'}}>▶</button>
                              </div>
                            </div>
                          ))}
                        </div>
                        <input type="file" accept="image/*" multiple onChange={handleMultipleImagesUpload}/>
                      </div>)}

                      {saveErr && <div style={{background:'#fef2f2',color:'#991b1b',padding:12,borderRadius:8,fontWeight:600}}>পণ্য আপডেট হয়নি: {saveErr}</div>}
                      <div style={{display:'flex',gap:10}}>
                        <button style={btn('#059669')}>{editing?'পণ্য আপডেট করুন':'পণ্য যুক্ত করুন'}</button>
                        {editing && <button type="button" onClick={()=>setEditing(null)} style={btn('#64748b')}>বাতিল</button>}
                      </div>
                    </form>

                    <h4 style={{marginTop:30,marginBottom:15}}>বর্তমান প্রোডাক্ট তালিকা</h4>
                    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill, minmax(250px, 1fr))',gap:15}}>
                      {products.map(p=>(
                        <div key={p.id} style={{background:'#f8fafc',padding:15,borderRadius:12,border:'1px solid #e2e8f0',display:'flex',flexDirection:'column',justifyContent:'space-between'}}>
                          <div>
                            <img src={p.image_url} alt="" style={{width:'100%',height:120,objectFit:'cover',borderRadius:8,marginBottom:10}}/>
                            <h4 style={{margin:'0 0 5px 0'}}>{p.name}</h4>
                            <p style={{margin:0,color:'#059669',fontWeight:700}}>{money(p.price)} (স্টক: {p.stock}{p.shared_pool ? ' ' + UNIT_BN[p.stock_unit || 'kg'] : ''})</p>
                          </div>
                          <div style={{display:'flex',gap:8,marginTop:15}}>
                            <button onClick={()=>startEdit(p)} style={{...btn('#0284c7'),flex:1,padding:8}}>এডিট</button>
                            <button onClick={()=>deleteProduct(p.id)} style={{...btn('#dc2626'),flex:1,padding:8}}>ডিলিট</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* কাস্টমারদের কার্ট (অর্ডার হয়নি) */}
                  <div style={panel}>
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:10}}>
                      <h3 style={{margin:0}}>🛒 কাস্টমারদের কার্ট (এখনো অর্ডার করেনি)</h3>
                      <button onClick={loadCarts} style={{...btn('#0284c7'),padding:'8px 14px'}}>🔄 রিফ্রেশ</button>
                    </div>
                    {customerCarts.length === 0 ? (
                      <p style={{color:'#64748b'}}>এখন কোনো লগইন করা কাস্টমারের কার্টে পণ্য নেই।</p>
                    ) : (
                      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill, minmax(280px, 1fr))',gap:15,marginTop:15}}>
                        {customerCarts.map(c=>(
                          <div key={c.user_id} style={{background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:12,padding:15}}>
                            <b>{c.full_name || 'নাম দেয়নি'}</b>
                            <div style={{fontSize:13,color:'#64748b',marginBottom:8}}>{c.phone}{c.phone && c.email ? ' • ' : ''}{c.email}</div>
                            {(c.items||[]).map((it,idx)=>(
                              <div key={idx} style={{fontSize:14}}>• {it.name}{it.variant_label ? ' ('+it.variant_label+')' : ''} × {it.qty}</div>
                            ))}
                            <div style={{marginTop:8,fontWeight:700,color:'#059669'}}>মোট: {money(c.total)}</div>
                            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,marginTop:8,flexWrap:'wrap'}}>
                              <small style={{color:'#64748b'}}>সর্বশেষ আপডেট: {new Date(c.updated_at).toLocaleString()}</small>
                              <button onClick={()=>deleteCustomerCart(c)} style={{...btn('#dc2626'),padding:'4px 10px',fontSize:12}}>ডিলিট</button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* অর্ডার লিস্ট ও ইনভয়েস ম্যানেজমেন্ট */}
                  <div style={panel}>
                    <h3>📦 কাস্টমার অর্ডারসমূহ ও ইনভয়েস ম্যানেজমেন্ট</h3>
                    <div style={{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap',marginTop:8}}>
                      <input style={{...inputStyle,flex:'1 1 280px',maxWidth:420}} placeholder="🔍 অর্ডার কোড, গ্রাহকের নাম, ফোন বা পণ্য দিয়ে খুঁজুন" value={orderSearch} onChange={e=>setOrderSearch(e.target.value)}/>
                      {orderSearch && <button type="button" onClick={()=>setOrderSearch('')} style={{...btn('#64748b'),padding:'8px 14px'}}>মুছুন</button>}
                      <span style={{color:'#64748b',fontSize:13}}>{filteredOrders().length} টি অর্ডার</span>
                    </div>
                    <div style={{overflowX:'auto'}}>
                      <table style={{width:'100%',borderCollapse:'collapse',marginTop:10,fontSize:14}}>
                        <thead>
                          <tr style={{background:'#f1f5f9',textAlign:'left'}}>
                            <th style={{padding:10,width:'8%',textAlign:'left'}}>অর্ডার কোড</th>
                            <th style={{padding:10,width:'24%',textAlign:'left'}}>পণ্য ও পরিমাণ</th>
                            <th style={{padding:10,width:'10%',textAlign:'left'}}>গ্রাহক</th>
                            <th style={{padding:10,width:'15%',textAlign:'left'}}>ঠিকানা ও ফোন</th>
                            <th style={{padding:10,width:'11%',textAlign:'left'}}>পেমেন্ট মাধ্যম</th>
                            <th style={{padding:10,width:'9%',textAlign:'left'}}>মোট টাকা</th>
                            <th style={{padding:10,width:'12%',textAlign:'left'}}>স্ট্যাটাস</th>
                            <th style={{padding:10,width:'11%',textAlign:'center'}}>ইনভয়েস ও ডিলিট</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredOrders().map(o=>(<React.Fragment key={o.id}>
                            <tr key={o.id} style={{borderBottom:'1px solid #e2e8f0', background: o.status==='Cancelled' ? '#fef2f2' : 'transparent'}}>
                              <td style={{padding:10,fontWeight:700}}>{o.order_code}{o.order_no ? <div style={{fontSize:11,color:'#64748b',fontWeight:500}}>নং {o.order_no}</div> : null}<div style={{fontSize:11,color:'#64748b',fontWeight:500}}>{new Date(o.created_at).toLocaleDateString('en-GB')}</div></td>
                              <td style={{padding:10,minWidth:140}}>
                                {(o.order_items||[]).map(item=>(
                                  <div key={item.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,marginBottom:6}}>
                                    <div style={{display:'flex',flexDirection:'column'}}>
                                      <span style={{fontWeight:600}}>{item.product_name || item.products?.name || 'পণ্য'}</span>
                                      <span style={{fontSize:12,display:'flex',gap:4,alignItems:'center',marginTop:3,color:'#64748b'}}>
                                        দাম ৳
                                        <input type="number" min="0" step="0.5" disabled={o.status==='Cancelled'}
                                          value={priceEdit?.id===item.id ? priceEdit.value : item.price}
                                          onChange={e=>setPriceEdit({id:item.id, value:e.target.value})}
                                          style={{width:70,padding:'2px 4px',borderRadius:6,border:'1px solid #cbd5e1'}}/>
                                        {priceEdit?.id===item.id && (
                                          <button type="button" onClick={()=>saveOrderItemPrice(item, priceEdit.value)} style={{...btn('#059669'),padding:'2px 8px',fontSize:12}}>সেভ</button>
                                        )}
                                      </span>
                                    </div>
                                    <span style={{display:'flex',alignItems:'center',gap:6,whiteSpace:'nowrap'}}>
                                      <button disabled={o.status==='Cancelled'} onClick={()=>changeOrderItemQty(item,-1)} style={{padding:'2px 9px',background:'#cbd5e1',border:0,borderRadius:6,cursor:'pointer',fontWeight:700}}>-</button>
                                      <b>{item.qty} পিস</b>
                                      <button disabled={o.status==='Cancelled'} onClick={()=>changeOrderItemQty(item,1)} style={{padding:'2px 9px',background:'#cbd5e1',border:0,borderRadius:6,cursor:'pointer',fontWeight:700}}>+</button>
                                    </span>
                                  </div>
                                ))}
                              </td>
                              <td style={{padding:10}}>{o.customer_name}</td>
                              <td style={{padding:10}}>{o.phone}<br/>{o.customer_email && <>{o.customer_email}<br/></>}{o.address}</td>
                              <td style={{padding:10}}>
                                {o.trx_id === 'Hand Cash' ? <span style={{color:'#059669', fontWeight:600}}>হ্যান্ড ক্যাশ</span> : o.trx_id === 'Cash on Delivery' ? <span style={{color:'#d97706', fontWeight:600}}>COD (নগদ)</span> : <span>বিকাশ<br/><small>Trx: {o.trx_id}</small></span>}
                              </td>
                              <td style={{padding:10,fontWeight:700,color:'#059669'}}>{money(o.total)}</td>
                              <td style={{padding:10}}>
                                <select value={o.status} onChange={e=>updateOrderStatus(o.id, e.target.value)} style={{padding:6,borderRadius:6,fontWeight:600,color:o.status==='Cancelled'?'#dc2626':'#1e293b'}}>
                                  <option value="Pending">Pending</option>
                                  <option value="Processing">Processing</option>
                                  <option value="Completed">Completed</option>
                                  <option value="Cancelled">Cancelled (বাতিল)</option>
                                </select>
                                <div style={{marginTop:6}}>
                                  <select value={o.payment_status||'payable'} onChange={e=>updatePaymentStatus(o.id, e.target.value)} style={{padding:6,borderRadius:6,fontWeight:600}}>
                                    <option value="payable">পেয়েবল</option>
                                    <option value="paid">পেইড</option>
                                    <option value="due">Due</option>
                                  </select>
                                </div>
                                {o.payment_status === 'due' && <div style={{fontSize:12,color:'#dc2626',marginTop:4}}>DUE: {money(o.due_amount)}</div>}
                              </td>
                              <td style={{padding:10}}>
                                <div style={{display:'flex',gap:6,flexWrap:'wrap',justifyContent:'center'}}>
                                  <button onClick={()=>downloadInvoice(o)} style={{padding:'6px 12px',background:'#0284c7',color:'#fff',border:0,borderRadius:6,cursor:'pointer',fontWeight:600}}>📥 প্রিন্ট</button>
                                  <button onClick={()=>startOrderEdit(o)} style={{padding:'6px 12px',background:'#7c3aed',color:'#fff',border:0,borderRadius:6,cursor:'pointer',fontWeight:600}}>✏️ এডিট</button>
                                  <button onClick={()=>deleteOrder(o)} style={{padding:'6px 12px',background:'#dc2626',color:'#fff',border:0,borderRadius:6,cursor:'pointer',fontWeight:600}}>🗑️ ডিলিট</button>
                                </div>
                              </td>
                            </tr>
                          {false && orderEdit?.id === o.id && (
                            <tr>
                              <td colSpan={8} style={{padding:15,background:'#fffbeb'}}>
                                <b>অর্ডার এডিট: {orderEdit.order_code}</b>
                                <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(200px, 1fr))',gap:12,marginTop:10}}>
                                  <label style={{display:'flex',flexDirection:'column',gap:4,fontWeight:600}}>অর্ডার আইডি (কোড)
                                    <input style={inputStyle} value={orderEdit.order_code} onChange={e=>setOrderEdit({...orderEdit,order_code:e.target.value})}/>
                                  </label>
                                  <label style={{display:'flex',flexDirection:'column',gap:4,fontWeight:600}}>গ্রাহকের নাম
                                    <input style={inputStyle} value={orderEdit.customer_name} onChange={e=>setOrderEdit({...orderEdit,customer_name:e.target.value})}/>
                                  </label>
                                  <label style={{display:'flex',flexDirection:'column',gap:4,fontWeight:600}}>মোবাইল নম্বর
                                    <input style={inputStyle} type="text" maxLength={30} value={orderEdit.phone} onChange={e=>setOrderEdit({...orderEdit,phone:e.target.value})}/>
                                  </label>
                                  <label style={{display:'flex',flexDirection:'column',gap:4,fontWeight:600}}>ইমেইল (ঐচ্ছিক)
                                    <input style={inputStyle} type="email" value={orderEdit.customer_email} onChange={e=>setOrderEdit({...orderEdit,customer_email:e.target.value})}/>
                                  </label>
                                  <label style={{display:'flex',flexDirection:'column',gap:4,fontWeight:600,gridColumn:'1 / -1'}}>ঠিকানা
                                    <textarea style={{...inputStyle,height:70}} value={orderEdit.address} onChange={e=>setOrderEdit({...orderEdit,address:e.target.value})}/>
                                  </label>
                                </div>
                                <div style={{display:'flex',gap:10,marginTop:12}}>
                                  <button type="button" onClick={saveOrderEdit} style={btn('#059669')}>সেভ করুন</button>
                                  <button type="button" onClick={()=>setOrderEdit(null)} style={btn('#64748b')}>বাতিল</button>
                                </div>
                              </td>
                            </tr>
                          )}
                          </React.Fragment>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      <footer style={{background:'#0f172a',color:'#cbd5e1',padding:40,textAlign:'center',marginTop:60}}>
        <div style={{maxWidth:800,margin:'0 auto'}}>
          <h3 style={{color:'#38bdf8',marginBottom:10}}>Friends Bazaar</h3>
          <p style={{lineHeight:1.6,marginBottom:15}}>{settings.owner.description}</p>
          <p style={{margin:5}}>📍 {settings.owner.address} | 📞 ফোন: {settings.owner.phone} | ✉️ {settings.owner.email}</p>
          <small style={{display:'block',marginTop:20,color:'#64748b'}}>© 2026 Friends Bazaar. All rights reserved.</small>
        </div>
      </footer>
    </div>
  );
}
