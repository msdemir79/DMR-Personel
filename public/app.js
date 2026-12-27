/* DMR-Personel — arayüz */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const AYNAMES = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const pad2 = (n) => String(n).padStart(2, '0');
const BOS_HUCRE = () => ({ durum: '', eksik_saat: 0, fm1_saat: 0, fm2_saat: 0, bayram_saat: 0, aciklama: '' });
const para = (n) => (Number(n) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const paraTL = (n) => `${para(n)} ₺`;
const saat = (n) => (Number(n) || 0).toLocaleString('tr-TR', { maximumFractionDigits: 2 });
const trTarih = (s) => { if (!s || !s.includes('-')) return s || ''; const [y, m, d] = s.split('-'); return `${+d}.${+m}.${y}`; };
const bugunYerel = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC_MAP[c]);
const depAdi = (p) => `${p.departman_kod ? p.departman_kod + ' - ' : ''}${p.departman_adi || ''}`;

const S = {
  subeId: 0, yil: new Date().getFullYear(), ay: new Date().getMonth() + 1, profil: 'net', view: 'dashboard',
  personelDurum: 'calisan', personelArama: '',
  me: null, bs: null, ayar: {}, admin: false,
  personeller: [], bordroRows: [], toplamlar: {}, digerBordro: null, kpi: null, puantaj: null, kidem: null,
  detayId: null, detay: null, onaySatirlar: [],
  guncelleme: null, donemMevzuat: null,
};
const DONGU = ['C', 'T', 'B', 'Y', 'S', 'U', 'M', 'D', ''];

/* ---------- iletişim ---------- */
function oturumDustu() {
  S.puantaj = null;
  S.guncelleme = null; S.donemMevzuat = null;
  if (S.guncellemeZamanlayici) { clearInterval(S.guncellemeZamanlayici); S.guncellemeZamanlayici = null; }
  $('#uygulama').hidden = true; $('#giris').hidden = false;
  $('#loginHata').textContent = 'Oturumunuz sona erdi. Yeniden giriş yapın.';
}
async function api(path, opts = {}) {
  const { data, ...rest } = opts;
  let r;
  try {
    r = await fetch('/api' + path, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, ...rest, body: data !== undefined ? JSON.stringify(data) : undefined });
  } catch { throw new Error('Sunucuya ulaşılamadı.'); }
  const ct = r.headers.get('content-type') || '';
  const j = ct.includes('json') ? await r.json().catch(() => ({})) : {};
  if (r.status === 401 && !path.startsWith('/login')) { oturumDustu(); throw new Error(j.hata || 'Oturum gerekli'); }
  if (!r.ok) throw new Error(j.hata || (r.status === 413 ? 'İstek çok büyük.' : `Sunucu hatası (${r.status})`));
  return j;
}
function bildir(mesaj, hata = false) {
  const e = $('#bildirim'); e.textContent = mesaj; e.className = 'bildirim' + (hata ? ' hata' : ''); e.hidden = false;
  clearTimeout(bildir.t); bildir.t = setTimeout(() => { e.hidden = true; }, hata ? 6500 : 3200);
}
const durumYaz = (m, sinif = '') => { const e = $('#durumYazisi'); e.textContent = m; e.className = 'durumYazisi ' + sinif; };
const subeAdi = (id = S.subeId) => (S.bs?.subeler.find((x) => x.id === id) || {}).adi || '';
function firmaBaslik() { return `${S.bs?.firma?.adi || ''} — ${subeAdi()}`; }
function profilBilgi(kod = S.profil) { return (S.bs?.profiller || []).find((p) => p.kod === kod) || { kod, ad: kod === 'resmi' ? 'Resmî Bordro' : 'Gayrı Resmî Bordro', kisa: kod === 'resmi' ? 'Resmî' : 'Gayrı Resmî', aciklama: '' }; }
function donemBaslik() { return `${AYNAMES[S.ay - 1]} ${S.yil}`; }
function kodAdi(kod) { return (S.bs?.izinKodlari || []).find((k) => k.kod === kod)?.ad || ''; }

/* ---------- giriş / açılış ---------- */
async function acilis() {
  $('#giris').hidden = true; $('#uygulama').hidden = false;
  const [me, bs] = await Promise.all([api('/me'), api('/bootstrap')]);
  S.me = me; S.bs = bs; S.ayar = bs.ayar; S.admin = !!bs.admin;
  S.guncelleme = null; S.donemMevzuat = null;
  $('#navOnay').hidden = !S.admin;
  $('#navGuncelleme').hidden = !bs.guncellemeAktif;
  if (!bs.subeler.some((s) => s.id === S.subeId)) S.subeId = bs.subeler[0]?.id || 0;
  oturumKullaniciYaz(); subeKontrolleriDoldur(); donemKontrolleriDoldur(); profilDugmeYaz(); gorunumKur();
  await veriCek();
  onaySayisiYenile();
  if (bs.guncellemeAktif) {
    guncellemeDurumYenile(true);
    if (S.guncellemeZamanlayici) clearInterval(S.guncellemeZamanlayici);
    S.guncellemeZamanlayici = setInterval(() => { if (!$('#uygulama').hidden) guncellemeDurumYenile(true); }, 15 * 60 * 1000);
  }
}
function oturumKullaniciYaz() {
  const ad = S.me?.ad || S.me?.kullanici_adi || '';
  $('#kullaniciAdi').textContent = ad || 'Kullanıcı';
  $('#kullaniciRol').textContent = (S.admin ? 'Yönetici' : 'Kullanıcı') + (S.me?.kullanici_adi ? ` · ${S.me.kullanici_adi}` : '');
  $('#kullaniciAvatar').textContent = (ad.trim()[0] || '?').toLocaleUpperCase('tr-TR');
}
function subeKontrolleriDoldur() {
  const sel = $('#selSube');
  sel.innerHTML = (S.bs?.subeler || []).map((s) => `<option value="${s.id}">${esc(s.adi)}</option>`).join('') || '<option value="0">Şube yok</option>';
  sel.value = String(S.subeId);
}
function donemKontrolleriDoldur() {
  $('#selAy').innerHTML = AYNAMES.map((a, i) => `<option value="${i + 1}">${a}</option>`).join('');
  const yillar = []; for (let y = S.yil - 5; y <= S.yil + 2; y++) yillar.push(y);
  $('#selYil').innerHTML = yillar.map((y) => `<option value="${y}">${y}</option>`).join('');
  $('#selAy').value = String(S.ay); $('#selYil').value = String(S.yil);
}
function profilDugmeYaz() { $$('#profilSeg [data-profil]').forEach((b) => { const aktif = b.dataset.profil === S.profil; b.classList.toggle('aktif', aktif); b.setAttribute('aria-pressed', aktif ? 'true' : 'false'); }); }
function ustKontrolleriYaz() { subeKontrolleriDoldur(); $('#selAy').value = String(S.ay); $('#selYil').value = String(S.yil); profilDugmeYaz(); }

const GORUNUMLER = {
  dashboard: ['Genel Bakış', 'Dönemin özeti, hızlı işlemler ve bordro durumu', 'Dashboard'],
  personel: ['Personel', 'Çalışan ve işten ayrılan personel kayıtları', 'Personel'],
  puantaj: ['Puantaj', 'Aylık gün ve saat girişleri', 'Puantaj'],
  izin: ['İzinler', 'Yıllık izin bakiyesi ve izin kayıtları', 'Izin'],
  bordro: ['Bordro', 'Resmî ve gayrı resmî bordro hesaplamaları', 'Bordro'],
  kidem: ['Kıdem / İhbar', 'Kıdem ve ihbar tazminatı hesaplaması', 'Kidem'],
  onay: ['İzin Onayları', 'Bekleyen izin taleplerini onaylayın veya reddedin', 'Onay'],
  detay: ['Personel Detayı', 'Ücret geçmişi, izinler ve bordro karşılaştırması', 'PersonelDetay'],
  guncelleme: ['Güncellemeler', 'Uygulama sürümü ve yasal bordro parametreleri', 'Guncelleme'],
  ayar: ['Ayarlar', 'Parametreler, tanımlar ve kullanıcılar', 'Ayar'],
};
function gorunumKur() {
  const meta = GORUNUMLER[S.view] || GORUNUMLER.dashboard;
  $('#sayfaBaslik').textContent = meta[0]; $('#sayfaAlt').textContent = meta[1];
  const navAktif = S.view === 'detay' ? 'personel' : S.view;
  $$('.navItem').forEach((b) => b.classList.toggle('aktif', b.dataset.view === navAktif));
  for (const [v, m] of Object.entries(GORUNUMLER)) { const el = $('#view' + m[2]); if (el) el.hidden = v !== S.view; }
  $('#btnYazdir').hidden = ['dashboard', 'ayar', 'detay', 'onay', 'guncelleme'].includes(S.view);
  $('#navOnay').hidden = !S.admin;
}
function menuKapat() { $('#uygulama').classList.remove('menuAcik'); $('#btnMenu').setAttribute('aria-expanded', 'false'); }
function menuAcKapa() { const ac = $('#uygulama').classList.toggle('menuAcik'); $('#btnMenu').setAttribute('aria-expanded', ac ? 'true' : 'false'); }

/* ---------- veri akışı ---------- */
async function veriCek() {
  const tur = (veriCek.tur = (veriCek.tur || 0) + 1);
  const ctx = { yil: S.yil, ay: S.ay, subeId: S.subeId, profil: S.profil, view: S.view };
  durumYaz('Yükleniyor…');
  const q = `yil=${ctx.yil}&ay=${ctx.ay}&sube_id=${ctx.subeId}`;
  const diger = ctx.profil === 'resmi' ? 'net' : 'resmi';
  let p, b, k, bd, m;
  try {
    [p, b, k, bd, m] = await Promise.all([
      api(`/personeller?sube_id=${ctx.subeId}&durum=`),
      api(`/bordro?${q}&profil=${ctx.profil}`),
      api(`/kpi?${q}`),
      api(`/bordro?${q}&profil=${diger}`),
      api(`/mevzuat/donem?yil=${ctx.yil}&ay=${ctx.ay}`),
    ]);
  } catch (e) { if (tur === veriCek.tur) { durumYaz(e.message, 'hata'); if ($('#uygulama').hidden === false) bildir(e.message, true); } return; }
  if (tur !== veriCek.tur) return;
  S.personeller = p; S.bordroRows = b.rows; S.toplamlar = b.toplamlar; S.digerBordro = bd; S.kpi = k;
  S.donemMevzuat = m;
  if (S.bs) { S.bs.eksikAyarlar = m.eksikAyarlar || []; S.bs.mevzuatAyarHatalari = m.ayarHatalari || []; }
  try {
    if (ctx.view === 'dashboard') dashboardYaz();
    else if (ctx.view === 'personel') personelYaz();
    else if (ctx.view === 'puantaj') await puantajCek(tur);
    else if (ctx.view === 'izin') await izinYaz(tur);
    else if (ctx.view === 'bordro') bordroYaz();
    else if (ctx.view === 'kidem') await kidemYaz(tur);
    else if (ctx.view === 'ayar') ayarYaz();
    else if (ctx.view === 'onay') await onayYaz(tur);
    else if (ctx.view === 'detay') await detayYaz(tur);
    else if (ctx.view === 'guncelleme') guncellemeYaz();
  } catch (e) { if (tur === veriCek.tur) { durumYaz(e.message, 'hata'); bildir(e.message, true); } return; }
  if (tur !== veriCek.tur) return;
  durumYaz(`${donemBaslik()} · ${subeAdi() || 'Tüm şubeler'} · ${S.personeller.length} personel`);
  if (S.admin) onaySayisiYenile();
  if (ctx.view === 'dashboard' && S.bs?.guncellemeAktif) guncellemeDurumYenile(true);
}

async function gorunumeGit(view) {
  if (!GORUNUMLER[view]) return;
  if (S.view === view) { menuKapat(); return; }
  if (!(await puantajKaydetGerekirse())) return;
  S.view = view; gorunumKur(); menuKapat();
  await veriCek();
}

/* ---------- bordro tazeleme ---------- */
async function bordroTazele(oner, ctx = { yil: S.yil, ay: S.ay, profil: S.profil, subeId: S.subeId }, { sessiz = false } = {}) {
  const c = { ...ctx };
  const ayni = c.yil === S.yil && c.ay === S.ay && c.profil === S.profil && c.subeId === S.subeId;
  let varMi;
  if (ayni && Array.isArray(S.bordroRows)) varMi = S.bordroRows.length > 0;
  else varMi = (await api(`/bordro?yil=${c.yil}&ay=${c.ay}&profil=${c.profil}&sube_id=${c.subeId}`)).rows.length > 0;
  if (!varMi) {
    if (oner && !sessiz) bildir(`${oner} · Bu dönemde ${profilBilgi(c.profil).kisa.toLowerCase()} bordro yok. Önce Maaş Hesapla.`);
    return null;
  }
  const r = await api('/maas-hesapla', { method: 'POST', data: { yil: c.yil, ay: c.ay, profil: c.profil, sube_id: c.subeId } });
  if (!sessiz) {
    if (r.kilitliAtlanan) bildir(`${oner ? oner + ' · ' : ''}${r.kilitliAtlanan} bordro kilitli olduğu için yeniden hesaplanmadı.`, true);
    else if (oner) bildir(`${oner} · ${r.adet} bordro yeniden hesaplandı.`);
  }
  return r;
}

/* ---------- genel bakış ---------- */
function dashboardYaz() {
  const k = S.kpi || {};
  const ad = (S.me?.ad || S.me?.kullanici_adi || '').split(' ')[0] || '';
  $('#dashMerhaba').textContent = `Merhaba, ${ad}`;
  $('#dashDonem').textContent = `${donemBaslik()} · ${subeAdi() || 'Tüm şubeler'}`;
  $('#dashAciklama').textContent = 'Personel, puantaj ve bordro verilerinizin bu dönemki özeti.';
  const kartlar = [
    ['Dönem içi toplam', k.toplam, '', 'Dönem içinde çalışmış veya bu ay girip ayrılmış personel'],
    ['Aktif çalışan', k.calisan, 'olumlu', 'Hâlihazırda çalışan personel'],
    ['İşe giren', k.giren, 'olumlu', 'Bu ay işe giren personel'],
    ['İşten ayrılan', k.ayrilan, 'sicak', 'Bu ay işten ayrılan personel'],
    ['Bay', k.bay, '', 'Bay personel'],
    ['Bayan', k.bayan, 'mor', 'Bayan personel'],
    ['Emekli', k.emekli, '', 'Emekli personel'],
    ['Engelli', k.engelli, '', 'Engelli personel'],
  ];
  $('#dashKpi').innerHTML = kartlar.map(([etiket, deger, sinif, ipucu]) => `<div class="kpiKart ${sinif}" title="${esc(ipucu || etiket)}"><span class="kEtiket">${esc(etiket)}</span><span class="kDeger">${esc(deger ?? 0)}</span></div>`).join('');

  const veriler = { [S.profil]: { rows: S.bordroRows, toplamlar: S.toplamlar } };
  veriler[S.profil === 'resmi' ? 'net' : 'resmi'] = S.digerBordro || { rows: [], toplamlar: {} };
  $('#dashProfilKartlari').innerHTML = ['resmi', 'net'].map((kod) => profilKartHtml(kod, veriler[kod])).join('');

  const eksik = S.bs?.eksikAyarlar || [];
  const resmiRows = veriler.resmi?.rows.length || 0;
  const netRows = veriler.net?.rows.length || 0;
  const satir = (ad2, deger) => `<li><span class="kAd"><svg class="ico"><use href="#ico-check"/></svg>${ad2}</span>${deger}</li>`;
  $('#dashKontrol').innerHTML = `<h3>Dönem kontrol listesi</h3><ul class="kontrolListe">
    ${satir('Resmî bordro ayarları', eksik.length ? `<span class="rozet eksik">${eksik.length} alan eksik</span>` : '<span class="rozet tamam">Hazır</span>')}
    ${satir('Resmî bordro', resmiRows ? `<span class="rozet tamam">${resmiRows} personel hesaplandı</span>` : '<span class="rozet notr">Henüz hesaplanmadı</span>')}
    ${satir('Gayrı resmî bordro', netRows ? `<span class="rozet tamam">${netRows} personel hesaplandı</span>` : '<span class="rozet notr">Henüz hesaplanmadı</span>')}
    ${satir('Personel kaydı', `<span class="rozet notr">${S.personeller.length} kayıt</span>`)}
  </ul>`;
  guncellemeBildirimleriYaz();
}
function profilKartHtml(kod, veri) {
  const p = profilBilgi(kod); const rows = veri?.rows || []; const t = veri?.toplamlar || {};
  const eksik = kod === 'resmi' ? (S.bs?.eksikAyarlar || []).length : 0;
  const kesintiler = (Number(t.sgkIsci) || 0) + (Number(t.issizlik) || 0) + (Number(t.gelirVergisi) || 0) + (Number(t.damga) || 0) + (Number(t.bes) || 0);
  const detay = kod === 'resmi'
    ? `<span>SGK + vergi: <b>${para(kesintiler)} ₺</b></span><span>İşveren maliyeti: <b>${para(t.isverenMaliyet)} ₺</b></span>`
    : `<span>Ek ödeme: <b>${para(t.ekOdeme)} ₺</b></span><span>Kesinti: <b>${para(t.kesinti)} ₺</b></span><span>Avans: <b>${para(t.avans)} ₺</b></span>`;
  return `<div class="profilKart ${kod}">
    <div class="baslikYan"><h3>${esc(p.ad)}</h3><span class="rozet ${kod}">${kod === 'resmi' ? 'Vergili' : 'Vergisiz'}</span></div>
    <p class="pAciklama">${esc(p.aciklama)}</p>
    <span class="buyukEtiket">${kod === 'resmi' ? 'Toplam net hak ediş' : 'Toplam net ödeme'}</span>
    <span class="buyukRakam">${para(t.net)} ₺</span>
    <div class="pDetay"><span><b>${rows.length}</b> bordro</span>${detay}</div>
    <div class="pAlt">${eksik ? `<span class="rozet eksik">${eksik} ayar eksik</span>` : rows.length ? '<span class="rozet tamam">Hesaplandı</span>' : '<span class="rozet notr">Henüz hesaplanmadı</span>'}
      <button type="button" class="btn mini" data-profil-git="${kod}">${kod === 'resmi' ? 'Resmî bordroyu aç →' : 'Gayrı resmî bordroyu aç →'}</button></div>
  </div>`;
}
async function profilIleBordroyaGit(kod) {
  if (!(await puantajKaydetGerekirse())) return;
  S.profil = kod; profilDugmeYaz(); S.view = 'bordro'; gorunumKur(); menuKapat();
  await veriCek();
}

/* ---------- personel ---------- */
const KOLON_PERSONEL = ['Personel', 'Sicil', 'Departman', 'Meslek', 'İşe Giriş', 'İşten Çıkış', 'Net Maaş', 'Brüt Maaş', 'Telefon', ''];
function personelYaz() {
  const calisan = S.personeller.filter((p) => p.durum === 'calisan').length;
  const ayrilan = S.personeller.filter((p) => p.durum !== 'calisan').length;
  $('#sayiCalisan').textContent = calisan; $('#sayiAyrilan').textContent = ayrilan;
  $$('#personelSekmeleri [data-pdurum]').forEach((b) => b.classList.toggle('aktif', b.dataset.pdurum === S.personelDurum));
  const q = S.personelArama.toLocaleLowerCase('tr-TR').trim();
  const liste = S.personeller.filter((p) => {
    const durum = p.durum === 'calisan' ? 'calisan' : 'ayrilan';
    if (durum !== S.personelDurum) return false;
    if (!q) return true;
    return [p.ad_soyad, p.sicil, p.tc_no, p.telefon, p.meslek_adi, p.departman_adi, p.departman_kod].some((v) => String(v || '').toLocaleLowerCase('tr-TR').includes(q));
  });
  const t = $('#tabloPersonel');
  t.innerHTML = `<thead><tr>${KOLON_PERSONEL.map((k, i) => `<th class="${i >= 6 && i <= 7 ? 'sayi' : ''}">${esc(k)}</th>`).join('')}</tr></thead>
    <tbody>${liste.map((p, i) => `<tr class="tiklanabilir" data-id="${p.id}">
      <td><div class="adHucre"><span class="siraNo">${i + 1}</span><div><strong>${esc(p.ad_soyad)}</strong><span class="altYazi">${esc([p.tc_no ? 'TC ' + p.tc_no : '', depAdi(p)].filter(Boolean).join(' · ') || '—')}</span></div></div></td>
      <td>${esc(p.sicil || '—')}</td><td>${esc(depAdi(p) || '—')}</td><td>${esc(p.meslek_adi || '—')}</td>
      <td>${esc(trTarih(p.giris_tarihi) || '—')}</td><td>${esc(trTarih(p.cikis_tarihi) || '—')}</td>
      <td class="sayi">${para(p.net_maas)} ₺</td><td class="sayi">${para(p.brut_maas)} ₺</td><td>${esc(p.telefon || '—')}</td>
      <td><button type="button" class="btn mini" data-personel-ac="${p.id}">Detay</button></td></tr>`).join('')
      || `<tr><td colspan="10" class="bos">${q ? 'Aramanızla eşleşen personel bulunamadı.' : (S.personelDurum === 'ayrilan' ? 'İşten ayrılan personel yok.' : 'Bu şubede henüz personel kaydı yok. “Yeni Personel” ile başlayın.')}</td></tr>`}</tbody>`;
}
const DEGER_ETIKET = { E: 'Erkek', K: 'Kadın', calisan: 'Çalışıyor', ayrilan: 'İşten Ayrılan', Evli: 'Evli', Bekar: 'Bekar', Dul: 'Dul', '': '-' };
const PERSONEL_SEKMELERI = {
  'Kimlik': [['ad_soyad', 'Adı Soyadı', 'text'], ['tc_no', 'TC No', 'text'], ['sicil', 'Sicil No', 'text'], ['cinsiyet', 'Cinsiyet', 'E,K'],
    ['dogum_tarihi', 'Doğum Tarihi', 'date'], ['medeni_durum', 'Medeni Durum', ',Evli,Bekar,Dul'], ['cocuk_sayisi', 'Çocuk Sayısı', 'number'],
    ['engelli_durumu', 'Engelli', 'bool'], ['emekli', 'Emekli (SGK)', 'bool'], ['giris_tarihi', 'İşe Giriş', 'date'],
    ['cikis_tarihi', 'İşten Çıkış', 'date'], ['durum', 'Durum', 'calisan,ayrilan']],
  'Çalışma': [['departman_id', 'Departman', 'departman'], ['meslek_id', 'Meslek', 'meslek'], ['gunluk_calisma_saati', 'Günlük Çalışma Saati', 'number'],
    ['haftalik_calisma_saati', 'Haftalık Çalışma Saati', 'number'], ['asgari_ucretli', 'Asgari Ücretli', 'bool'], ['bes_var', 'BES Var', 'bool']],
  'Ücret': [['net_maas', 'Net Maaş (gayrı resmî)', 'number'], ['brut_maas', 'Brüt Maaş (resmî)', 'number'], ['agi_dahil', 'AGI dahil (eski dönem)', 'bool']],
  'İletişim': [['telefon', 'Telefon', 'text'], ['adres', 'Adres', 'textarea'], ['banka_adi', 'Banka', 'text'], ['iban', 'IBAN', 'text']],
  'Not': [['not_text', 'Açıklama', 'textarea']],
};
function personelFormHtml(p) {
  const sekmeler = Object.keys(PERSONEL_SEKMELERI);
  const alanHtml = (ad) => PERSONEL_SEKMELERI[ad].map(([k, etiket, tip]) => {
    const v = p[k] ?? '';
    if (tip === 'departman' || tip === 'meslek') {
      const opts = S.bs[tip + (tip === 'meslek' ? 'ler' : 'lar')] || [];
      return `<label>${esc(etiket)}<select name="${k}"><option value="">— Seçin —</option>${opts.map((o) => `<option value="${o.id}" ${o.id == v ? 'selected' : ''}>${esc(o.kod ? o.kod + ' - ' : '')}${esc(o.adi)}</option>`).join('')}</select></label>`;
    }
    if (tip.includes(',') && !['number', 'date'].includes(tip)) {
      const o = tip.split(',');
      return `<label>${esc(etiket)}<select name="${k}">${o.map((x) => `<option value="${esc(x)}" ${x === v ? 'selected' : ''}>${esc(DEGER_ETIKET[x] || x || '-')}</option>`).join('')}</select></label>`;
    }
    if (tip === 'bool') return `<label class="tikli"><input type="checkbox" name="${k}" ${+v ? 'checked' : ''}> ${esc(etiket)}</label>`;
    if (tip === 'textarea') return `<label class="genis">${esc(etiket)}<textarea name="${k}" rows="3">${esc(v)}</textarea></label>`;
    return `<label>${esc(etiket)}<input type="${tip}" name="${k}" value="${esc(v)}" ${tip === 'number' ? 'step="any"' : ''}></label>`;
  }).join('');
  return `<div class="modalSekme">${sekmeler.map((s, i) => `<button type="button" class="sekme ${i === 0 ? 'aktif' : ''}" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    ${sekmeler.map((s, i) => `<div class="formGrid" data-panel="${esc(s)}" ${i ? 'hidden' : ''}>${alanHtml(s)}${s === 'Ücret' ? `<label>Ücret geçerlilik tarihi<input type="date" name="ucret_gecerlilik_tarihi" value="${esc(p.id ? bugunYerel() : (p.giris_tarihi || bugunYerel()))}"><span class="minik">Maaş değişirse bu tarihle ücret geçmişine eklenir.</span></label>` : ''}</div>`).join('')}
    <div class="formNot">Resmî bordro brüt maaş üzerinden, gayrı resmî bordro net maaş üzerinden hesaplanır. Boş bırakılan günler puantajda tam maaş kabul edilir.</div>`;
}
async function kaydetPersonel(id, g) {
  const data = {};
  for (const [k, v] of Object.entries(g)) data[k] = v.type === 'checkbox' ? (v.checked ? 1 : 0) : v.type === 'number' ? (v.value === '' ? null : +v.value) : v.value;
  if (!String(data.ad_soyad || '').trim()) throw new Error('Ad Soyad zorunlu.');
  if (id) await api('/personel/' + id, { method: 'PUT', data }); else await api('/personel', { method: 'POST', data: { ...data, sube_id: S.subeId } });
  await veriCek(); bildir(id ? 'Personel güncellendi.' : 'Personel eklendi.');
}
function personelModal(id) {
  const p = S.personeller.find((x) => x.id === id) || {};
  acModal({
    baslik: p.ad_soyad || 'Personel', altBaslik: [p.sicil, depAdi(p)].filter(Boolean).join(' · '), govde: personelFormHtml(p), onSave: (g) => kaydetPersonel(id, g), saveText: 'Kaydet', genis: true,
    onDelete: async () => {
      await api('/personel/' + id, { method: 'DELETE' });
      if (S.view === 'detay' && S.detayId === id) { S.view = 'personel'; gorunumKur(); }
      await veriCek(); bildir('Personel kaydı silindi.');
    },
  });
}
function yeniPersonelAc() {
  const p = { durum: 'calisan', cinsiyet: 'E', gunluk_calisma_saati: 8, haftalik_calisma_saati: 45, agi_dahil: 1 };
  acModal({ baslik: 'Yeni Personel', altBaslik: S.subeId ? subeAdi() : 'Şube seçilmedi', govde: personelFormHtml(p), onSave: (g) => kaydetPersonel(0, g), saveText: 'Personel Ekle', genis: true });
}

/* ---------- personel detay / ücret geçmişi / bordro karşılaştırması ---------- */
async function personelDetayAc(id) {
  if (!(await puantajKaydetGerekirse())) return;
  S.detayId = id; S.view = 'detay'; gorunumKur(); menuKapat();
  await veriCek();
}
function hizmetMetni(giris) {
  if (!giris) return '—';
  const g = new Date(giris), r = new Date(bugunYerel());
  if (Number.isNaN(g.getTime()) || r < g) return '—';
  let ay = (r.getFullYear() - g.getFullYear()) * 12 + (r.getMonth() - g.getMonth());
  if (r.getDate() < g.getDate()) ay--;
  if (ay < 0) ay = 0;
  return `${Math.floor(ay / 12)} yıl ${ay % 12} ay`;
}
function durumRozeti(durum) {
  const d = durum || 'bekliyor';
  const ad = d === 'onaylandi' ? 'Onaylandı' : d === 'reddedildi' ? 'Reddedildi' : 'Onay bekliyor';
  return `<span class="rozet ${esc(d)}">${esc(ad)}</span>`;
}
function ozetNesne(hucreler) {
  const o = { eksikSaat: 0, eksikGun: 0, puantajGunu: 0, calisilan: 0, haftaTatili: 0, bayram: 0, ucretsiz: 0, rapor: 0, yillik: 0, devamsiz: 0, mazeret: 0, fm1: 0, fm2: 0, bayramSaat: 0 };
  for (const h of Object.values(hucreler || {})) {
    if (h.durum === 'C') { o.calisilan++; o.puantajGunu++; }
    if (h.durum === 'B') { o.bayram++; o.puantajGunu++; }
    if (h.durum === 'T') o.haftaTatili++;
    if (h.durum === 'Y') { o.yillik++; o.puantajGunu++; }
    if (h.durum === 'S') { o.rapor++; o.puantajGunu++; }
    if (h.durum === 'U') { o.ucretsiz++; o.eksikGun++; }
    if (h.durum === 'M') { o.devamsiz++; o.eksikGun++; }
    if (h.durum === 'D') { o.mazeret++; o.puantajGunu++; if (S.ayar.mazeret_ucretli === '0') o.eksikGun++; }
    o.eksikSaat += +h.eksik_saat || 0; o.fm1 += +h.fm1_saat || 0; o.fm2 += +h.fm2_saat || 0; o.bayramSaat += +h.bayram_saat || 0;
  }
  return o;
}
function karsilastirmaKartHtml(kod, r) {
  const ad = kod === 'resmi' ? 'Resmî Bordro' : 'Gayrı Resmî Bordro';
  const bas = `<div class="karsilastirmaKart ${kod}"><h4>${ad}<span class="rozet ${kod}">${kod === 'resmi' ? 'Vergili · SGK' : 'Vergisiz · net'}</span></h4>`;
  if (!r) return `${bas}<div class="kBos">Bu dönem için hesaplanmadı.<br><button type="button" class="btn mini" data-detay-hesapla="${kod}">Bu türü hesapla</button></div></div>`;
  const netToplam = kod === 'resmi' ? (Number(r.net_odenecek) || 0) : (Number(r.net_odenecek) || 0) + (Number(r.avans_toplam) || 0);
  const satir = (a, v) => `<div class="kSatir"><span>${a}</span><b>${para(v)} ₺</b></div>`;
  const detay = kod === 'resmi'
    ? satir('Hakediş', r.hakedis) + satir('SGK + işsizlik', (+r.sgk_isci || 0) + (+r.issizlik || 0)) + satir('Gelir vergisi', r.gelir_vergisi) + satir('Damga vergisi', r.damga_vergisi) + satir('BES', r.bes_tutari) + satir('İşveren maliyeti', r.isveren_maliyet)
    : satir('Hakediş', r.hakedis) + satir('Kesinti', r.kesinti_toplam) + satir('Avans', r.avans_toplam) + satir('Elden kalan', r.elden_odenecek);
  return `${bas}<span class="kEtiket">Toplam net (avans öncesi)</span><span class="kNet">${para(netToplam)} ₺</span>${detay}</div>`;
}
async function detayYaz(tur = null) {
  const p = S.personeller.find((x) => x.id === S.detayId);
  if (!p) { $('#detayIcerik').innerHTML = '<div class="kart bos">Personel kaydı bulunamadı. Listeye dönün.</div>'; return; }
  const [ucretCev, kars, izinler, bakiye, puantaj] = await Promise.all([
    api(`/personel/${p.id}/ucret-gecmisi`),
    api(`/personel/${p.id}/karsilastir?yil=${S.yil}&ay=${S.ay}`),
    api(`/izinler?personel_id=${p.id}`),
    p.durum === 'calisan' ? api(`/izin-bakiye?yil=${S.yil}&sube_id=${S.subeId}`) : Promise.resolve(null),
    api(`/puantaj?yil=${S.yil}&ay=${S.ay}&sube_id=${S.subeId}`),
  ]);
  if (tur !== null && tur !== veriCek.tur) return;
  S.detay = { ucretler: ucretCev.satirlar || [], karsilastir: kars, izinler: Array.isArray(izinler) ? izinler : [], bakiye: bakiye?.satirlar?.find((r) => r.id === p.id) || null, puantaj };
  const ilk = (p.ad_soyad || '?').trim().split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toLocaleUpperCase('tr-TR');
  const oz = ozetNesne(puantaj.hucreler?.[p.id] || {});
  const bakiyeKart = S.detay.bakiye ? `<div class="kpiKart olumlu"><span class="kEtiket">Kalan yıllık izin (${S.yil})</span><span class="kDeger">${S.detay.bakiye.kalan}</span><span class="kAlt">${S.detay.bakiye.toplam_hak} gün hak · ${S.detay.bakiye.kullanilan} gün kullanılan</span></div>` : '';
  $('#detayIcerik').innerHTML = `<div class="kart detayHero">
      <div class="detayKimlik"><span class="detayAvatar">${esc(ilk)}</span><div><h2>${esc(p.ad_soyad)} ${p.durum === 'calisan' ? '<span class="rozet tamam">Çalışıyor</span>' : '<span class="rozet notr">İşten ayrıldı</span>'}</h2>
        <p class="detayAlt">${esc([p.sicil, depAdi(p), p.meslek_adi].filter(Boolean).join(' · ') || '—')}</p>
        <div class="detayCipleri">${p.telefon ? `<span>☎ ${esc(p.telefon)}</span>` : ''}${p.giris_tarihi ? `<span>İşe giriş: ${esc(trTarih(p.giris_tarihi))}</span>` : ''}${p.cikis_tarihi ? `<span>Çıkış: ${esc(trTarih(p.cikis_tarihi))}</span>` : ''}<span>Hizmet: ${esc(hizmetMetni(p.giris_tarihi))}</span></div></div></div>
      <div class="detayUcret"><div><span>Net Maaş (gayrı resmî)</span><strong>${para(p.net_maas)} ₺</strong></div><div><span>Brüt Maaş (resmî)</span><strong>${para(p.brut_maas)} ₺</strong></div></div>
    </div>
    <div class="kpiGrid detayKpi">
      <div class="kpiKart"><span class="kEtiket">Bu ay puantaj günü</span><span class="kDeger">${oz.puantajGunu}</span></div>
      <div class="kpiKart olumlu"><span class="kEtiket">Bu ay çalışılan gün</span><span class="kDeger">${oz.calisilan}</span></div>
      <div class="kpiKart sicak"><span class="kEtiket">Bu ay eksik saat</span><span class="kDeger">${saat(oz.eksikSaat)}</span></div>
      ${bakiyeKart}
    </div>
    <div class="kart"><div class="detayKartBaslik"><h3>Bordro Karşılaştırması · ${esc(donemBaslik())}</h3><span class="minik">Aynı personel, aynı dönem — iki bordro türü yan yana</span></div>
      <div class="karsilastirmaGrid">${karsilastirmaKartHtml('resmi', kars.resmi)}<div class="farkKutu"><span>Net fark<br>Resmî − Gayrı Resmî</span><b>${kars.resmi && kars.net ? `${((+kars.resmi.net_odenecek || 0) - ((+kars.net.net_odenecek || 0) + (+kars.net.avans_toplam || 0))) >= 0 ? '+' : ''}${para((+kars.resmi.net_odenecek || 0) - ((+kars.net.net_odenecek || 0) + (+kars.net.avans_toplam || 0)))} ₺` : '—'}</b></div>${karsilastirmaKartHtml('net', kars.net)}</div>
      <div class="minik" style="margin-top:8px">Resmî tarafta net hak ediş avans öncesidir. Gayrı resmî taraftaki “net ödenen” avansı düşülmüş tutardır; karşılaştırmada her iki tarafın avans öncesi toplam neti kullanılır.</div>
    </div>
    <div class="detayIkiKolon">
      <div class="kart"><div class="detayKartBaslik"><h3>Ücret Geçmişi</h3><button type="button" class="btn mini" data-detay-ucret-ekle="1">+ Ücret Kaydı Ekle</button></div>
        <div class="tabloSar kisa"><table class="veri tabloKucuk"><thead><tr><th>Geçerlilik</th><th class="sayi">Net Maaş</th><th class="sayi">Brüt Maaş</th><th>Kaynak</th><th>Açıklama</th></tr></thead>
        <tbody>${S.detay.ucretler.map((u) => `<tr><td>${esc(trTarih(u.gecerlilik_tarihi) || '—')}</td><td class="sayi">${para(u.net_maas)} ₺</td><td class="sayi">${para(u.brut_maas)} ₺</td><td>${esc(u.kaynak || '—')}</td><td>${esc(u.aciklama || '—')}</td></tr>`).join('') || '<tr><td colspan="5" class="bos">Ücret geçmişi kaydı yok.</td></tr>'}</tbody></table></div>
        <div class="minik" style="margin-top:8px">Ücret alanları personel kartından değiştirildiğinde otomatik kayıt eklenir; eski kayıtları buradan elle de ekleyebilirsiniz.</div>
      </div>
      <div class="kart"><div class="detayKartBaslik"><h3>İzin Kayıtları</h3><span class="minik">${S.detay.izinler.length} kayıt</span></div>
        <div class="tabloSar kisa"><table class="veri tabloKucuk"><thead><tr><th>Tür</th><th>Başlangıç</th><th>Bitiş</th><th class="sayi">Gün</th><th>Durum</th></tr></thead>
        <tbody>${S.detay.izinler.map((r) => `<tr><td>${esc(r.tur)}</td><td>${esc(trTarih(r.baslangic))}</td><td>${esc(trTarih(r.bitis))}</td><td class="sayi">${esc(r.gun_sayisi)}</td><td>${durumRozeti(r.durum)}</td></tr>`).join('') || '<tr><td colspan="5" class="bos">İzin kaydı yok.</td></tr>'}</tbody></table></div>
      </div>
    </div>
    <div class="kart"><div class="detayKartBaslik"><h3>${esc(donemBaslik())} Puantaj Özeti</h3></div>
      <div class="miniOzet"><span class="cip"><b>${oz.calisilan}</b> çalışılan gün</span><span class="cip"><b>${oz.haftaTatili}</b> hafta tatili</span><span class="cip"><b>${oz.yillik}</b> yıllık izin</span><span class="cip"><b>${oz.rapor}</b> rapor</span><span class="cip"><b>${oz.ucretsiz}</b> ücretsiz</span><span class="cip"><b>${oz.devamsiz}</b> devamsız</span><span class="cip"><b>${oz.mazeret}</b> mazeret</span><span class="cip"><b>${saat(oz.fm1)}</b> sa FM1</span><span class="cip"><b>${saat(oz.fm2)}</b> sa FM2</span><span class="cip"><b>${saat(oz.bayramSaat)}</b> sa bayram mesaisi</span></div>
    </div>`;
}
function ucretGecmisiModalAc() {
  const p = S.personeller.find((x) => x.id === S.detayId); if (!p) return;
  const govde = `<div class="formGrid">
    <label>Geçerlilik tarihi<input type="date" name="gecerlilik_tarihi" value="${bugunYerel()}"></label>
    <label>Net Maaş (TL)<input type="number" step="0.01" min="0" name="net_maas" value="${Number(p.net_maas) || 0}"></label>
    <label>Brüt Maaş (TL)<input type="number" step="0.01" min="0" name="brut_maas" value="${Number(p.brut_maas) || 0}"></label>
    <label class="genis">Açıklama<input name="aciklama" placeholder="Örn. yıllık zam, terfi, düzeltme"></label>
    <div class="formNot genis">Bu kayıt yalnızca ücret geçmişine eklenir; personel kartındaki güncel maaşı değiştirmez. Güncel maaşı değiştirmek için “Personeli Düzenle”yi kullanın.</div></div>`;
  acModal({
    baslik: 'Ücret Geçmişi Kaydı Ekle', altBaslik: p.ad_soyad, govde, saveText: 'Kaydet', genis: true,
    onSave: async (g) => {
      const net = Number(g.net_maas.value) || 0, brut = Number(g.brut_maas.value) || 0;
      if (net === 0 && brut === 0) throw new Error('Net veya brüt maaş girilmelidir.');
      await api(`/personel/${p.id}/ucret-gecmisi`, { method: 'POST', data: { gecerlilik_tarihi: g.gecerlilik_tarihi.value, net_maas: net, brut_maas: brut, aciklama: g.aciklama.value } });
      await veriCek(); bildir('Ücret geçmişi kaydı eklendi.');
    },
  });
}
async function detayHesapla(profil) {
  try {
    const r = await api('/maas-hesapla', { method: 'POST', data: { yil: S.yil, ay: S.ay, profil, sube_id: S.subeId } });
    bildir(`${r.adet} ${profil === 'resmi' ? 'resmî' : 'gayrı resmî'} bordro hesaplandı.`);
    await veriCek();
  } catch (e) { bildir(e.message, true); }
}

/* ---------- puantaj ---------- */
async function puantajCek(tur = null) {
  const ctx = { yil: S.yil, ay: S.ay, subeId: S.subeId, profil: S.profil };
  const data = await api(`/puantaj?yil=${ctx.yil}&ay=${ctx.ay}&sube_id=${ctx.subeId}`);
  if (tur !== null && tur !== veriCek.tur) return;
  const gunSayisi = new Date(ctx.yil, ctx.ay, 0).getDate();
  S.puantaj = { ...data, ...ctx, gunSayisi, kirli: new Set(), secili: new Set() };
  const P = S.puantaj;
  $('#puantajLegend').innerHTML = S.bs.izinKodlari.filter((k) => k.kod).map((k) => `<span class="legendChip kod-${esc(k.kod)}">${esc(k.kod)} = ${esc(k.ad)}</span>`).join('') + '<span class="legendNot">Tek tık: durum değiştir · Çift tık: saat / not</span>';
  const gunBaslik = [];
  for (let g = 1; g <= gunSayisi; g++) {
    const tatil = [0, 6].includes(new Date(ctx.yil, ctx.ay - 1, g).getDay());
    gunBaslik.push(`<th class="gunBaslik ${tatil ? 'haftaSonu' : ''}" title="${g} ${AYNAMES[ctx.ay - 1]}">${g}</th>`);
  }
  const ozetBasliklar = [['eksikSaat', 'Eksik sa'], ['eksikGun', 'Eksik gün'], ['puantajGunu', 'P.Gün'], ['calisilan', 'Ç.Gün'], ['haftaTatili', 'H.Tatili'], ['bayram', 'Bayram'], ['ucretsiz', 'Ücretsiz'], ['rapor', 'Rapor'], ['yillik', 'Yıllık iz'], ['devamsiz', 'Devamsız'], ['mazeret', 'Mazeret'], ['fm1', 'FM1'], ['bayramSaat', 'Bay. mesai'], ['fm2', 'FM2']];
  const t = $('#tabloPuantaj');
  t.innerHTML = `<thead><tr><th class="sab"><input type="checkbox" id="puantajTumSec" title="Tüm personeli seç" aria-label="Tüm personeli seç"> Personel</th>${gunBaslik.join('')}${ozetBasliklar.map(([k, ad2]) => `<th class="ozet ozetBaslik" title="${esc(ad2)}">${esc(ad2)}</th>`).join('')}</tr></thead>
    <tbody>${P.personeller.map((p, i) => {
      const satir = P.hucreler[p.id] || {};
      const gunler = [];
      for (let g = 1; g <= gunSayisi; g++) {
        const h = satir[g] || BOS_HUCRE(); const tatil = [0, 6].includes(new Date(ctx.yil, ctx.ay - 1, g).getDay());
        const kod = h.durum || ''; const gecerli = S.bs.izinKodlari.some((x) => x.kod === kod);
        gunler.push(`<td class="gun ${tatil ? 'haftaSonu' : ''} ${gecerli && kod ? 'kod-' + kod : ''}" data-p="${p.id}" data-g="${g}" data-tatil="${tatil ? '1' : '0'}" title="${esc(kod ? kodAdi(kod) : '')}">${esc(kod)}</td>`);
      }
      return `<tr data-p="${p.id}"><td class="sab"><div class="adHucre"><input type="checkbox" class="secimKutu" data-p="${p.id}" aria-label="${esc(p.ad_soyad)} seç"><span class="siraNo">${i + 1}</span><div><strong>${esc(p.ad_soyad)}</strong><span class="altYazi">${esc([p.sicil, p.tc_no].filter(Boolean).join(' · ') || '—')}</span></div></div></td>${gunler.join('')}
        ${ozetBasliklar.map(([k]) => `<td class="ozet" data-k="${k}">0</td>`).join('')}</tr>`;
    }).join('') || `<tr><td colspan="${gunSayisi + 15}" class="bos">Bu dönemde puantaj listesinde personel yok.</td></tr>`}</tbody>`;
  const govde = t.querySelector('tbody');
  let bekleyen = null;
  govde.querySelectorAll('td.gun').forEach((td) => {
    td.onclick = (ev) => {
      if (ev.detail > 1) { if (bekleyen) { clearTimeout(bekleyen.t); bekleyen = null; } saatModal(td); return; }
      if (bekleyen) clearTimeout(bekleyen.t);
      bekleyen = { td, t: setTimeout(() => { bekleyen = null; if (td.isConnected) donguDegistir(td); }, 230) };
    };
  });
  govde.querySelectorAll('tr[data-p]').forEach(ozetHesapla);
  kayitDurumuYaz();
}
function hucreSatiri(pid, g) {
  const P = S.puantaj; P.hucreler[pid] ||= {}; P.hucreler[pid][g] ||= BOS_HUCRE(); return P.hucreler[pid][g];
}
function hucreYaz(td, h) {
  const kod = h.durum || ''; const gecerli = S.bs.izinKodlari.some((x) => x.kod === kod);
  td.textContent = kod;
  td.className = 'gun' + (td.dataset.tatil === '1' ? ' haftaSonu' : '') + (gecerli && kod ? ' kod-' + kod : '');
  td.title = kod ? kodAdi(kod) : '';
}
function donguDegistir(td) {
  const h = hucreSatiri(td.dataset.p, td.dataset.g); const i = DONGU.indexOf(h.durum || '');
  h.durum = DONGU[(i + 1) % DONGU.length];
  hucreYaz(td, h); markDirty(td.dataset.p); ozetHesapla(td.closest('tr')); kayitDurumuYaz();
}
function markDirty(pid) { if (S.puantaj) S.puantaj.kirli.add(+pid); }
function kayitDurumuYaz() {
  if (!S.puantaj) return;
  const n = S.puantaj.kirli.size; const btn = $('#btnPuantajKaydet');
  $('#puantajDurum').textContent = n ? `${n} personelde kaydedilmemiş değişiklik var` : 'Tüm değişiklikler kaydedildi';
  $('#puantajDurum').classList.toggle('kirli', n > 0); btn.disabled = n === 0; btn.classList.toggle('kirli', n > 0);
  const P = S.puantaj;
  const sec = P.secili?.size || 0;
  $('#puantajOzet').innerHTML = `<span class="cip"><b>${P.personeller.length}</b> personel</span><span class="cip"><b>${P.gunSayisi}</b> gün</span><span class="cip">${S.ayar.mazeret_ucretli === '0' ? 'Mazeret izni ücretsiz sayılıyor' : 'Mazeret izni ücretli sayılıyor'}</span>${sec ? `<span class="cip"><b>${sec}</b> personel seçili</span>` : '<span class="cip">Sağ tık: toplu işlem menüsü</span>'}${n ? `<span class="cip uyari"><b>${n}</b> personel kaydedilmedi</span>` : ''}`;
  const tum = $('#puantajTumSec'); if (tum) { tum.checked = P.personeller.length > 0 && sec === P.personeller.length; tum.indeterminate = sec > 0 && sec < P.personeller.length; }
}
function ozetHesapla(tr) {
  const pid = tr.dataset.p; const hucreler = S.puantaj.hucreler[pid] || {};
  const o = ozetNesne(hucreler);
  tr.querySelectorAll('td.ozet').forEach((td) => { const k = td.dataset.k; td.textContent = ['fm1', 'fm2', 'bayramSaat', 'eksikSaat'].includes(k) ? saat(o[k]) : o[k]; });
}
function saatModal(td) {
  const h = hucreSatiri(td.dataset.p, td.dataset.g);
  const p = S.puantaj.personeller.find((x) => x.id == td.dataset.p) || {};
  const durumSecenekleri = S.bs.izinKodlari.map((k) => `<option value="${esc(k.kod)}" ${(h.durum || '') === k.kod ? 'selected' : ''}>${esc(k.kod ? k.kod + ' — ' + k.ad : '(boş)')}</option>`).join('');
  const govde = `<div class="formGrid">
    <label>Gün durumu<select name="durum">${durumSecenekleri}</select></label>
    <label>Eksik Saat<input type="number" step="0.25" min="0" name="eksik_saat" value="${+h.eksik_saat || 0}"></label>
    <label>FM1 Saat<input type="number" step="0.25" min="0" name="fm1_saat" value="${+h.fm1_saat || 0}"></label>
    <label>FM2 Saat<input type="number" step="0.25" min="0" name="fm2_saat" value="${+h.fm2_saat || 0}"></label>
    <label>Bayram Mesai Saat<input type="number" step="0.25" min="0" name="bayram_saat" value="${+h.bayram_saat || 0}"></label>
    <label class="genis">Not<input name="aciklama" value="${esc(h.aciklama || '')}"></label></div>`;
  acModal({
    baslik: `${p.ad_soyad || 'Personel'} · ${td.dataset.g} ${AYNAMES[S.ay - 1]} ${S.yil}`, altBaslik: 'Gün durumu ve saat girişi', govde, saveText: 'Uygula',
    onSave: (g) => {
      h.durum = g.durum.value; for (const k of ['eksik_saat', 'fm1_saat', 'fm2_saat', 'bayram_saat']) h[k] = Math.max(0, +g[k].value || 0);
      h.aciklama = g.aciklama.value; hucreYaz(td, h); markDirty(td.dataset.p); ozetHesapla(td.closest('tr')); kayitDurumuYaz();
    },
  });
}
async function puantajKaydetGerekirse() {
  if (!S.puantaj || !S.puantaj.kirli?.size) return true;
  try { await puantajKaydet(); return true; } catch (e) { bildir(e.message, true); return false; }
}
async function puantajKaydet() {
  const P = S.puantaj; if (!P || !P.kirli?.size) return;
  const ids = [...P.kirli];
  const satirlar = ids.map((pid) => ({ personel_id: +pid, gunler: Object.entries(P.hucreler[pid] || {}).map(([g, h]) => ({ gun: +g, ...h })) }));
  await api('/puantaj', { method: 'PUT', data: { yil: P.yil, ay: P.ay, satirlar } });
  P.kirli.clear(); kayitDurumuYaz();
  try { await bordroTazele('Puantaj kaydedildi', { yil: P.yil, ay: P.ay, profil: P.profil, subeId: P.subeId }); }
  catch (e) { bildir('Puantaj kaydedildi, ancak bordro güncellenemedi: ' + e.message, true); }
}

/* ---------- puantaj: seçim, toplu işlemler, sağ tık menüsü ---------- */
function seciliPuantajPidleri() { return S.puantaj ? [...S.puantaj.secili] : []; }
function tumPuantajPidleri() { return S.puantaj ? S.puantaj.personeller.map((p) => p.id) : []; }
function topluDurumUygula(pidler, mod) {
  const P = S.puantaj; if (!P) return 0;
  let degisen = 0;
  const benzersiz = [...new Set((pidler || []).map(Number))];
  for (const pid of benzersiz) {
    const tr = $(`#tabloPuantaj tr[data-p="${pid}"]`);
    const onceki = JSON.stringify(P.hucreler[pid] || {});
    if (mod === 'temizle') { P.hucreler[pid] = {}; }
    else {
      for (let g = 1; g <= P.gunSayisi; g++) {
        const tatil = [0, 6].includes(new Date(P.yil, P.ay - 1, g).getDay());
        const mevcut = P.hucreler[pid]?.[g];
        if (mod === 'geldi') { const h = hucreSatiri(pid, g); h.durum = tatil ? 'T' : 'C'; }
        else if (mod === 'isGunu') { if (!mevcut || !mevcut.durum) { const h = hucreSatiri(pid, g); h.durum = tatil ? 'T' : 'C'; } }
        else if (mod === 'bosC') { if (!mevcut || !mevcut.durum) { const h = hucreSatiri(pid, g); h.durum = 'C'; } }
      }
    }
    if (JSON.stringify(P.hucreler[pid] || {}) !== onceki) {
      degisen++; markDirty(pid);
      if (tr) {
        const satir = P.hucreler[pid] || {};
        tr.querySelectorAll('td.gun').forEach((td) => hucreYaz(td, satir[+td.dataset.g] || BOS_HUCRE()));
        ozetHesapla(tr);
      }
    }
  }
  if (degisen) kayitDurumuYaz();
  return degisen;
}
function puantajHizli(mod) {
  if (!S.puantaj?.personeller?.length) return bildir('Bu dönemde puantaj listesinde personel yok.', true);
  const pidler = tumPuantajPidleri();
  if (mod === 'isGunu') {
    const n = topluDurumUygula(pidler, 'isGunu');
    bildir(n ? `${n} personelin iş günleri dolduruldu (hafta içi C, hafta sonu T). Kaydetmeyi unutmayın.` : 'Doldurulacak boş gün yok.');
  } else if (mod === 'bosC') {
    const n = topluDurumUygula(pidler, 'bosC');
    bildir(n ? `${n} personelin boş hücreleri C yapıldı. Kaydetmeyi unutmayın.` : 'Doldurulacak boş hücre yok.');
  }
}
function sagMenuKapat() { const m = $('#sagMenu'); if (m) m.hidden = true; }
function sagMenuAc(x, y, pid) {
  const P = S.puantaj; if (!P) return;
  S.sagMenuPid = pid;
  const sec = P.secili?.size || 0;
  const m = $('#sagMenu');
  m.innerHTML = `<div class="menuBaslik">Bu personel</div>
    <button type="button" role="menuitem" data-cm="tek-geldi">Bu personeli geldi yap <span class="kisayol">iş günü C · hafta sonu T</span></button>
    <button type="button" role="menuitem" data-cm="tek-temizle">Bu personeli temizle <span class="kisayol">tüm günler</span></button>
    <div class="menuAyrac"></div>
    <div class="menuBaslik">Seçili personel (${sec})</div>
    <button type="button" role="menuitem" data-cm="secili-geldi" ${sec ? '' : 'disabled'}>Seçili personeli geldi yap</button>
    <button type="button" role="menuitem" data-cm="secili-temizle" ${sec ? '' : 'disabled'}>Seçili personeli temizle</button>
    <div class="menuAyrac"></div>
    <div class="menuBaslik">Tüm personel (${P.personeller.length})</div>
    <button type="button" role="menuitem" data-cm="tumu-geldi">Tümünü geldi yap</button>
    <button type="button" role="menuitem" data-cm="tumu-temizle">Tümünü temizle</button>
    <div class="menuAyrac"></div>
    <button type="button" role="menuitem" data-cm="kapat">Menüyü kapat <span class="kisayol">Esc</span></button>`;
  m.hidden = false;
  m.style.left = Math.max(6, Math.min(x, window.innerWidth - m.offsetWidth - 8)) + 'px';
  m.style.top = Math.max(6, Math.min(y, window.innerHeight - m.offsetHeight - 8)) + 'px';
}
function sagMenuEylemi(eylem, pid) {
  const P = S.puantaj; if (!P) return;
  if (eylem === 'kapat') return;
  if (eylem === 'tek-geldi') { const n = topluDurumUygula([pid], 'geldi'); if (n) bildir('Personel geldi yapıldı; kaydetmeyi unutmayın.'); return; }
  if (eylem === 'tek-temizle') { if (!confirm('Bu personelin tüm günleri, saatleri ve notları temizlensin mi?')) return; const n = topluDurumUygula([pid], 'temizle'); if (n) bildir('Personel puantajı temizlendi; kaydetmeyi unutmayın.'); return; }
  const sec = seciliPuantajPidleri();
  if (eylem === 'secili-geldi') { if (!sec.length) return; const n = topluDurumUygula(sec, 'geldi'); if (n) bildir(`${n} seçili personel geldi yapıldı; kaydetmeyi unutmayın.`); return; }
  if (eylem === 'secili-temizle') { if (!sec.length) return; if (!confirm(`${sec.length} seçili personelin tüm puantaj hücreleri temizlensin mi?`)) return; const n = topluDurumUygula(sec, 'temizle'); if (n) bildir(`${n} seçili personelin puantajı temizlendi; kaydetmeyi unutmayın.`); return; }
  if (eylem === 'tumu-geldi') { const n = topluDurumUygula(tumPuantajPidleri(), 'geldi'); if (n) bildir(`Tüm personel (${n}) geldi yapıldı; kaydetmeyi unutmayın.`); return; }
  if (eylem === 'tumu-temizle') { if (!confirm('Tüm personelin bu ayki günleri, saatleri ve notları temizlensin mi?')) return; const n = topluDurumUygula(tumPuantajPidleri(), 'temizle'); if (n) bildir('Tüm personelin puantajı temizlendi; kaydetmeyi unutmayın.'); return; }
}

/* ---------- izin ---------- */
async function onaySayisiYenile() {
  if (!S.admin) { $('#navOnay').hidden = true; return; }
  $('#navOnay').hidden = false;
  try {
    const r = await api('/onay-sayisi'); S.bekleyenSayisi = r.bekleyen;
    $('#onayRozet').hidden = !r.bekleyen; $('#onayRozet').textContent = r.bekleyen;
  } catch { /* sessizce geç */ }
}
function izinIslemleriHtml(r) {
  const parcalar = [];
  if (S.admin && r.durum === 'bekliyor') parcalar.push(`<button type="button" class="btn mini" data-izin-onay="${r.id}">Onayla</button>`, `<button type="button" class="btn mini tehlike" data-izin-red="${r.id}">Reddet</button>`);
  if (S.admin || (r.durum === 'bekliyor' && r.olusturan_id === S.me?.id)) parcalar.push(`<button type="button" class="btn mini tehlike" data-izin-sil="${r.id}">Sil</button>`);
  return parcalar.length ? `<span class="onayIslem">${parcalar.join('')}</span>` : '—';
}
async function izinYaz(tur = null) {
  const [rows, bak] = await Promise.all([
    api(`/izinler?sube_id=${S.subeId}&yil=${S.yil}&ay=${S.ay}`),
    api(`/izin-bakiye?sube_id=${S.subeId}&yil=${S.yil}`),
  ]);
  if (tur !== null && tur !== veriCek.tur) return;
  $('#btnIzinDevri').hidden = !S.admin;
  $('#bakiyeYil').textContent = `${bak.yil} · standart hak ${bak.hak} gün + devir/ek hak`;
  $('#tabloIzinBakiye').innerHTML = `<thead><tr><th>Personel</th><th>Sicil</th><th class="sayi">Standart</th><th class="sayi">Devir</th><th class="sayi">Ek</th><th class="sayi">Toplam Hak</th><th class="sayi">Kullanılan</th><th class="sayi">Bekleyen</th><th class="sayi">Kalan</th></tr></thead>
    <tbody>${bak.satirlar.map((r, i) => `<tr><td><span class="siraNo">${i + 1}</span> &nbsp;${esc(r.ad_soyad)}</td><td>${esc(r.sicil || '—')}</td>
      <td class="sayi">${esc(bak.hak)}</td><td class="sayi">${esc(r.devir)}</td><td class="sayi">${esc(r.ek)}</td><td class="sayi"><b>${esc(r.toplam_hak)}</b></td><td class="sayi">${esc(r.kullanilan)}</td><td class="sayi">${r.bekleyen ? `<span class="rozet bekliyor">${esc(r.bekleyen)}</span>` : '0'}</td><td class="sayi ${r.kalan < 0 ? 'negatif' : ''}"><b>${esc(r.kalan)}</b></td></tr>`).join('') || `<tr><td colspan="9" class="bos">Bu yılda çalışan personel yok.</td></tr>`}</tbody>`;
  $('#izinDonem').textContent = `${donemBaslik()} dönemiyle kesişen kayıtlar`;
  $('#tabloIzin').innerHTML = `<thead><tr><th>Personel</th><th>Tür</th><th>Başlangıç</th><th>Bitiş</th><th class="sayi">Gün</th><th>Durum</th><th>Ücretli</th><th>Açıklama</th><th>İşlem</th></tr></thead>
    <tbody>${rows.map((r) => `<tr><td>${esc(r.ad_soyad)}</td><td><span class="rozet notr">${esc(r.tur)}</span></td><td>${esc(trTarih(r.baslangic))}</td><td>${esc(trTarih(r.bitis))}</td>
      <td class="sayi">${esc(r.gun_sayisi)}</td><td>${durumRozeti(r.durum)}</td><td>${r.ucretli ? 'Evet' : 'Hayır'}</td><td>${esc(r.aciklama || '—')}</td><td>${izinIslemleriHtml(r)}</td></tr>`).join('') || `<tr><td colspan="9" class="bos">Bu dönemde izin kaydı yok.</td></tr>`}</tbody>`;
}
async function izinSil(id, btn) {
  if (!btn.dataset.onay) {
    btn.dataset.onay = '1'; btn.textContent = 'Silmeyi onayla'; setTimeout(() => { if (btn.isConnected) { btn.textContent = 'Sil'; delete btn.dataset.onay; } }, 3000); return;
  }
  try {
    const r = await api('/izin/' + id, { method: 'DELETE' });
    let rec = null; try { rec = await bordroTazele(null, undefined, { sessiz: true }); } catch (e) { bildir(e.message, true); }
    await veriCek(); onaySayisiYenile();
    bildir(`İzin kaydı silindi${r.silinen ? `, ${r.silinen} puantaj günü geri alındı` : ''}${rec ? ` · ${rec.adet} bordro yenilendi` : ''}.`);
  } catch (e) { bildir(e.message, true); }
}
async function izinOnayla(id) {
  try {
    const r = await api(`/izin/${id}/onayla`, { method: 'POST' });
    let rec = null; try { rec = await bordroTazele(null, undefined, { sessiz: true }); } catch (e) { bildir(e.message, true); }
    await veriCek();
    bildir(`İzin onaylandı${r.isaretlenen ? ` · ${r.isaretlenen} gün puantaja işlendi` : ''}${rec ? ` · ${rec.adet} bordro yenilendi` : ''}.`);
  } catch (e) { bildir(e.message, true); }
}
async function izinReddet(id) {
  try { await api(`/izin/${id}/reddet`, { method: 'POST' }); await veriCek(); bildir('İzin talebi reddedildi; puantaj değişmedi.'); }
  catch (e) { bildir(e.message, true); }
}
async function izinleriTopluSonuclandir(idler, onayla) {
  const ids = [...new Set(idler.map(Number).filter(Boolean))]; if (!ids.length) return bildir('Önce en az bir izin talebi seçin.', true);
  const hatalar = []; let adet = 0;
  for (const id of ids) { try { await api(`/izin/${id}/${onayla ? 'onayla' : 'reddet'}`, { method: 'POST' }); adet++; } catch (e) { hatalar.push(`${id}: ${e.message}`); } }
  if (onayla && adet) { try { await bordroTazele(null, undefined, { sessiz: true }); } catch (e) { hatalar.push(e.message); } }
  await veriCek(); onaySayisiYenile();
  bildir(`${adet} izin talebi ${onayla ? 'onaylandı' : 'reddedildi'}` + (hatalar.length ? ` · ${hatalar.length} işlem başarısız: ${hatalar[0]}` : ''), hatalar.length > 0);
  return adet;
}
function onaySeciliIdler() { return $$('#tabloOnay .onaySec:checked').map((x) => +x.dataset.id); }
async function onayYaz(tur = null) {
  if (!S.admin) return;
  const rows = await api('/izinler?durum=bekliyor&sube_id=0');
  if (tur !== null && tur !== veriCek.tur) return;
  rows.sort((a, b) => String(a.baslangic || '').localeCompare(String(b.baslangic || '')) || String(a.ad_soyad).localeCompare(String(b.ad_soyad), 'tr'));
  S.onaySatirlar = rows;
  const toplamGun = rows.reduce((t, r) => t + (Number(r.gun_sayisi) || 0), 0);
  $('#onayOzet').innerHTML = `<span class="cip"><b>${rows.length}</b> bekleyen talep</span><span class="cip"><b>${toplamGun}</b> gün izin</span><span class="cip">Onaylanan izinler puantaja otomatik işlenir</span>`;
  $('#tabloOnay').innerHTML = `<thead><tr><th class="secimSutun"><input type="checkbox" id="onayTumSec" aria-label="Tüm bekleyenleri seç"></th><th>Talep Tarihi</th><th>Personel</th><th>Şube</th><th>Tür</th><th>Başlangıç</th><th>Bitiş</th><th class="sayi">Gün</th><th>Ücretli</th><th>Talep Eden</th><th>Açıklama</th><th>İşlem</th></tr></thead>
    <tbody>${rows.map((r) => `<tr><td class="secimSutun"><input type="checkbox" class="onaySec" data-id="${r.id}" aria-label="${esc(r.ad_soyad)} talebini seç"></td>
      <td>${esc(trTarih((r.olusturma_tarihi || '').slice(0, 10)) || '—')}</td><td><strong>${esc(r.ad_soyad)}</strong><span class="altYazi">${esc(r.sicil || '—')}</span></td><td>${esc(r.sube_adi || '—')}</td><td><span class="rozet notr">${esc(r.tur)}</span></td>
      <td>${esc(trTarih(r.baslangic))}</td><td>${esc(trTarih(r.bitis))}</td><td class="sayi">${esc(r.gun_sayisi)}</td><td>${r.ucretli ? 'Evet' : 'Hayır'}</td><td>${esc(r.olusturan_ad || r.olusturan_kullanici || '—')}</td><td>${esc(r.aciklama || '—')}</td>
      <td><span class="onayIslem"><button type="button" class="btn mini" data-izin-onay="${r.id}">Onayla</button><button type="button" class="btn mini tehlike" data-izin-red="${r.id}">Reddet</button></span></td></tr>`).join('') || `<tr><td colspan="12" class="bos">Bekleyen izin talebi yok.</td></tr>`}</tbody>`;
  const tum = $('#onayTumSec'); if (tum) { tum.checked = false; tum.onchange = () => $$('#tabloOnay .onaySec').forEach((c) => { c.checked = tum.checked; }); }
}
const IZIN_TURLERI = ['YILLIK', 'ÜCRETSİZ', 'RAHATSIZ', 'HASTALIK', 'MAZERET', 'DOĞUM', 'SÜT'];
function izinModalAc() {
  const calisanlar = S.personeller.filter((p) => p.durum === 'calisan');
  if (!calisanlar.length) { bildir('Önce bir personel kaydı ekleyin.', true); return; }
  const bas = `${S.yil}-${pad2(S.ay)}-01`;
  const govde = `<div class="formGrid">
    <label>Personel<select name="personel_id">${calisanlar.map((p) => `<option value="${p.id}">${esc(p.ad_soyad)}</option>`).join('')}</select></label>
    <label>Tür<select name="tur">${IZIN_TURLERI.map((t) => `<option value="${t}">${esc(t)}</option>`).join('')}</select></label>
    <label>Başlangıç<input type="date" name="baslangic" value="${bas}"></label>
    <label>Bitiş<input type="date" name="bitis" value="${bas}"></label>
    <label>Ücretli<select name="ucretli"><option value="1">Evet</option><option value="0">Hayır</option></select></label>
    <label class="genis">Açıklama<input name="aciklama"></label>
    <div class="formNot genis">Talep önce yönetici onayına düşer. Onaylandığında seçilen tarih aralığındaki boş/çalışılan puantaj günlerine ilgili kod işlenir; elle girilmiş saatler korunur.</div></div>`;
  acModal({
    baslik: 'İzin Talebi', altBaslik: `${donemBaslik()} dönemi`, govde, saveText: 'Talep Gönder', genis: true,
    onSave: async (g) => {
      if (g.bitis.value < g.baslangic.value) throw new Error('Bitiş tarihi başlangıçtan önce olamaz.');
      const r = await api('/izin', { method: 'POST', data: { personel_id: +g.personel_id.value, tur: g.tur.value, baslangic: g.baslangic.value, bitis: g.bitis.value, ucretli: g.ucretli.value === '1', aciklama: g.aciklama.value } });
      await veriCek(); onaySayisiYenile();
      bildir(`İzin talebi oluşturuldu (${r.gun_sayisi} gün) · yönetici onayı bekliyor.`);
    },
  });
}
function topluIzinModalAc(presecili = []) {
  const calisanlar = S.personeller.filter((p) => p.durum === 'calisan');
  if (!calisanlar.length) { bildir('Önce bir personel kaydı ekleyin.', true); return; }
  const sec = new Set((presecili || []).map(Number));
  const bas = `${S.yil}-${pad2(S.ay)}-01`;
  const govde = `<div class="formGrid">
    <label class="genis">Personeller (çoklu seçim için Ctrl / Shift)<select name="personel_ids" multiple size="8">${calisanlar.map((p) => `<option value="${p.id}" ${sec.has(p.id) ? 'selected' : ''}>${esc(p.ad_soyad)}${p.sicil ? ' · ' + esc(p.sicil) : ''}</option>`).join('')}</select></label>
    <label>Tür<select name="tur">${IZIN_TURLERI.map((t) => `<option value="${t}">${esc(t)}</option>`).join('')}</select></label>
    <label>Başlangıç<input type="date" name="baslangic" value="${bas}"></label>
    <label>Bitiş<input type="date" name="bitis" value="${bas}"></label>
    <label>Ücretli<select name="ucretli"><option value="1">Evet</option><option value="0">Hayır</option></select></label>
    <label class="genis">Açıklama<input name="aciklama" placeholder="Toplu izin açıklaması"></label>
    <div class="formNot genis">Seçilen her personel için aynı tarih aralığında bir izin talebi oluşturulur. Talepler yönetici onayına düşer.</div></div>`;
  acModal({
    baslik: 'Toplu İzin Talebi', altBaslik: `${donemBaslik()} dönemi`, govde, saveText: 'Talepleri Oluştur', genis: true,
    onSave: async (g) => {
      const ids = [...g.personel_ids.selectedOptions].map((o) => +o.value);
      if (!ids.length) throw new Error('En az bir personel seçin.');
      if (g.bitis.value < g.baslangic.value) throw new Error('Bitiş tarihi başlangıçtan önce olamaz.');
      const r = await api('/izin/toplu', { method: 'POST', data: { personel_ids: ids, tur: g.tur.value, baslangic: g.baslangic.value, bitis: g.bitis.value, ucretli: g.ucretli.value === '1', aciklama: g.aciklama.value } });
      await veriCek(); onaySayisiYenile();
      bildir(`${r.olusturulan} personel için izin talebi oluşturuldu (${r.gun_sayisi} gün) · yönetici onayı bekliyor.`);
    },
  });
}
async function izinDevriModalAc() {
  if (!S.admin) return;
  let bak, onceki;
  try {
    [bak, onceki] = await Promise.all([
      api(`/izin-bakiye?yil=${S.yil}&sube_id=${S.subeId}`),
      api(`/izin-bakiye?yil=${S.yil - 1}&sube_id=${S.subeId}`),
    ]);
  } catch (e) { return bildir(e.message, true); }
  if (!bak.satirlar.length) return bildir('Bu şubede aktif personel yok.', true);
  const oncekiMap = new Map(onceki.satirlar.map((r) => [r.id, r]));
  const govde = `<div class="formNot" style="padding-top:12px">Önceki yıldan kalan izinleri yeni yıla aktarmak için devir günlerini kontrol edip kaydedin. Devir ve ek haklar yalnızca bu yılı etkiler.</div>
    <div class="tabloSar kisa" style="margin:0 16px 12px"><table class="veri tabloKucuk"><thead><tr><th>Personel</th><th class="sayi">Önceki Yıl Kalan</th><th class="sayi">Devredilecek Gün</th><th class="sayi">Ek Hak</th></tr></thead><tbody>
    ${bak.satirlar.map((r) => { const ok = oncekiMap.get(r.id); const onerilen = Number(r.devir) !== 0 ? Number(r.devir) : Math.max(0, Number(ok?.kalan) || 0);
      return `<tr><td>${esc(r.ad_soyad)}</td><td class="sayi">${ok ? esc(ok.kalan) : '—'}</td><td class="sayi"><input type="number" step="0.5" min="0" name="devir_${r.id}" value="${onerilen}" style="width:90px;text-align:right"></td><td class="sayi"><input type="number" step="0.5" min="0" name="ek_${r.id}" value="${Number(r.ek) || 0}" style="width:80px;text-align:right"></td></tr>`; }).join('')}
    </tbody></table></div>`;
  acModal({
    baslik: 'İzin Devri / Aktarımı', altBaslik: `${S.yil} yılına önceki yıldan kalan günlerin aktarımı`, govde, saveText: 'Devri Kaydet', genis: true,
    onSave: async (g) => {
      const satirlar = bak.satirlar.map((r) => ({ personel_id: r.id, devir_gun: Number(g['devir_' + r.id]?.value) || 0, ek_gun: Number(g['ek_' + r.id]?.value) || 0, aciklama: `${S.yil} izin devri` }));
      const r = await api('/izin-devir', { method: 'POST', data: { yil: S.yil, satirlar } });
      await veriCek(); bildir(`${r.adet} personelin izin devri kaydedildi.`);
    },
  });
}

/* ---------- ayarlar ---------- */
function ayarYaz() {
  const admin = !!S.admin;
  const gruplar = [];
  for (const a of S.bs.ayarList) {
    let g = gruplar.find((x) => x.ad === (a.grup || 'Genel'));
    if (!g) gruplar.push((g = { ad: a.grup || 'Genel', alanlar: [] }));
    g.alanlar.push(a);
  }
  const zorunlular = S.bs.zorunluAyarlar || [];
  const mevzuatNotu = $('#ayarMevzuatNotu');
  if (mevzuatNotu) {
    mevzuatNotu.hidden = false;
    if (S.donemMevzuat?.set) {
      mevzuatNotu.innerHTML = `Bu dönemde <b>${esc(S.donemMevzuat.set.ad)}</b> (${esc(S.donemMevzuat.set.kod)}) yasal parametre seti etkin. Aşağıdaki resmî alanlara elle girilen değerler bu dönemde kullanılmaz; resmî sabitler Güncellemeler ekranından GitHub’dan alınır. İşveren SGK indirim puanı sektöre ve teşvik şartına göre değişir; ilgili alanı burada kontrol edin.`;
    } else {
      mevzuatNotu.innerHTML = 'Bu dönem için yasal parametre seti seçili değil. Resmî bordro, aşağıdaki elle girilen ayarlarla hesaplanır. Güncel resmî sabitleri <b>Güncellemeler</b> ekranından GitHub’dan alabilirsiniz.';
    }
  }
  $('#ayarFormu').innerHTML = gruplar.map((g) => `<div class="ayarGrup"><h4>${esc(g.ad)}</h4>${g.alanlar.map((a) => `<label class="ayarAlan"><span>${esc(a.etiket || a.anahtar)}${zorunlular.includes(a.anahtar) ? '<span class="zorunlu" title="Resmî bordro için zorunlu">*</span>' : ''}</span><input data-k="${esc(a.anahtar)}" value="${esc(a.deger ?? '')}" ${admin ? '' : 'disabled'} inputmode="decimal" autocomplete="off"></label>`).join('')}</div>`).join('');
  $('#btnAyarKaydet').hidden = !admin;
  for (const id of ['#inpDepartmanKod', '#inpDepartmanAd', '#btnDepartmanEkle', '#inpMeslekAd', '#btnMeslekEkle', '#btnSubeEkle']) { const el = $(id); if (el) el.hidden = !admin; }
  $('#yonetimAlan').hidden = !admin;

  $('#subeListeAyar').innerHTML = (S.bs.subeler || []).map((s) => `<div class="subeKart ${s.id === S.subeId ? 'secili' : ''}"><strong>${esc(s.adi)}</strong><small>${s.id === S.subeId ? 'Seçili şube · ' : ''}${esc(s.telefon || 'Telefon yok')} · SGK: ${esc(s.sgk_sicil_no || '—')}</small><small>Firma: ${esc(S.bs.firma?.adi || '—')}</small>${admin ? `<div class="satirButonlar"><button type="button" class="btn mini" data-sube-edit="${s.id}">Düzenle</button></div>` : ''}</div>`).join('') || '<span class="minik">Henüz şube tanımlanmamış.</span>';

  const satir = (o, tur) => `<li>${esc(o.kod ? o.kod + ' - ' : '')}${esc(o.adi)}${admin ? `<span class="listeEylem"><button type="button" data-ren="${o.id}" title="Yeniden adlandır">✎</button><button type="button" data-del="${o.id}" title="Sil">×</button></span>` : ''}</li>`;
  $('#listeDepartman').innerHTML = (S.bs.departmanlar || []).map((d) => satir(d)).join('') || '<li class="bos">Kayıt yok</li>';
  $('#listeMeslek').innerHTML = (S.bs.meslekler || []).map((m) => satir(m)).join('') || '<li class="bos">Kayıt yok</li>';
  if (admin) kullaniciYaz();
}
async function kullaniciYaz() {
  try {
    const liste = await api('/kullanicilar');
    $('#listeKullanici').innerHTML = liste.map((u) => `<li>${esc(u.ad_soyad || u.kullanici_adi)} <em class="minik">${esc(u.kullanici_adi)}${u.yetki === 'admin' ? ' · yönetici' : ''}</em>${u.id === S.me?.id ? ' <em class="minik">(siz)</em>' : `<span class="listeEylem"><button type="button" data-kdel="${u.id}" title="Sil">×</button></span>`}</li>`).join('') || '<li class="bos">Kullanıcı yok</li>';
  } catch (e) { bildir(e.message, true); }
}
async function ayarYenile() { S.bs = await api('/bootstrap'); S.ayar = S.bs.ayar; }
async function ayarKaydet() {
  if (!S.admin) return;
  const data = {}; $$('#ayarFormu input').forEach((i) => { data[i.dataset.k] = i.value; });
  try { await api('/ayar', { method: 'PUT', data }); await ayarYenile(); ayarYaz(); bildir('Ayarlar kaydedildi.'); }
  catch (e) { bildir(e.message, true); }
}
function subeModalAc(id = null) {
  if (!S.admin) return;
  const s = id ? (S.bs.subeler.find((x) => x.id === id) || {}) : {};
  const govde = `<div class="formGrid">
    <label>Şube Adı<input name="adi" value="${esc(s.adi || '')}"></label>
    <label>Telefon<input name="telefon" value="${esc(s.telefon || '')}"></label>
    <label>SGK Sicil No<input name="sgk_sicil_no" value="${esc(s.sgk_sicil_no || '')}"></label>
    <label class="genis">Firma Adı (tüm şubeler için ortak)<input name="firma" value="${esc(S.bs.firma?.adi || '')}"></label></div>`;
  acModal({
    baslik: id ? 'Şube Bilgilerini Düzenle' : 'Yeni Şube Ekle', govde, saveText: id ? 'Kaydet' : 'Şube Ekle',
    onSave: async (g) => {
      if (!g.adi.value.trim()) throw new Error('Şube adı zorunlu.');
      const data = { adi: g.adi.value.trim(), telefon: g.telefon.value, sgk_sicil_no: g.sgk_sicil_no.value, firma_adi: g.firma.value.trim() };
      if (id) await api('/sube', { method: 'PUT', data: { id, ...data } });
      else { const r = await api('/sube', { method: 'POST', data }); S.subeId = r.id; }
      await ayarYenile(); subeKontrolleriDoldur(); ayarYaz(); await veriCek(); bildir(id ? 'Şube bilgileri güncellendi.' : 'Şube eklendi.');
    },
  });
}
function yenidenAdlandir(tur, kayit) {
  acModal({
    baslik: `${tur === 'departman' ? 'Departman' : 'Meslek'} Düzenle`,
    govde: `<div class="formGrid">${tur === 'departman' ? `<label>Kod<input name="kod" value="${esc(kayit.kod || '')}"></label>` : ''}<label class="genis">Ad<input name="adi" value="${esc(kayit.adi || '')}"></label></div>`,
    onSave: async (g) => {
      await api('/' + tur + '/' + kayit.id, { method: 'PUT', data: { kod: g.kod ? g.kod.value : kayit.kod || '', adi: g.adi.value } });
      await ayarYenile(); ayarYaz(); bildir('Kayıt güncellendi.');
    },
  });
}
function silKayit(tur, id) {
  return api('/' + tur + '/' + id, { method: 'DELETE' }).then(async () => { await ayarYenile(); ayarYaz(); bildir('Kayıt silindi.'); });
}

/* ---------- ödeme / kesinti / avans ---------- */
const ODEME_TURLERI = {
  ekodeme: { ad: 'Ek Ödeme', yol: '/ekodeme', alan: 'ad', alanAd: 'Açıklama', tarih: false },
  kesinti: { ad: 'Kesinti', yol: '/kesinti', alan: 'ad', alanAd: 'Açıklama', tarih: false },
  avans: { ad: 'Avans', yol: '/avans', alan: null, alanAd: null, tarih: true },
};
async function odemelerModal(acikTur = 'ekodeme') {
  async function render(tur) {
    const rows = await api(`${ODEME_TURLERI[tur].yol}?yil=${S.yil}&ay=${S.ay}`);
    const t = ODEME_TURLERI[tur];
    const secenek = S.personeller.map((p) => `<option value="${p.id}">${esc(p.ad_soyad)}</option>`).join('');
    const govde = `<div class="modalBaslik"><div><h2>Ek Ödeme / Kesinti / Avans</h2><span class="altBaslikYazi">${esc(donemBaslik())} · ${esc(subeAdi() || 'Tüm şubeler')}</span></div><button type="button" data-kapat aria-label="Kapat">×</button></div>
      <div class="modalIcerik"><div class="modalSekme">${Object.entries(ODEME_TURLERI).map(([k, v]) => `<button type="button" class="sekme ${k === tur ? 'aktif' : ''}" data-odtur="${k}">${esc(v.ad)}</button>`).join('')}</div>
        <div class="tabloSar kisa"><table class="veri"><thead><tr><th>Personel</th>${t.alan ? `<th>${esc(t.alanAd)}</th>` : ''}${t.tarih ? '<th>Tarih</th>' : ''}<th class="sayi">Tutar</th><th></th></tr></thead>
        <tbody>${rows.map((r) => `<tr><td>${esc(r.ad_soyad)}</td>${t.alan ? `<td>${esc(r.ad || '')}</td>` : ''}${t.tarih ? `<td>${esc(trTarih(r.tarih))}</td>` : ''}<td class="sayi">${para(r.tutar)} ₺</td><td><button type="button" class="btn mini tehlike" data-odemesil="${tur}:${r.id}">Sil</button></td></tr>`).join('') || `<tr><td colspan="${t.alan || t.tarih ? 5 : 4}" class="bos">Bu dönemde ${esc(t.ad.toLocaleLowerCase('tr-TR'))} kaydı yok.</td></tr>`}</tbody></table></div>
        <h3 style="padding:12px 16px 0;margin:0;font-size:13px">Yeni ${esc(t.ad)} kaydı</h3>
        <div class="formGrid">
          <label>Personel<select name="p_personel">${secenek}</select></label>
          ${t.alan ? `<label>${esc(t.alanAd)}<input name="p_ad" value="${esc(t.ad)}"></label>` : ''}
          ${t.tarih ? `<label>Tarih<input type="date" name="p_tarih" value="${bugunYerel()}"></label>` : ''}
          <label>Tutar (TL)<input type="number" step="0.01" min="0" name="p_tutar" value="0"></label>
        </div></div>
      <div class="modalAlt"><span class="esnek"></span><button type="button" class="btn" data-kapat>Kapat</button><button type="button" class="btn birincil" data-odemeekle>Ekle ve Hesapla</button></div>`;
    const m = modalGoster(govde);
    m.onclick = async (e) => {
      const el = e.target;
      if (el.closest('[data-kapat]')) return modalKapat();
      const tab = el.closest('[data-odtur]'); if (tab) return render(tab.dataset.odtur).catch((err) => bildir(err.message, true));
      const sil = el.closest('[data-odemesil]');
      if (sil) {
        const [tur2, id] = sil.dataset.odemesil.split(':');
        try {
          await api(`${ODEME_TURLERI[tur2].yol}/${id}`, { method: 'DELETE' });
          await render(tur2);
          await bordroTazele(`${ODEME_TURLERI[tur2].ad} silindi`);
          await veriCek();
        } catch (err) { bildir(err.message, true); }
        return;
      }
      if (el.closest('[data-odemeekle]')) {
        const tur2 = m.querySelector('.modalSekme .sekme.aktif').dataset.odtur; const t2 = ODEME_TURLERI[tur2];
        const data = { personel_id: +m.querySelector('[name=p_personel]').value, yil: S.yil, ay: S.ay, tutar: +m.querySelector('[name=p_tutar]').value || 0 };
        if (t2.alan) data.ad = m.querySelector('[name=p_ad]').value;
        if (t2.tarih) data.tarih = m.querySelector('[name=p_tarih]').value;
        if (!data.personel_id) return bildir('Personel seçin.', true);
        if (!data.tutar) return bildir('Tutar sıfır olamaz.', true);
        if (data.tutar < 0) return bildir('Tutar negatif olamaz.', true);
        try { await api(t2.yol, { method: 'POST', data }); await render(tur2); await bordroTazele(`${t2.ad}: ${data.tutar.toFixed(2)} ₺`); await veriCek(); }
        catch (err) { bildir(err.message, true); }
      }
    };
  }
  await render(acikTur);
}

/* ---------- bordro ---------- */
function paraHucre(n, kalin = false) { const v = para(n); return kalin ? `<b>${v} ₺</b>` : `${v} ₺`; }
function bordroYaz() {
  const p = profilBilgi(S.profil); const rows = S.bordroRows || []; const t = S.toplamlar || {};
  const eksik = S.bs.eksikAyarlar || [];
  $('#bordroProfilAd').textContent = p.ad;
  const rozet = $('#bordroProfilRozet'); rozet.textContent = S.profil === 'resmi' ? 'Vergili · SGK' : 'Vergisiz · net'; rozet.className = 'rozet ' + S.profil;
  const mevzuatNotu = S.profil === 'resmi'
    ? (S.donemMevzuat?.set ? ` Yasal parametre seti: ${S.donemMevzuat.set.kod} — ${S.donemMevzuat.set.ad}.` : ' Bu dönem için yasal parametre seti seçili değil; elle girilen resmî ayarlar kullanılıyor.')
    : '';
  $('#bordroAciklama').textContent = p.aciklama + (S.profil === 'net' ? ' Resmî beyan yerine geçmez.' : ' Kümülatif vergi, aynı yılın önceki resmî bordro satırlarından hesaplanır; yılı baştan sona sırayla hesaplayın.' + mevzuatNotu);
  const uy = $('#bordroAyarUyari');
  if (S.profil === 'resmi' && eksik.length) {
    const adlar = eksik.map((k) => (S.bs.ayarList.find((a) => a.anahtar === k) || {}).etiket || k);
    uy.hidden = false; uy.className = 'uyariKart';
    uy.innerHTML = `<svg class="ico"><use href="#ico-info"/></svg><div><strong>Resmî bordro için ${eksik.length} zorunlu ayar eksik.</strong><div class="minik">${esc(adlar.join(', '))}</div></div><span class="baslikEylem" style="margin-left:auto">${S.admin && !S.donemMevzuat?.set ? '<button type="button" class="btn mini" data-git="guncelleme">Yasal Sabitleri GitHub\'dan Al</button>' : ''}<button type="button" class="btn mini" data-git="ayar">Ayarlara git</button></span>`;
  } else uy.hidden = true;
  $('#btnMaas').disabled = S.profil === 'resmi' && eksik.length > 0;
  $('#btnPusula').disabled = rows.length === 0;
  const kilitli = rows.filter((r) => r.kilitli).length;
  const kb = $('#btnKilit'); kb.disabled = rows.length === 0;
  kb.textContent = kilitli === rows.length && rows.length ? 'Bordro Kilidini Aç' : kilitli > 0 ? 'Tümünü Kilitle' : 'Bordroyu Kilitle';

  const ozet = [
    { etiket: 'Personel', deger: String(rows.length), alt: 'bordro satırı', sayi: true },
    { etiket: 'Toplam Hakediş', deger: para(t.hakedis), alt: 'ek ödeme hariç' },
    { etiket: 'Ek Ödeme', deger: para(t.ekOdeme), alt: 'bu dönem' },
    { etiket: 'Kesinti / Avans', deger: para((Number(t.kesinti) || 0) + (Number(t.avans) || 0)), alt: 'manuel kesinti + avans' },
  ];
  if (S.profil === 'resmi') {
    ozet.push({ etiket: 'SGK + İşsizlik', deger: para((Number(t.sgkIsci) || 0) + (Number(t.issizlik) || 0)), alt: 'işçi payı' }, { etiket: 'Vergi + Damga', deger: para((Number(t.gelirVergisi) || 0) + (Number(t.damga) || 0)), alt: 'istisna sonrası' }, { etiket: 'Net Hak Ediş', deger: para(t.net), alt: 'avans öncesi', vurgu: true }, { etiket: 'İşveren Maliyeti', deger: para(t.isverenMaliyet), alt: 'brüt + işveren payı' });
  } else {
    ozet.push({ etiket: 'Net Ödenen', deger: para(t.net), alt: 'avans sonrası', vurgu: true }, { etiket: 'Elden Kalan', deger: para(t.elden), alt: 'avans sonrası' });
  }
  $('#bordroOzet').innerHTML = ozet.map((o) => `<div class="ozetKart ${o.vurgu ? 'vurgu' : ''}"><span class="oEtiket">${esc(o.etiket)}</span><span class="oDeger">${esc(o.deger)}${o.sayi ? '' : ' ₺'}</span><span class="oAlt">${esc(o.alt)}</span></div>`).join('');

  const tEl = $('#tabloBordro');
  if (S.profil === 'resmi') {
    const cols = [
      ['Personel', ''], ['Baz', 'Baz tutar (brüt)'], ['Gün', 'Puantaj günü / çalışılan gün'], ['Mesai', 'Fazla mesai saatleri toplamı'], ['Ek Öd.', 'Ek ödeme toplamı'], ['Kesinti', 'Manuel kesintiler'], ['Avans', 'Avans toplamı'], ['Hakediş', 'Aylık hakediş'],
      ['SGK', 'SGK işçi primi + işsizlik işçi payı'], ['Vergi', 'Gelir vergisi (istisna sonrası) + damga vergisi (istisna sonrası)'], ['BES', 'BES işçi katkısı'], ['Net', 'Net hak ediş (avans öncesi)'], ['Banka', 'Avans sonrası banka ödemesi'], ['İşv. maliyet', 'İşveren maliyeti (brüt + işveren payları)'], ['Pusula', 'Bordro pusulası yazdır'],
    ];
    tEl.innerHTML = `<thead><tr>${cols.map(([c, aciklama], i) => `<th class="${i >= 1 && i <= 13 ? 'sayi' : ''}" title="${esc(aciklama)}">${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r) => `<tr>
        <td><strong>${esc(r.ad_soyad)}</strong><span class="altYazi">${esc([r.sicil, depAdi(r)].filter(Boolean).join(' · ') || '—')}</span></td>
        <td class="sayi">${paraHucre(r.baz_tutar)}</td><td class="sayi">${esc(r.puantaj_gunu)} / ${esc(r.calisilan_gun)}</td><td class="sayi">${saat((+r.fm1_saat || 0) + (+r.fm2_saat || 0) + (+r.bayram_saat || 0))}</td>
        <td class="sayi">${paraHucre(r.ek_odeme_toplam)}</td><td class="sayi">${paraHucre(r.kesinti_toplam)}</td><td class="sayi">${paraHucre(r.avans_toplam)}</td><td class="sayi">${paraHucre(r.hakedis)}</td>
        <td class="sayi" title="SGK işçi: ${para(r.sgk_isci)} ₺ · İşsizlik: ${para(r.issizlik)} ₺">${paraHucre((+r.sgk_isci || 0) + (+r.issizlik || 0))}</td>
        <td class="sayi" title="Gelir vergisi: ${para(r.gelir_vergisi)} ₺ · Damga vergisi: ${para(r.damga_vergisi)} ₺">${paraHucre((+r.gelir_vergisi || 0) + (+r.damga_vergisi || 0))}</td>
        <td class="sayi" title="BES: ${para(r.bes_tutari)} ₺ · AGI: ${para(r.agi_tutari)} ₺">${paraHucre(r.bes_tutari)}</td>
        <td class="sayi">${paraHucre(r.net_odenecek, true)}</td><td class="sayi">${paraHucre(r.banka_odenecek)}</td><td class="sayi">${paraHucre(r.isveren_maliyet)}</td>
        <td><button type="button" class="btn mini" data-pusula="${r.id}">Pusula</button></td></tr>`).join('') || `<tr><td colspan="15" class="bos">${eksik.length ? 'Resmî bordro için önce zorunlu ayarları tamamlayın.' : 'Bu dönemde henüz resmî bordro hesaplanmamış. “Maaş Hesapla” ile oluşturun.'}</td></tr>`}</tbody>`;
  } else {
    const cols = ['Personel', 'Baz (Net)', 'Gün (P/Ç)', 'Mesai sa', 'Ek Ödeme', 'Kesinti', 'Avans', 'Hakediş', 'Net Ödenen', 'Elden Kalan', 'Pusula'];
    tEl.innerHTML = `<thead><tr>${cols.map((c, i) => `<th class="${i >= 1 && i <= 9 ? 'sayi' : ''}">${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r) => `<tr>
        <td><strong>${esc(r.ad_soyad)}</strong><span class="altYazi">${esc([r.sicil, depAdi(r)].filter(Boolean).join(' · ') || '—')}</span></td>
        <td class="sayi">${paraHucre(r.baz_tutar)}</td><td class="sayi">${esc(r.puantaj_gunu)} / ${esc(r.calisilan_gun)}</td><td class="sayi">${saat((+r.fm1_saat || 0) + (+r.fm2_saat || 0) + (+r.bayram_saat || 0))}</td>
        <td class="sayi">${paraHucre(r.ek_odeme_toplam)}</td><td class="sayi">${paraHucre(r.kesinti_toplam)}</td><td class="sayi">${paraHucre(r.avans_toplam)}</td><td class="sayi">${paraHucre(r.hakedis)}</td>
        <td class="sayi">${paraHucre(r.net_odenecek, true)}</td><td class="sayi">${paraHucre(r.elden_odenecek)}</td><td><button type="button" class="btn mini" data-pusula="${r.id}">Pusula</button></td></tr>`).join('') || `<tr><td colspan="11" class="bos">Bu dönemde henüz gayrı resmî bordro hesaplanmamış. “Maaş Hesapla” ile oluşturun.</td></tr>`}</tbody>`;
  }
}
async function maasHesapla() {
  const profil = S.profil;
  if (profil === 'resmi' && (S.bs.eksikAyarlar || []).length) { bildir('Resmî bordro için ayarlar eksik. Güncellemeler ekranından yasal sabitleri alabilir veya Ayarlar ekranından alanları doldurabilirsiniz.', true); return; }
  durumYaz('Bordro hesaplanıyor…');
  try {
    const r = await api('/maas-hesapla', { method: 'POST', data: { yil: S.yil, ay: S.ay, profil, sube_id: S.subeId } });
    if (r.adet) bildir(`${r.adet} ${profil === 'resmi' ? 'resmî' : 'gayrı resmî'} bordro hesaplandı` + (r.kilitliAtlanan ? ` · ${r.kilitliAtlanan} kilitli kayıt atlandı` : ''));
    else if (r.kilitliAtlanan) bildir(`Hesaplanmadı: ${r.kilitliAtlanan} kayıt kilitli. Önce kilidi açın.`, true);
    else bildir('Bu kapsamda hesaplanacak personel yok.', true);
    await veriCek();
  } catch (e) { bildir(e.message, true); durumYaz(e.message, 'hata'); }
}
async function kilitDegistir() {
  if (!S.bordroRows.length) { bildir('Bu dönemde bordro yok.', true); return; }
  const hepsiKilitli = S.bordroRows.every((r) => r.kilitli);
  const hedef = !hepsiKilitli;
  try { await api('/bordro/kilit', { method: 'POST', data: { yil: S.yil, ay: S.ay, profil: S.profil, kilitli: hedef } }); bildir(hedef ? 'Bordro kilitlendi; yeniden hesaplanmaz.' : 'Bordro kilidi açıldı.'); await veriCek(); }
  catch (e) { bildir(e.message, true); }
}
function pusulaYazdir(id = null) {
  if (!S.bordroRows.length) return bildir('Bu dönemde hesaplanmış bordro yok. Önce Maaş Hesapla.', true);
  const rows = id ? S.bordroRows.filter((r) => r.id === id) : S.bordroRows;
  yazdirAlan(rows.map((b) => pusulaHtml(b)).join(''));
}

/* ---------- kıdem ---------- */
async function kidemYaz(tur = null) {
  const tarih = $('#inpKidemTarih').value || bugunYerel();
  const durum = $('#selKidemDurum').value;
  const r = await api(`/kidem?sube_id=${S.subeId}&durum=${durum}${tarih ? `&tarih=${encodeURIComponent(tarih)}` : ''}`);
  if (tur !== null && tur !== veriCek.tur) return;
  S.kidem = r;
  const uy = $('#kidemUyari');
  const sinif = r.tavan ? 'basari' : 'normal';
  uy.className = 'uyariKart ' + sinif;
  uy.innerHTML = r.tavan
    ? `<svg class="ico"><use href="#ico-check"/></svg><span>Kıdem tavanı: <b>${para(r.tavan)} ₺</b> · Referans tarihi: <b>${esc(trTarih(r.tarih))}</b></span>`
    : `<svg class="ico"><use href="#ico-info"/></svg><span>Kıdem tavanı tanımsız — tutarlar tavansız hesaplanır. Ayarlar ekranından güncel tavanı girin.</span><button type="button" class="btn mini" data-git="ayar">Ayarlara git</button>`;
  const yilay = (a) => `${Math.floor(a / 12)} yıl ${a % 12} ay`;
  $('#tabloKidem').innerHTML = `<thead><tr><th>Personel</th><th>Departman</th><th>Durum</th><th>Giriş</th><th>Referans</th><th>Hizmet</th><th>Kıdem hakkı</th><th class="sayi">Kıdem Esası</th><th class="sayi">Kıdem Tazminatı</th><th>İhbar</th><th class="sayi">İhbar Tazminatı</th><th class="sayi">Toplam</th></tr></thead>
    <tbody>${(r.satirlar || []).map((x, i) => `<tr>
      <td><div class="adHucre"><span class="siraNo">${i + 1}</span><div><strong>${esc(x.personel.ad_soyad)}</strong><span class="altYazi">${esc(x.personel.sicil || '—')}</span></div></div></td>
      <td>${esc(depAdi(x.personel) || '—')}</td><td>${x.personel.durum === 'calisan' ? '<span class="rozet tamam">Çalışıyor</span>' : `<span class="rozet notr">Ayrıldı ${esc(trTarih(x.personel.cikis_tarihi))}</span>`}</td>
      <td>${esc(trTarih(x.personel.giris_tarihi))}</td><td>${esc(trTarih(x.referans))}</td><td>${esc(yilay(x.ay))} <span class="minik">(${x.gun} gün)</span></td>
      <td>${x.hakKazanmis ? '<span class="rozet tamam">Evet</span>' : '<span class="rozet eksik">Hayır</span>'}</td>
      <td class="sayi">${para(x.giydirilmis_brut)} ₺</td><td class="sayi">${para(x.kidem_tazminati)} ₺</td><td>${x.ihbar_hafta} hafta</td><td class="sayi">${para(x.ihbar_tazminati)} ₺</td><td class="sayi"><b>${para((+x.kidem_tazminati || 0) + (+x.ihbar_tazminati || 0))} ₺</b></td></tr>`).join('') || `<tr><td colspan="12" class="bos">Seçilen filtrede personel yok.</td></tr>`}</tbody>`;
}
async function kidemTazele() { try { await kidemYaz(); } catch (e) { bildir(e.message, true); } }

/* ---------- yazdırma ---------- */
function pusulaHtml(b) {
  const resmi = b.profil === 'resmi';
  const satir = (ad, v, alt = false) => `<tr class="${alt ? 'alt' : ''}"><td>${ad}</td><td class="sayi">${typeof v === 'string' ? v : para(v)}</td></tr>`;
  const ucret = Number(b.gunluk_calisma_saati) || 8;
  const br = resmi
    ? satir('SGK İşçi Primi', b.sgk_isci) + satir('İşsizlik Primi', b.issizlik) + satir('Gelir Vergisi (Stopaj)', b.gelir_vergisi) + satir('Damga Vergisi', b.damga_vergisi) + satir('BES', b.bes_tutari) + (Number(b.agi_tutari) ? satir('AGI (+)', b.agi_tutari) : '')
    : '';
  const ekBilgi = resmi
    ? `<div class="kucukNot">Gelir vergisi matrahı: ${para(b.gv_matrahi)} ₺ · Gelir vergisi istisnası: ${para(b.gelir_vergisi_istisnasi)} ₺ · Damga istisnası: ${para(b.damga_vergisi_istisnasi)} ₺ · İşveren maliyeti: ${para(b.isveren_maliyet)} ₺</div>`
    : '';
  return `<section class="pusula">
    <header><h1>${esc(firmaBaslik())}</h1><h2>MAAŞ PUSULASI · ${esc(donemBaslik())}</h2><div class="damga">${resmi ? 'RESMÎ BORDRO' : 'GAYRI RESMÎ BORDRO — DAHİLÎ HESAPLAMA'}</div></header>
    <div class="kul"><div><em>Sicil / P.N:</em> ${esc(b.sicil || b.personel_id || '-')}</div><div><em>TC No:</em> ${esc(b.tc_no || '-')}</div>
      <div><em>Adı Soyadı:</em> ${esc(b.ad_soyad || '')}</div><div><em>Departman / Meslek:</em> ${esc(b.departman_adi || '-')} / ${esc(b.meslek_adi || '-')}</div>
      <div><em>Giriş Tarihi:</em> ${esc(trTarih(b.giris_tarihi) || '-')}</div><div><em>IBAN:</em> ${esc(b.iban || '-')}</div></div>
    <div class="pusulaIki">
      <table><caption>Kazançlar</caption>
        ${satir(resmi ? 'Brüt Maaş' : 'Net (anlaşılan) Maaş', b.baz_tutar)}
        ${satir('Çalışılan Gün', esc(b.calisilan_gun))}${satir('Puantaj Günü', esc(b.puantaj_gunu))}
        ${satir(`Fazla Mesai (FM1 ${esc(b.fm1_saat || 0)} + FM2 ${esc(b.fm2_saat || 0)} + Bayram ${esc(b.bayram_saat || 0)} sa)`, b.mesai_tutari)}
        ${satir('Eksik Gün', b.eksik_gun_tutari)}${satir('Eksik Saat (' + esc(b.eksik_saat || 0) + ' sa / günlük ' + esc(ucret) + ' sa)', b.eksik_saat_tutari)}
        ${satir('Aylık Hakediş', b.hakedis, true)}${satir('Ek Ödemeler', b.ek_odeme_toplam)}
      </table>
      <table><caption>Düşümler ve Kesintiler</caption>
        ${satir('Kesintiler', b.kesinti_toplam)}
        ${br || satir('Vergi / SGK kesintisi', 'Yok (gayrı resmî)')}
      </table>
    </div>
    <table class="ozet"><tr>
      <td><em>Toplam Hakediş</em><b>${para((+b.hakedis || 0) + (+b.ek_odeme_toplam || 0))}</b></td>
      <td><em>Avans (mahsup)</em><b>${para(b.avans_toplam)}</b></td>
      <td><em>Banka / Bordro Ödemesi</em><b>${para(b.banka_odenecek)}</b></td>
      <td><em>Elden Ödenecek</em><b>${para(b.elden_odenecek)}</b></td>
      <td><em>Net Ödenen Toplam</em><b>${para(b.net_odenecek)}</b></td>
    </tr></table>${ekBilgi}
    <footer><div>İşveren / Yetkili imza</div><div>Personel imza</div><div class="tarih">Düzenleme: ${esc(trTarih((b.hesap_tarihi || '').slice(0, 10)) || '-')}</div></footer>
  </section>`;
}
function kidemPusulaHtml() {
  const r = S.kidem; if (!r) return '';
  return `<section class="pusula"><header><h1>${esc(firmaBaslik())}</h1><h2>KIDEM / İHBAR LİSTESİ · ${esc(trTarih(r.tarih))}</h2>
    <div class="damga">BİLGİLENDİRME AMAÇLIDIR — İHBARNAME YERİNE GEÇMEZ</div></header>
    <table class="liste"><thead><tr><th>Adı Soyadı</th><th>Giriş</th><th>Hizmet</th><th class="sayi">Kıdem</th><th class="sayi">İhbar</th><th class="sayi">Toplam</th></tr></thead>
    <tbody>${(r.satirlar || []).map((x) => `<tr><td>${esc(x.personel.ad_soyad)}</td><td>${esc(trTarih(x.personel.giris_tarihi))}</td><td>${Math.floor(x.ay / 12)}y ${x.ay % 12}a${x.hakKazanmis ? '' : ' (hak etmemiş)'}</td>
      <td class="sayi">${para(x.kidem_tazminati)}</td><td class="sayi">${para(x.ihbar_tazminati)}</td><td class="sayi">${para((+x.kidem_tazminati || 0) + (+x.ihbar_tazminati || 0))}</td></tr>`).join('')}</tbody></table>
    <footer><div>Tavan: ${r.tavan ? para(r.tavan) + ' ₺' : 'tanımsız'}</div><div class="tarih">Düzenleme: ${esc(trTarih(bugunYerel()))}</div></footer></section>`;
}
function listeHtml() {
  let icerik = ''; let baslik = ''; let damga = 'BİLGİLENDİRME';
  if (S.view === 'personel') { icerik = `<h3>PERSONEL LİSTESİ</h3>${$('#tabloPersonel').outerHTML}`; baslik = 'PERSONEL LİSTESİ'; }
  else if (S.view === 'puantaj') { icerik = `<h3>PUANTAJ · ${esc(AYNAMES[S.ay - 1])} ${S.yil}</h3>${$('#tabloPuantaj').outerHTML}`; baslik = 'PUANTAJ LİSTESİ'; }
  else if (S.view === 'izin') { icerik = `<h3>YILLIK İZİN BAKİYESİ</h3>${$('#tabloIzinBakiye').outerHTML}<h3>İZİN KAYITLARI</h3>${$('#tabloIzin').outerHTML}`; baslik = 'İZİN TABLOSU'; }
  else if (S.view === 'bordro') { icerik = `<h3>BORDRO · ${esc(S.profil === 'resmi' ? 'RESMÎ' : 'GAYRI RESMÎ')}</h3>${$('#tabloBordro').outerHTML}`; baslik = 'BORDRO LİSTESİ'; damga = S.profil === 'resmi' ? 'RESMÎ BORDRO' : 'GAYRI RESMÎ BORDRO — DAHİLÎ HESAPLAMA'; }
  else if (S.view === 'kidem') { icerik = $('#tabloKidem').outerHTML; baslik = 'KIDEM / İHBAR LİSTESİ'; damga = 'BİLGİLENDİRME AMAÇLIDIR — İHBARNAME YERİNE GEÇMEZ'; }
  return `<section class="pusula"><header><h1>${esc(firmaBaslik())}</h1><h2>${esc(baslik)} · ${esc(donemBaslik())}</h2><div class="damga">${esc(damga)}</div></header>${icerik}
    <footer><div class="tarih">Düzenleme: ${esc(trTarih(bugunYerel()))}</div></footer></section>`;
}
function yazdirAlan(html) {
  $('#yazdirma').innerHTML = html; document.body.classList.add('yazdirmaModu');
  const bitsin = () => { document.body.classList.remove('yazdirmaModu'); $('#yazdirma').innerHTML = ''; window.removeEventListener('afterprint', bitsin); };
  window.addEventListener('afterprint', bitsin); window.print();
}

/* ---------- modallar ---------- */
function modalGoster(html, { genis = false } = {}) {
  const m = $('#modalGovde'); m.className = 'modal' + (genis ? ' genis' : ''); m.innerHTML = html; m.onclick = null; $('#modalSar').hidden = false;
  setTimeout(() => { const odak = m.querySelector('input:not([type=checkbox]):not([type=hidden]), select, textarea'); if (odak) odak.focus(); }, 40);
  return m;
}
function modalKapat() { const m = $('#modalGovde'); $('#modalSar').hidden = true; m.innerHTML = ''; m.className = 'modal'; m.onclick = null; }
function acModal({ baslik, altBaslik = '', govde, onSave = null, saveText = 'Kaydet', onDelete = null, genis = false }) {
  const m = modalGoster(`<div class="modalBaslik"><div><h2>${esc(baslik)}</h2>${altBaslik ? `<span class="altBaslikYazi">${esc(altBaslik)}</span>` : ''}</div><button type="button" data-kapat aria-label="Kapat">×</button></div>
    <div class="modalIcerik">${govde}</div>
    <div class="modalAlt">${onDelete ? '<button type="button" class="btn tehlike" data-sil>Sil</button>' : ''}<span class="esnek"></span><button type="button" class="btn" data-kapat>Vazgeç</button>${onSave ? `<button type="button" class="btn birincil" data-kaydet>${esc(saveText)}</button>` : ''}</div>`, { genis });
  const g = {}; m.querySelectorAll('[name]').forEach((el) => { g[el.name] = el; });
  m.querySelectorAll('.modalSekme [data-s]').forEach((b) => {
    b.onclick = () => {
      m.querySelectorAll('.modalSekme .sekme').forEach((x) => x.classList.toggle('aktif', x === b));
      m.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== b.dataset.s; });
    };
  });
  m.onclick = async (e) => {
    if (e.target.closest('[data-kapat]')) return modalKapat();
    const silBtn = e.target.closest('[data-sil]');
    if (silBtn) {
      if (!silBtn.dataset.onay) { silBtn.dataset.onay = '1'; silBtn.textContent = 'Silmeyi onayla'; return; }
      silBtn.disabled = true; try { await onDelete(); modalKapat(); } catch (err) { bildir(err.message, true); silBtn.disabled = false; }
      return;
    }
    const kaydet = e.target.closest('[data-kaydet]');
    if (kaydet) {
      if (kaydet.disabled) return; kaydet.disabled = true; const eski = kaydet.textContent; kaydet.textContent = 'Kaydediliyor…';
      try { await onSave(g); modalKapat(); } catch (err) { bildir(err.message, true); kaydet.disabled = false; kaydet.textContent = eski; }
    }
  };
}
function sifreModalAc() {
  const govde = `<div class="formGrid">
    <label class="genis">Mevcut parola<input type="password" name="mevcut" autocomplete="current-password"></label>
    <label>Yeni parola (en az 4 karakter)<input type="password" name="yeni" autocomplete="new-password"></label>
    <label>Yeni parola (tekrar)<input type="password" name="tekrar" autocomplete="new-password"></label></div>`;
  acModal({
    baslik: 'Parola Değiştir', govde, saveText: 'Parolayı Güncelle',
    onSave: async (g) => {
      const a = g.yeni.value, b = g.tekrar.value;
      if (!g.mevcut.value) throw new Error('Mevcut parolanızı girin.');
      if (a.length < 4) throw new Error('Parola en az 4 karakter olmalı.');
      if (a !== b) throw new Error('Parolalar birbiriyle eşleşmiyor.');
      await api('/sifre', { method: 'POST', data: { mevcut: g.mevcut.value, sifre: a } });
      bildir('Parola güncellendi. Diğer oturumlar kapatıldı.');
    },
  });
}

/* ---------- güncellemeler ---------- */
let guncellemeYoklama = null;

function guncellemeDegerYaz(deger, etiket = '') {
  if (deger === null || deger === undefined || deger === '') return '—';
  const n = Number(deger);
  if (!Number.isFinite(n)) return esc(deger);
  const s = n.toLocaleString('tr-TR', { maximumFractionDigits: 4 });
  if (/\(%\)|oran|%/i.test(etiket)) return `%${s}`;
  if (/TL|₺|ücret|tavan|tutar|sınır|matrah/i.test(etiket)) return `${para(n)} ₺`;
  return s;
}

function guncellemeYoklamaPlanla(ms = 1800) {
  if (guncellemeYoklama) clearTimeout(guncellemeYoklama);
  guncellemeYoklama = setTimeout(async () => {
    guncellemeYoklama = null;
    await guncellemeDurumYenile(true);
    const d = S.guncelleme;
    if (S.view === 'guncelleme' && d && (d.kontrolEdiliyor || d.indirme?.durum === 'indiriliyor')) guncellemeYoklamaPlanla(1500);
  }, ms);
}

function guncellemeRozetiYaz() {
  const d = S.guncelleme;
  const sayi = (d?.uygulama?.guncellemeVar ? 1 : 0) + ((d?.mevzuat?.yeniSetler || []).length ? 1 : 0);
  const rozet = $('#guncellemeRozet');
  if (rozet) { rozet.hidden = !sayi; rozet.textContent = String(sayi); }
  const nav = $('#navGuncelleme');
  if (nav) nav.hidden = !S.bs?.guncellemeAktif;
  if (S.view === 'dashboard') guncellemeBildirimleriYaz();
}

function guncellemeBildirimleriYaz() {
  const kutu = $('#dashGuncelleme');
  if (!kutu) return;
  if (!S.bs?.guncellemeAktif) { kutu.hidden = true; kutu.innerHTML = ''; return; }
  const d = S.guncelleme;
  const parcalar = [];
  if (d?.kontrolEdiliyor && !d?.sonKontrol) parcalar.push('<div class="uyariKart normal"><svg class="ico"><use href="#ico-refresh"/></svg><div><strong>Güncellemeler denetleniyor…</strong></div></div>');
  if (d?.uygulama?.guncellemeVar) {
    parcalar.push(`<div class="uyariKart"><svg class="ico"><use href="#ico-info"/></svg><div><strong>Yeni uygulama sürümü yayınlandı: v${esc(d.uygulama.surum)}</strong><div class="minik">Mevcut sürümünüz v${esc(d.mevcutSurum)}. İsterseniz güncelleyebilirsiniz.</div></div><button type="button" class="btn mini" data-git="guncelleme">İncele</button></div>`);
  }
  const yeniSetler = d?.mevzuat?.yeniSetler || [];
  if (yeniSetler.length) {
    parcalar.push(`<div class="uyariKart"><svg class="ico"><use href="#ico-info"/></svg><div><strong>Yeni yasal parametre seti yayınlandı: ${esc(yeniSetler.map((s) => s.ad).join(', '))}</strong><div class="minik">Resmî bordroda kullanılmadan önce yönetici incelemesi ve onayı gerekir.</div></div><button type="button" class="btn mini" data-git="guncelleme">İncele</button></div>`);
  }
  const eksik = S.donemMevzuat?.eksikAyarlar || [];
  if (S.donemMevzuat && !S.donemMevzuat.set && eksik.length) {
    parcalar.push(S.admin
      ? '<div class="uyariKart"><svg class="ico"><use href="#ico-info"/></svg><div><strong>Resmî bordro için yasal parametre seti seçili değil.</strong><div class="minik">Yasal sabitleri GitHub’dan alıp inceleyerek uygulayabilirsiniz.</div></div><button type="button" class="btn mini" data-git="guncelleme">Yasal Sabitleri GitHub’dan Al</button></div>'
      : '<div class="uyariKart normal"><svg class="ico"><use href="#ico-info"/></svg><div><strong>Resmî bordro için yasal parametre seti henüz yüklenmemiş.</strong><div class="minik">Yöneticinizden Güncellemeler ekranından yasal sabitleri almasını isteyebilirsiniz.</div></div></div>');
  }
  if (!parcalar.length) { kutu.hidden = true; kutu.innerHTML = ''; return; }
  kutu.hidden = false; kutu.innerHTML = parcalar.join('');
}

async function guncellemeDurumYenile(sessiz = false) {
  if (!S.bs?.guncellemeAktif) { guncellemeRozetiYaz(); return; }
  if (guncellemeDurumYenile.calisiyor) return;
  guncellemeDurumYenile.calisiyor = true;
  try {
    const d = await api('/guncelleme/durum');
    S.guncelleme = d;
    guncellemeRozetiYaz();
    if (S.view === 'guncelleme') guncellemeYaz();
    if (d.kontrolEdiliyor || d.indirme?.durum === 'indiriliyor') guncellemeYoklamaPlanla(1500);
  } catch (e) { if (!sessiz) bildir(e.message, true); }
  finally { guncellemeDurumYenile.calisiyor = false; }
}

function guncellemeYaz() {
  const d = S.guncelleme;
  const uKart = $('#guncellemeUygulamaKart'), mKart = $('#guncellemeMevzuatKart'), yKart = $('#guncellemeYerelKart');
  if (!uKart || !mKart || !yKart) return;
  if (!S.bs?.guncellemeAktif) {
    $('#guncellemeOzet').innerHTML = '<span class="cip">Güncelleme denetimi bu kurulumda kapalı.</span>';
    uKart.innerHTML = '<h3>Uygulama güncellemesi</h3><p class="minik">Bu kurulumda uzaktan güncelleme denetimi devre dışı.</p>';
    mKart.innerHTML = '<h3>Yasal parametreler</h3><p class="minik">GitHub’dan yasal parametre alma özelliği bu kurulumda kapalı.</p>';
    yKart.innerHTML = '';
    return;
  }
  if (!d) {
    $('#guncellemeOzet').innerHTML = '<span class="cip">Güncellemeler denetleniyor…</span>';
    uKart.innerHTML = '<h3>Uygulama güncellemesi</h3><p class="minik">Lütfen bekleyin.</p>';
    mKart.innerHTML = '<h3>Yasal parametreler</h3><p class="minik">Lütfen bekleyin.</p>';
    yKart.innerHTML = '';
    if (!guncellemeDurumYenile.calisiyor) guncellemeDurumYenile(true);
    return;
  }
  const son = d.sonKontrol ? new Date(d.sonKontrol).toLocaleString('tr-TR') : 'Henüz kontrol edilmedi';
  const u = d.uygulama, ind = d.indirme || {};
  $('#guncellemeOzet').innerHTML = `<span class="cip">Uygulama: <b>v${esc(d.mevcutSurum || S.bs?.surum || '')}</b></span><span class="cip">Son kontrol: <b>${esc(son)}</b></span>${d.kontrolEdiliyor ? '<span class="cip">Denetleniyor…</span>' : ''}${d.hata ? `<div class="uyariKart normal" style="margin-top:8px"><svg class="ico"><use href="#ico-info"/></svg><div class="minik">${esc(d.hata)}</div></div>` : ''}`;

  let uhtml = `<h3>Uygulama güncellemesi</h3><p class="minik">Mevcut sürüm: <b>v${esc(d.mevcutSurum)}</b></p>`;
  if (u?.guncellemeVar) {
    uhtml += `<div class="guncellemeSurum"><strong>v${esc(u.surum)}</strong><span class="rozet tamam">Yeni sürüm yayında</span></div>`;
    if (u.notlar) uhtml += `<div class="guncellemeNot">${esc(u.notlar)}</div>`;
    uhtml += `<p class="minik">${u.yayin_tarihi ? 'Yayın: ' + esc(trTarih(u.yayin_tarihi)) + ' · ' : ''}${(Number(u.boyut) / 1048576).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} MB</p>`;
    if (ind.durum === 'indiriliyor' && ind.surum === u.surum) {
      const pct = Math.max(0, Math.min(100, Math.round(Number(ind.yuzde) || 0)));
      uhtml += `<div class="ilerlemeUst"><span>İndiriliyor…</span><span>%${pct}</span></div><div class="ilerleme" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div><p class="minik">${((Number(ind.indirilen) || 0) / 1048576).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} / ${((Number(ind.toplam) || 0) / 1048576).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} MB</p>`;
    } else if (ind.durum === 'hazir' && ind.surum === u.surum) {
      uhtml += '<p class="minik" style="color:#166534"><b>İndirildi ve SHA-256 ile doğrulandı.</b> Kurulum için onayınız gerekiyor.</p>';
      uhtml += S.admin ? '<button type="button" class="btn birincil" data-guncelleme-kur>Kur ve Yeniden Başlat</button>' : '<p class="minik">Kurulumu sunucu bilgisayarındaki yönetici başlatabilir.</p>';
    } else if (ind.durum === 'hata' && ind.surum === u.surum) {
      uhtml += `<div class="uyariKart normal"><svg class="ico"><use href="#ico-info"/></svg><div class="minik">İndirilemedi: ${esc(ind.hata || 'bilinmeyen hata')}</div></div>`;
      if (S.admin) uhtml += '<button type="button" class="btn birincil" data-guncelleme-indir>Yeniden İndir</button>';
    } else if (S.admin) {
      uhtml += '<button type="button" class="btn birincil" data-guncelleme-indir>Güncellemeyi İndir</button>';
    } else {
      uhtml += '<p class="minik">Güncellemeyi sunucu bilgisayarındaki yönetici başlatabilir.</p>';
    }
  } else if (!d.kontrolEdiliyor) {
    uhtml += `<p class="minik" style="color:#166534"><b>En son sürümü kullanıyorsunuz.</b></p>`;
  }
  uKart.innerHTML = uhtml;

  let mhtml = '<h3>Yasal parametreler</h3><p class="minik">GitHub’daki imzalı yasal parametre setleri. Yeni setler önce incelenir, yönetici onayıyla uygulanır; eski bordrolar kendiliğinden değişmez.</p>';
  if (d.mevzuat) {
    const yeni = d.mevzuat.yeniSetler || [];
    if (yeni.length) {
      mhtml += `<p class="minik"><b>${yeni.length} yeni veya güncellenmiş yasal set</b> yayında.</p>`;
      yeni.forEach((s) => {
        mhtml += `<div class="yasalSet"><div class="baslikYan"><h4>${esc(s.kod)} · ${esc(s.ad)}</h4><span class="rozet tamam">Yeni</span></div><p>Geçerlilik: <b>${esc(trTarih(s.gecerlilik_baslangic))} – ${esc(trTarih(s.gecerlilik_bitis))}</b></p>${S.admin ? `<div class="baslikEylem"><button type="button" class="btn mini birincil" data-guncelleme-onizle="${esc(s.kod)}">İncele ve Uygula</button></div>` : '<p class="minik">Yönetici onayından sonra uygulanır.</p>'}</div>`;
      });
    } else {
      mhtml += `<p class="minik" style="color:#166534"><b>Yayınlanmış tüm yasal setler bu bilgisayarda yüklü.</b></p>`;
    }
    if (d.mevzuat.guncellenme_tarihi) mhtml += `<p class="minik" style="margin-top:10px">Dizin tarihi: ${esc(trTarih(d.mevzuat.guncellenme_tarihi))}</p>`;
  } else if (!d.kontrolEdiliyor) {
    mhtml += '<p class="minik">Henüz yayınlanmış yasal parametre seti bilgisi alınamadı.</p>';
  }
  mhtml += '<p class="minik" style="margin-top:10px">Kaynak: <a href="https://github.com/msdemir79/DMR-Personel/tree/main/mevzuat" target="_blank" rel="noopener">GitHub · mevzuat klasörü</a></p>';
  mKart.innerHTML = mhtml;

  const yerel = d.yerelMevzuat || [];
  let yhtml = `<div class="kartBaslik"><h3>Bu bilgisayardaki yasal setler</h3><span class="minik">${yerel.length} kayıt</span></div>`;
  if (!yerel.length) yhtml += '<p class="minik">Henüz yasal parametre seti yüklenmedi. Yukarıdaki listeden bir set inceleyip onaylayabilirsiniz.</p>';
  else yhtml += `<div class="tabloSar kisa"><table class="veri"><thead><tr><th>Kod</th><th>Ad</th><th>Geçerlilik</th><th>Kaynak</th><th>Durum</th></tr></thead><tbody>${yerel.map((s) => `<tr><td><b>${esc(s.kod)}</b></td><td>${esc(s.ad)}</td><td>${esc(trTarih(s.gecerlilik_baslangic))} – ${esc(trTarih(s.gecerlilik_bitis))}</td><td>${s.kaynak_url ? `<a href="${esc(s.kaynak_url)}" target="_blank" rel="noopener">${esc(s.kaynak || 'Kaynak')}</a>` : esc(s.kaynak || '—')}</td><td><span class="rozet ${s.aktif ? 'tamam' : 'kilitli'}">${s.aktif ? 'Etkin' : 'Pasif'}</span></td></tr>`).join('')}</tbody></table></div>`;
  yKart.innerHTML = yhtml;
}

async function guncellemeDenetleTikla() {
  const btn = $('#btnGuncellemeDenetle');
  if (btn) btn.disabled = true;
  durumYaz('Güncellemeler denetleniyor…');
  try {
    const d = await api('/guncelleme/denetle', { method: 'POST' });
    S.guncelleme = d; guncellemeRozetiYaz();
    if (S.view === 'guncelleme') guncellemeYaz();
    bildir(d.hata ? 'Denetim tamamlandı ancak bir kaynağa ulaşılamadı: ' + d.hata : 'Güncellemeler denetlendi.', !!d.hata);
  } catch (e) { bildir(e.message, true); durumYaz(e.message, 'hata'); }
  finally { if (btn) btn.disabled = false; }
}

async function guncellemeIndirBaslat() {
  if (!S.admin) return bildir('Güncellemeyi yalnız yönetici indirebilir.', true);
  if (S.guncelleme) S.guncelleme.indirme = { ...(S.guncelleme.indirme || {}), durum: 'indiriliyor', yuzde: 0 };
  if (S.view === 'guncelleme') guncellemeYaz();
  guncellemeYoklamaPlanla(500);
  durumYaz('Güncelleme indiriliyor…');
  try {
    const r = await api('/guncelleme/uygulama/indir', { method: 'POST' });
    if (r.durum) S.guncelleme = r.durum;
    guncellemeRozetiYaz();
    if (S.view === 'guncelleme') guncellemeYaz();
    bildir('Güncelleme indirildi ve SHA-256 ile doğrulandı.');
  } catch (e) { bildir(e.message, true); durumYaz(e.message, 'hata'); if (S.view === 'guncelleme') guncellemeYaz(); }
}

async function guncellemeKurBaslat() {
  if (!S.admin) return bildir('Güncellemeyi yalnız yönetici kurabilir.', true);
  if (!confirm('DMR-Personel şimdi güncellenecek ve uygulama yeniden başlatılacak. Yerel ağdaki diğer oturumlar geçici olarak kesilebilir. Devam edilsin mi?')) return;
  try {
    await api('/guncelleme/uygulama/kur', { method: 'POST' });
    bildir('Güncelleme başlatıldı. Kurulum penceresi birazdan açılacak; lütfen bekleyin.');
    const kart = $('#guncellemeUygulamaKart');
    if (kart) kart.innerHTML = '<h3>Uygulama güncellemesi</h3><p class="minik"><b>Güncelleme başlatıldı.</b> Sunucu yeniden başlatılıyor; kurulum penceresi açılacak.</p>';
  } catch (e) { bildir(e.message, true); }
}

async function guncellemeOnizlemeAc(kod) {
  if (!S.admin) return bildir('Yasal seti yalnız yönetici uygulayabilir.', true);
  durumYaz('Yasal parametre seti indiriliyor ve doğrulanıyor…');
  try {
    const r = await api('/mevzuat/onizleme', { method: 'POST', data: { kod } });
    const s = r.set;
    const satirlar = r.farklar.map((f) => `<tr class="${f.degisti ? 'degisim' : ''}"><td>${esc(f.etiket)}</td><td>${guncellemeDegerYaz(f.eski, f.etiket)}</td><td>${guncellemeDegerYaz(f.yeni, f.etiket)}</td></tr>`).join('');
    const govde = `<div class="bilgiKutu"><b>${esc(s.ad)}</b> · ${esc(s.kod)}<br>Geçerlilik: <b>${esc(trTarih(s.gecerlilik_baslangic))} – ${esc(trTarih(s.gecerlilik_bitis))}</b> · Yayın: ${esc(trTarih(s.yayim_tarihi))}<br>Kaynak: ${s.kaynak_url ? `<a href="${esc(s.kaynak_url)}" target="_blank" rel="noopener">${esc(s.kaynak || s.kaynak_url)}</a>` : esc(s.kaynak || '—')}</div>${s.aciklama ? `<p class="minik">${esc(s.aciklama)}</p>` : ''}<p class="minik">Değişen alanlar vurgulanmıştır. Uygulandığında bu tarih aralığını kapsayan önceki etkin yasal setler pasifleşir; kilitli bordrolar değişmez.</p><div class="tabloSar kisa"><table class="farkTablo"><thead><tr><th>Parametre</th><th>Mevcut</th><th>Yeni</th></tr></thead><tbody>${satirlar}</tbody></table></div>`;
    acModal({
      baslik: 'Yasal Parametre Setini İncele', altBaslik: r.mevcutSetKodu ? `Mevcut set: ${r.mevcutSetKodu} → ${s.kod}` : `Bu set ilk kez uygulanacak (${s.kod})`, govde, saveText: 'Onayla ve Uygula', genis: true,
      onSave: async () => {
        const x = await api('/mevzuat/uygula', { method: 'POST', data: { kod } });
        await guncellemeDurumYenile(true);
        await veriCek();
        const ek = x.etkilenenBordro?.length ? ` ${x.etkilenenBordro.length} dönemde açık bordro var; bu dönemleri Maaş Hesapla ile yeniden hesaplayın.` : '';
        bildir(x.mesaj + ek);
        durumYaz(x.mesaj);
      },
    });
  } catch (e) { bildir(e.message, true); durumYaz(e.message, 'hata'); }
}

/* ---------- rapor indirme ---------- */
function raporIndir(tur, parametreler) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(parametreler)) if (v !== undefined && v !== null && v !== '') q.set(k, v);
  const a = document.createElement('a'); a.href = `/api/rapor/${tur}?${q.toString()}`; a.download = ''; a.style.display = 'none';
  document.body.appendChild(a); a.click(); a.remove();
}
function raporPuantajIndir(format) { raporIndir('puantaj', { format, yil: S.yil, ay: S.ay, sube_id: S.subeId }); }
function raporBordroIndir(format) { raporIndir('bordro', { format, yil: S.yil, ay: S.ay, sube_id: S.subeId, profil: S.profil }); }
function raporPersonelIndir(format) { raporIndir('personel', { format, sube_id: S.subeId, durum: S.personelDurum }); }
function raporIzinIndir(format) { raporIndir('izin', { format, yil: S.yil, ay: S.ay, sube_id: S.subeId }); }

/* ---------- olay bağlantıları ---------- */
function baglantilariKur() {
  $('#loginForm').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const btn = $('#btnGiris'); const f = new FormData(ev.target); $('#loginHata').textContent = '';
    btn.disabled = true; btn.textContent = 'Giriş yapılıyor…';
    try { await api('/login', { method: 'POST', data: { kullanici_adi: f.get('kullanici_adi'), sifre: f.get('sifre') } }); ev.target.querySelector('[name=sifre]').value = ''; await acilis(); }
    catch (e) { $('#loginHata').textContent = e.message; }
    finally { btn.disabled = false; btn.textContent = 'Giriş yap'; }
  });
  $('#btnCikis').onclick = async () => {
    if (!(await puantajKaydetGerekirse())) return;
    try { await api('/logout', { method: 'POST' }); } catch { /* oturum zaten kapanmış olabilir */ }
    location.reload();
  };
  $('#btnSifre').onclick = sifreModalAc;
  $('#btnMenu').onclick = menuAcKapa; $('#mobilFon').onclick = menuKapat;
  $$('.navItem').forEach((b) => { b.onclick = () => gorunumeGit(b.dataset.view); });
  $('#selSube').onchange = async (e) => {
    const yeni = +e.target.value; if (yeni === S.subeId) return;
    if (!(await puantajKaydetGerekirse())) { e.target.value = String(S.subeId); return; }
    S.subeId = yeni; await veriCek();
  };
  $('#selAy').onchange = async (e) => {
    const yeni = +e.target.value; if (yeni === S.ay) return;
    if (!(await puantajKaydetGerekirse())) { e.target.value = String(S.ay); return; }
    S.ay = yeni; await veriCek();
  };
  $('#selYil').onchange = async (e) => {
    const yeni = +e.target.value; if (yeni === S.yil) return;
    if (!(await puantajKaydetGerekirse())) { e.target.value = String(S.yil); return; }
    S.yil = yeni; await veriCek();
  };
  $('#profilSeg').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-profil]'); if (!b || b.dataset.profil === S.profil) return;
    if (!(await puantajKaydetGerekirse())) return;
    S.profil = b.dataset.profil; profilDugmeYaz(); await veriCek();
  });
  $('#btnYenile').onclick = async () => { if (await puantajKaydetGerekirse()) await veriCek(); };
  $('#btnYazdir').onclick = () => { try { yazdirAlan(listeHtml()); } catch (e) { bildir(e.message, true); } };

  $$('.js-yeni-personel').forEach((b) => { b.onclick = yeniPersonelAc; });
  $('#inpPersonelAra').addEventListener('input', (e) => { S.personelArama = e.target.value; if (S.view === 'personel') personelYaz(); });
  $('#personelSekmeleri').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pdurum]'); if (!b) return; S.personelDurum = b.dataset.pdurum; if (S.view === 'personel') personelYaz();
  });
  $('#tabloPersonel').addEventListener('click', (e) => { const tr = e.target.closest('tr[data-id]'); if (tr) personelDetayAc(+tr.dataset.id); });
  $('#btnDetayGeri').onclick = () => gorunumeGit('personel');
  $('#btnDetayDuzenle').onclick = () => { if (S.detayId) personelModal(S.detayId); };
  $('#viewPersonelDetay').addEventListener('click', async (e) => {
    if (e.target.closest('[data-detay-ucret-ekle]')) return ucretGecmisiModalAc();
    const h = e.target.closest('[data-detay-hesapla]'); if (h) await detayHesapla(h.dataset.detayHesapla);
  });
  $('#btnPersonelCsv').onclick = () => raporPersonelIndir('csv');
  $('#btnPersonelXlsx').onclick = () => raporPersonelIndir('xlsx');

  $('#btnPuantajKaydet').onclick = async () => {
    try { await puantajKaydet(); await veriCek(); } catch (e) { bildir(e.message, true); }
  };
  $('#btnPuantajIsGunu').onclick = () => puantajHizli('isGunu');
  $('#btnPuantajBosC').onclick = () => puantajHizli('bosC');
  $('#btnPuantajCsv').onclick = () => raporPuantajIndir('csv');
  $('#btnPuantajXlsx').onclick = () => raporPuantajIndir('xlsx');
  $('#btnPuantajPdf').onclick = () => raporPuantajIndir('pdf');
  $('#btnBordroCsv').onclick = () => raporBordroIndir('csv');
  $('#btnBordroXlsx').onclick = () => raporBordroIndir('xlsx');
  $('#btnBordroPdf').onclick = () => raporBordroIndir('pdf');
  $('#btnIzinCsv').onclick = () => raporIzinIndir('csv');
  $('#btnIzinXlsx').onclick = () => raporIzinIndir('xlsx');
  $('#btnTopluIzin').onclick = async () => { const sec = S.view === 'puantaj' ? seciliPuantajPidleri() : []; if (!(await puantajKaydetGerekirse())) return; topluIzinModalAc(sec); };
  $('#btnTopluIzin2').onclick = () => topluIzinModalAc();
  $('#btnIzinDevri').onclick = () => izinDevriModalAc().catch((e) => bildir(e.message, true));
  $('#tabloPuantaj').addEventListener('change', (e) => {
    if (!S.puantaj) return;
    if (e.target.id === 'puantajTumSec') {
      S.puantaj.secili = e.target.checked ? new Set(tumPuantajPidleri()) : new Set();
      $$('#tabloPuantaj .secimKutu').forEach((c) => { c.checked = e.target.checked; });
      kayitDurumuYaz();
    } else if (e.target.classList.contains('secimKutu')) {
      const id = +e.target.dataset.p; if (e.target.checked) S.puantaj.secili.add(id); else S.puantaj.secili.delete(id);
      kayitDurumuYaz();
    }
  });
  $('#tabloPuantaj').addEventListener('contextmenu', (ev) => {
    if (!S.puantaj) return;
    const tr = ev.target.closest('tbody tr[data-p]'); if (!tr) return;
    ev.preventDefault(); sagMenuAc(ev.clientX, ev.clientY, +tr.dataset.p);
  });
  $('#sagMenu').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cm]'); if (!b || b.disabled) return;
    const eylem = b.dataset.cm; sagMenuKapat(); sagMenuEylemi(eylem, S.sagMenuPid);
  });
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#sagMenu')) sagMenuKapat(); });
  $('#btnIzinEkle').onclick = izinModalAc;
  $('#tabloIzin').addEventListener('click', async (e) => {
    const onay = e.target.closest('[data-izin-onay]'); if (onay) return izinOnayla(+onay.dataset.izinOnay);
    const red = e.target.closest('[data-izin-red]'); if (red) return izinReddet(+red.dataset.izinRed);
    const b = e.target.closest('[data-izin-sil]'); if (b) izinSil(+b.dataset.izinSil, b);
  });
  $('#tabloOnay').addEventListener('click', async (e) => {
    const onay = e.target.closest('[data-izin-onay]'); if (onay) return izinOnayla(+onay.dataset.izinOnay);
    const red = e.target.closest('[data-izin-red]'); if (red) return izinReddet(+red.dataset.izinRed);
  });
  $('#btnOnaySeciliOnayla').onclick = () => izinleriTopluSonuclandir(onaySeciliIdler(), true);
  $('#btnOnaySeciliReddet').onclick = () => izinleriTopluSonuclandir(onaySeciliIdler(), false);

  $('#btnMaas').onclick = maasHesapla;
  $('#btnOdemeler').onclick = () => odemelerModal().catch((e) => bildir(e.message, true));
  $('#btnKilit').onclick = kilitDegistir;
  $('#btnPusula').onclick = () => pusulaYazdir();
  $('#tabloBordro').addEventListener('click', (e) => { const b = e.target.closest('[data-pusula]'); if (b) pusulaYazdir(+b.dataset.pusula); });

  $('#selKidemDurum').onchange = kidemTazele;
  $('#inpKidemTarih').onchange = kidemTazele;
  $('#btnKidemYazdir').onclick = () => { if (!S.kidem) return bildir('Önce Kıdem / İhbar ekranını açın.', true); yazdirAlan(kidemPusulaHtml()); };

  $('#btnAyarKaydet').onclick = ayarKaydet;
  $('#btnSubeEkle').onclick = () => subeModalAc();
  $('#subeListeAyar').addEventListener('click', (e) => { const b = e.target.closest('[data-sube-edit]'); if (b) subeModalAc(+b.dataset.subeEdit); });
  $('#btnDepartmanEkle').onclick = async () => {
    try { await api('/departman', { method: 'POST', data: { kod: $('#inpDepartmanKod').value, adi: $('#inpDepartmanAd').value, sube_id: S.subeId } }); $('#inpDepartmanKod').value = ''; $('#inpDepartmanAd').value = ''; await ayarYenile(); ayarYaz(); }
    catch (e) { bildir(e.message, true); }
  };
  $('#btnMeslekEkle').onclick = async () => {
    try { await api('/meslek', { method: 'POST', data: { adi: $('#inpMeslekAd').value } }); $('#inpMeslekAd').value = ''; await ayarYenile(); ayarYaz(); }
    catch (e) { bildir(e.message, true); }
  };
  $('#btnKullaniciEkle').onclick = async () => {
    try {
      await api('/kullanici', { method: 'POST', data: { kullanici_adi: $('#inpKulAd').value, ad_soyad: $('#inpKulSoyad').value, sifre: $('#inpKulSifre').value, yetki: $('#chkKulAdmin').checked ? 'admin' : 'kullanici' } });
      $('#inpKulAd').value = $('#inpKulSoyad').value = $('#inpKulSifre').value = ''; $('#chkKulAdmin').checked = false; await kullaniciYaz(); bildir('Kullanıcı eklendi.');
    } catch (e) { bildir(e.message, true); }
  };
  $('#listeKullanici').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-kdel]'); if (!b) return;
    if (!b.dataset.onay) { b.dataset.onay = '1'; b.textContent = 'Onayla'; setTimeout(() => { if (b.isConnected) { b.textContent = '×'; delete b.dataset.onay; } }, 3000); return; }
    try { await api('/kullanici/' + b.dataset.kdel, { method: 'DELETE' }); await kullaniciYaz(); bildir('Kullanıcı silindi.'); } catch (err) { bildir(err.message, true); }
  });
  $('#viewAyar').addEventListener('click', async (e) => {
    const tur = e.target.closest('#listeDepartman') ? 'departman' : e.target.closest('#listeMeslek') ? 'meslek' : '';
    if (!tur) return;
    const id = e.target.dataset.ren || e.target.dataset.del; if (!id) return;
    const kayit = (S.bs[tur + (tur === 'meslek' ? 'ler' : 'lar')] || []).find((x) => x.id === +id); if (!kayit) return;
    if (e.target.dataset.del) { try { await silKayit(tur, kayit.id); } catch (err) { bildir(err.message, true); } return; }
    yenidenAdlandir(tur, kayit);
  });
  $('#btnGuncellemeDenetle').onclick = guncellemeDenetleTikla;
  $('#viewGuncelleme').addEventListener('click', async (e) => {
    const indir = e.target.closest('[data-guncelleme-indir]');
    if (indir) return guncellemeIndirBaslat();
    const kur = e.target.closest('[data-guncelleme-kur]');
    if (kur) return guncellemeKurBaslat();
    const onizle = e.target.closest('[data-guncelleme-onizle]');
    if (onizle) return guncellemeOnizlemeAc(onizle.dataset.guncellemeOnizle);
  });

  $('#modalSar').onclick = (e) => { if (e.target === $('#modalSar')) modalKapat(); };
  document.addEventListener('click', async (e) => {
    const git = e.target.closest('[data-git]'); if (git) { e.preventDefault(); await gorunumeGit(git.dataset.git); return; }
    const pg = e.target.closest('[data-profil-git]'); if (pg) { await profilIleBordroyaGit(pg.dataset.profilGit); return; }
    const izin = e.target.closest('[data-izin-ekle]'); if (izin) { izinModalAc(); return; }
    const maas = e.target.closest('[data-maas-hesapla]'); if (maas) { await maasHesapla(); return; }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('#sagMenu').hidden) { sagMenuKapat(); return; }
      if (!$('#modalSar').hidden) { modalKapat(); return; }
    }
    if (e.key === 'F2') {
      if (S.view === 'puantaj') { e.preventDefault(); if (!$('#btnPuantajKaydet').disabled) $('#btnPuantajKaydet').click(); }
      else if (S.view === 'ayar') { e.preventDefault(); $('#btnAyarKaydet').click(); }
    }
    if (e.key === 'F5') { e.preventDefault(); $('#btnYenile').click(); }
  });
}

/* ---------- başlangıç ---------- */
baglantilariKur();
$('#inpKidemTarih').value = bugunYerel();
