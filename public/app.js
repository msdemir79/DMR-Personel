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
};
const DONGU = ['C', 'T', 'B', 'Y', 'S', 'U', 'M', 'D', ''];

/* ---------- iletişim ---------- */
function oturumDustu() {
  S.puantaj = null;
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
  if (!bs.subeler.some((s) => s.id === S.subeId)) S.subeId = bs.subeler[0]?.id || 0;
  oturumKullaniciYaz(); subeKontrolleriDoldur(); donemKontrolleriDoldur(); profilDugmeYaz(); gorunumKur();
  await veriCek();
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
  ayar: ['Ayarlar', 'Parametreler, tanımlar ve kullanıcılar', 'Ayar'],
};
function gorunumKur() {
  const meta = GORUNUMLER[S.view] || GORUNUMLER.dashboard;
  $('#sayfaBaslik').textContent = meta[0]; $('#sayfaAlt').textContent = meta[1];
  $$('.navItem').forEach((b) => b.classList.toggle('aktif', b.dataset.view === S.view));
  for (const [v, m] of Object.entries(GORUNUMLER)) { const el = $('#view' + m[2]); if (el) el.hidden = v !== S.view; }
  $('#btnYazdir').hidden = ['dashboard', 'ayar'].includes(S.view);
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
  let p, b, k, bd;
  try {
    [p, b, k, bd] = await Promise.all([
      api(`/personeller?sube_id=${ctx.subeId}&durum=`),
      api(`/bordro?${q}&profil=${ctx.profil}`),
      api(`/kpi?${q}`),
      api(`/bordro?${q}&profil=${diger}`),
    ]);
  } catch (e) { if (tur === veriCek.tur) { durumYaz(e.message, 'hata'); if ($('#uygulama').hidden === false) bildir(e.message, true); } return; }
  if (tur !== veriCek.tur) return;
  S.personeller = p; S.bordroRows = b.rows; S.toplamlar = b.toplamlar; S.digerBordro = bd; S.kpi = k;
  try {
    if (ctx.view === 'dashboard') dashboardYaz();
    else if (ctx.view === 'personel') personelYaz();
    else if (ctx.view === 'puantaj') await puantajCek(tur);
    else if (ctx.view === 'izin') await izinYaz(tur);
    else if (ctx.view === 'bordro') bordroYaz();
    else if (ctx.view === 'kidem') await kidemYaz(tur);
    else if (ctx.view === 'ayar') ayarYaz();
  } catch (e) { if (tur === veriCek.tur) { durumYaz(e.message, 'hata'); bildir(e.message, true); } return; }
  if (tur !== veriCek.tur) return;
  durumYaz(`${donemBaslik()} · ${subeAdi() || 'Tüm şubeler'} · ${S.personeller.length} personel`);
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
      <td><button type="button" class="btn mini" data-personel-ac="${p.id}">Düzenle</button></td></tr>`).join('')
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
    ${sekmeler.map((s, i) => `<div class="formGrid" data-panel="${esc(s)}" ${i ? 'hidden' : ''}>${alanHtml(s)}</div>`).join('')}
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
    onDelete: async () => { await api('/personel/' + id, { method: 'DELETE' }); await veriCek(); bildir('Personel kaydı silindi.'); },
  });
}
function yeniPersonelAc() {
  const p = { durum: 'calisan', cinsiyet: 'E', gunluk_calisma_saati: 8, haftalik_calisma_saati: 45, agi_dahil: 1 };
  acModal({ baslik: 'Yeni Personel', altBaslik: S.subeId ? subeAdi() : 'Şube seçilmedi', govde: personelFormHtml(p), onSave: (g) => kaydetPersonel(0, g), saveText: 'Personel Ekle', genis: true });
}

/* ---------- puantaj ---------- */
async function puantajCek(tur = null) {
  const ctx = { yil: S.yil, ay: S.ay, subeId: S.subeId, profil: S.profil };
  const data = await api(`/puantaj?yil=${ctx.yil}&ay=${ctx.ay}&sube_id=${ctx.subeId}`);
  if (tur !== null && tur !== veriCek.tur) return;
  const gunSayisi = new Date(ctx.yil, ctx.ay, 0).getDate();
  S.puantaj = { ...data, ...ctx, gunSayisi, kirli: new Set() };
  const P = S.puantaj;
  $('#puantajLegend').innerHTML = S.bs.izinKodlari.filter((k) => k.kod).map((k) => `<span class="legendChip kod-${esc(k.kod)}">${esc(k.kod)} = ${esc(k.ad)}</span>`).join('') + '<span class="legendNot">Tek tık: durum değiştir · Çift tık: saat / not</span>';
  const gunBaslik = [];
  for (let g = 1; g <= gunSayisi; g++) {
    const tatil = [0, 6].includes(new Date(ctx.yil, ctx.ay - 1, g).getDay());
    gunBaslik.push(`<th class="gunBaslik ${tatil ? 'haftaSonu' : ''}" title="${g} ${AYNAMES[ctx.ay - 1]}">${g}</th>`);
  }
  const ozetBasliklar = [['eksikSaat', 'Eksik sa'], ['eksikGun', 'Eksik gün'], ['puantajGunu', 'P.Gün'], ['calisilan', 'Ç.Gün'], ['haftaTatili', 'H.Tatili'], ['bayram', 'Bayram'], ['ucretsiz', 'Ücretsiz'], ['rapor', 'Rapor'], ['yillik', 'Yıllık iz'], ['devamsiz', 'Devamsız'], ['mazeret', 'Mazeret'], ['fm1', 'FM1'], ['bayramSaat', 'Bay. mesai'], ['fm2', 'FM2']];
  const t = $('#tabloPuantaj');
  t.innerHTML = `<thead><tr><th class="sab">Personel</th>${gunBaslik.join('')}${ozetBasliklar.map(([k, ad2]) => `<th class="ozet ozetBaslik" title="${esc(ad2)}">${esc(ad2)}</th>`).join('')}</tr></thead>
    <tbody>${P.personeller.map((p, i) => {
      const satir = P.hucreler[p.id] || {};
      const gunler = [];
      for (let g = 1; g <= gunSayisi; g++) {
        const h = satir[g] || BOS_HUCRE(); const tatil = [0, 6].includes(new Date(ctx.yil, ctx.ay - 1, g).getDay());
        const kod = h.durum || ''; const gecerli = S.bs.izinKodlari.some((x) => x.kod === kod);
        gunler.push(`<td class="gun ${tatil ? 'haftaSonu' : ''} ${gecerli && kod ? 'kod-' + kod : ''}" data-p="${p.id}" data-g="${g}" data-tatil="${tatil ? '1' : '0'}" title="${esc(kod ? kodAdi(kod) : '')}">${esc(kod)}</td>`);
      }
      return `<tr data-p="${p.id}"><td class="sab"><div class="adHucre"><span class="siraNo">${i + 1}</span><div><strong>${esc(p.ad_soyad)}</strong><span class="altYazi">${esc([p.sicil, p.tc_no].filter(Boolean).join(' · ') || '—')}</span></div></div></td>${gunler.join('')}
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
  $('#puantajOzet').innerHTML = `<span class="cip"><b>${P.personeller.length}</b> personel</span><span class="cip"><b>${P.gunSayisi}</b> gün</span><span class="cip">${S.ayar.mazeret_ucretli === '0' ? 'Mazeret izni ücretsiz sayılıyor' : 'Mazeret izni ücretli sayılıyor'}</span>${n ? `<span class="cip uyari"><b>${n}</b> personel kaydedilmedi</span>` : ''}`;
}
function ozetHesapla(tr) {
  const pid = tr.dataset.p; const hucreler = S.puantaj.hucreler[pid] || {};
  const o = { eksikSaat: 0, eksikGun: 0, puantajGunu: 0, calisilan: 0, haftaTatili: 0, bayram: 0, ucretsiz: 0, rapor: 0, yillik: 0, devamsiz: 0, mazeret: 0, fm1: 0, fm2: 0, bayramSaat: 0 };
  for (const h of Object.values(hucreler)) {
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

/* ---------- izin ---------- */
async function izinYaz(tur = null) {
  const [rows, bak] = await Promise.all([
    api(`/izinler?sube_id=${S.subeId}&yil=${S.yil}&ay=${S.ay}`),
    api(`/izin-bakiye?sube_id=${S.subeId}&yil=${S.yil}`),
  ]);
  if (tur !== null && tur !== veriCek.tur) return;
  $('#bakiyeYil').textContent = `${bak.yil} · yıllık hak: ${bak.hak} gün`;
  $('#tabloIzinBakiye').innerHTML = `<thead><tr><th>Personel</th><th>Sicil</th><th>Giriş</th><th class="sayi">Hak</th><th class="sayi">Kullanılan</th><th class="sayi">Kalan</th></tr></thead>
    <tbody>${bak.satirlar.map((r, i) => `<tr><td><span class="siraNo">${i + 1}</span> &nbsp;${esc(r.ad_soyad)}</td><td>${esc(r.sicil || '—')}</td><td>${esc(trTarih(r.giris_tarihi) || '—')}</td>
      <td class="sayi">${esc(bak.hak)}</td><td class="sayi">${esc(r.kullanilan)}</td><td class="sayi ${r.kalan < 0 ? 'negatif' : ''}">${esc(r.kalan)}</td></tr>`).join('') || `<tr><td colspan="6" class="bos">Bu yılda çalışan personel yok.</td></tr>`}</tbody>`;
  $('#izinDonem').textContent = `${donemBaslik()} dönemiyle kesişen kayıtlar`;
  $('#tabloIzin').innerHTML = `<thead><tr><th>Personel</th><th>Tür</th><th>Başlangıç</th><th>Bitiş</th><th class="sayi">Gün</th><th>Ücretli</th><th>Açıklama</th><th></th></tr></thead>
    <tbody>${rows.map((r) => `<tr><td>${esc(r.ad_soyad)}</td><td><span class="rozet notr">${esc(r.tur)}</span></td><td>${esc(trTarih(r.baslangic))}</td><td>${esc(trTarih(r.bitis))}</td>
      <td class="sayi">${esc(r.gun_sayisi)}</td><td>${r.ucretli ? 'Evet' : 'Hayır'}</td><td>${esc(r.aciklama || '—')}</td>
      <td><button type="button" class="btn mini tehlike" data-izin-sil="${r.id}">Sil</button></td></tr>`).join('') || `<tr><td colspan="8" class="bos">Bu dönemde izin kaydı yok.</td></tr>`}</tbody>`;
}
async function izinSil(id, btn) {
  if (!btn.dataset.onay) {
    btn.dataset.onay = '1'; btn.textContent = 'Onayla'; setTimeout(() => { if (btn.isConnected) { btn.textContent = 'Sil'; delete btn.dataset.onay; } }, 3000); return;
  }
  try {
    const r = await api('/izin/' + id, { method: 'DELETE' });
    let rec = null; try { rec = await bordroTazele(null, undefined, { sessiz: true }); } catch (e) { bildir(e.message, true); }
    await veriCek();
    bildir(`İzin kaydı silindi${r.silinen ? `, ${r.silinen} puantaj günü geri alındı` : ''}${rec ? ` · ${rec.adet} bordro yenilendi` : ''}.`);
  } catch (e) { bildir(e.message, true); }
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
    <div class="formNot genis">İzin kaydı, seçilen tarih aralığındaki boş/çalışılan puantaj günlerine ilgili kodla işlenir. Elle girilmiş saatler korunur.</div></div>`;
  acModal({
    baslik: 'İzin Kaydı', altBaslik: `${donemBaslik()} dönemi`, govde, saveText: 'Kaydet', genis: true,
    onSave: async (g) => {
      if (g.bitis.value < g.baslangic.value) throw new Error('Bitiş tarihi başlangıçtan önce olamaz.');
      const r = await api('/izin', { method: 'POST', data: { personel_id: +g.personel_id.value, tur: g.tur.value, baslangic: g.baslangic.value, bitis: g.bitis.value, ucretli: g.ucretli.value === '1', aciklama: g.aciklama.value } });
      let rec = null; try { rec = await bordroTazele(null, undefined, { sessiz: true }); } catch (e) { bildir(e.message, true); }
      await veriCek();
      bildir(`İzin kaydı eklendi (${r.gun_sayisi} gün)` + (r.isaretlenen ? ` · ${r.isaretlenen} güne “${r.puantaj_kod}” işlendi` : '') + (rec ? ` · ${rec.adet} bordro yenilendi` : ''));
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
  $('#bordroAciklama').textContent = p.aciklama + (S.profil === 'net' ? ' Resmî beyan yerine geçmez.' : ' Kümülatif vergi, aynı yılın önceki resmî bordro satırlarından hesaplanır; yılı baştan sona sırayla hesaplayın.');
  const uy = $('#bordroAyarUyari');
  if (S.profil === 'resmi' && eksik.length) {
    const adlar = eksik.map((k) => (S.bs.ayarList.find((a) => a.anahtar === k) || {}).etiket || k);
    uy.hidden = false; uy.className = 'uyariKart';
    uy.innerHTML = `<svg class="ico"><use href="#ico-info"/></svg><div><strong>Resmî bordro için ${eksik.length} zorunlu ayar eksik.</strong><div class="minik">${esc(adlar.join(', '))}</div></div><button type="button" class="btn mini" data-git="ayar">Ayarlara git</button>`;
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
  if (profil === 'resmi' && (S.bs.eksikAyarlar || []).length) { bildir('Resmî bordro için ayarlar eksik. Ayarlar ekranından zorunlu alanları doldurun.', true); return; }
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
  $('#tabloPersonel').addEventListener('click', (e) => { const tr = e.target.closest('tr[data-id]'); if (tr) personelModal(+tr.dataset.id); });

  $('#btnPuantajKaydet').onclick = async () => {
    try { await puantajKaydet(); await veriCek(); } catch (e) { bildir(e.message, true); }
  };
  $('#btnIzinEkle').onclick = izinModalAc;
  $('#tabloIzin').addEventListener('click', (e) => { const b = e.target.closest('[data-izin-sil]'); if (b) izinSil(+b.dataset.izinSil, b); });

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

  $('#modalSar').onclick = (e) => { if (e.target === $('#modalSar')) modalKapat(); };
  document.addEventListener('click', async (e) => {
    const git = e.target.closest('[data-git]'); if (git) { e.preventDefault(); await gorunumeGit(git.dataset.git); return; }
    const pg = e.target.closest('[data-profil-git]'); if (pg) { await profilIleBordroyaGit(pg.dataset.profilGit); return; }
    const izin = e.target.closest('[data-izin-ekle]'); if (izin) { izinModalAc(); return; }
    const maas = e.target.closest('[data-maas-hesapla]'); if (maas) { await maasHesapla(); return; }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#modalSar').hidden) { modalKapat(); return; }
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
