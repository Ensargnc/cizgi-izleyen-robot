// ayarla.js için testler.  Çalıştırma: node --test
const test = require('node:test');
const assert = require('node:assert');
const { SINIRLAR, sinirla, puanla, twiddle, rastgeleArama, kaydiriciyaYuvarla } = require('./ayarla.js');

// Gerçek robot yerine, en iyi noktası bilinen bir "çanak": (2, 1, 0.5)'te en düşük
const canak = p => (p.kp - 2) ** 2 + (p.ki - 1) ** 2 + 4 * (p.kd - 0.5) ** 2;

function sayac(fn) {
  const sarili = p => { sarili.n++; return fn(p); };
  sarili.n = 0;
  return sarili;
}

function sinirlarIcinde(p) {
  return Object.entries(SINIRLAR).every(([ad, [a, b]]) => p[ad] >= a && p[ad] <= b);
}

test('sinirla: değerleri sayfadaki kaydırıcı aralığına çeker', () => {
  assert.deepStrictEqual(sinirla({ kp: -1, ki: 9, kd: 0.3 }), { kp: 0, ki: 4, kd: 0.3 });
});

test('puanla: iyi ayar düşük puan alır ve pistten çıkmaz', () => {
  const s = puanla({ kp: 5, ki: 0, kd: 0.7 });  // sayfadaki "Dengeli PD"
  assert.ok(s.puan < 0.5, `puan ${s.puan}`);
  assert.ok(s.detay.every(d => !d.cikti));
});

test('puanla: pistten çıkan ayar cezalı, en iyi sürüşten her zaman kötü', () => {
  const s = puanla({ kp: 5, ki: 0, kd: 0 });  // D olmadan zor pistte savrulur
  assert.ok(s.detay.some(d => d.cikti));
  assert.ok(s.puan > 3, `puan ${s.puan}`);
});

test('puanla: aynı ayar her zaman aynı puanı verir (rastgelelik yok)', () => {
  const P = { kp: 4, ki: 0.5, kd: 0.5 };
  assert.strictEqual(puanla(P).puan, puanla(P).puan);
});

test('twiddle: çanağın dibini bulur, bütçeyi aşmaz, sınır dışına çıkmaz', () => {
  const f = sayac(canak);
  const sonuc = twiddle(f, { kp: 6, ki: 3, kd: 1.2 }, 300, (p) => assert.ok(sinirlarIcinde(p)));
  assert.ok(f.n <= 300, `${f.n} deneme`);
  // Twiddle dibin etrafında zikzak çizerek yavaşça yaklaşır: 300 denemede yakın,
  // tam üstünde değil
  assert.ok(Math.abs(sonuc.enIyi.kp - 2) < 0.3, JSON.stringify(sonuc.enIyi));
  assert.ok(Math.abs(sonuc.enIyi.ki - 1) < 0.3);
  assert.ok(Math.abs(sonuc.enIyi.kd - 0.5) < 0.1);
  assert.ok(sonuc.puan < 0.1);
  assert.strictEqual(sonuc.puan, canak(sonuc.enIyi));
});

test('twiddle: uzun aramada rastgele aramadan daha iyi bulur', () => {
  const t = twiddle(canak, { kp: 6, ki: 3, kd: 1.2 }, 1000);
  const r = rastgeleArama(canak, 1000, 7);
  assert.ok(t.puan < r.puan / 2, `twiddle ${t.puan}, rastgele ${r.puan}`);
});

test('twiddle: geçmişteki en iyi puan hiç kötüleşmez', () => {
  const { gecmis } = twiddle(canak, { kp: 6, ki: 3, kd: 1.2 }, 100);
  for (let i = 1; i < gecmis.length; i++) assert.ok(gecmis[i].enIyi <= gecmis[i - 1].enIyi);
});

test('rastgeleArama: bütçe kadar dener, gördüğünün en iyisini döner, tekrarlanabilir', () => {
  const f = sayac(canak);
  const a = rastgeleArama(f, 50, 7);
  assert.strictEqual(f.n, 50);
  assert.ok(sinirlarIcinde(a.enIyi));
  assert.strictEqual(a.puan, Math.min(...a.gecmis.map(g => g.puan)));
  assert.deepStrictEqual(rastgeleArama(canak, 50, 7).enIyi, a.enIyi);
});

test('gerçek robot: twiddle kötü başlangıcı az denemede belirgin iyileştirir', () => {
  const f = p => puanla(p).puan;
  const baslangic = { kp: 3, ki: 0, kd: 0 };  // sayfadaki "Sadece P": pistten çıkar
  const sonuc = twiddle(f, baslangic, 30);
  assert.ok(sonuc.puan < 1, `puan ${sonuc.puan}`);
  assert.ok(sonuc.puan < f(baslangic) / 3);
});

test('kaydiriciyaYuvarla: sayfadaki kaydırıcı adımlarına yuvarlar (Kp/Ki 0.1, Kd 0.05)', () => {
  assert.deepStrictEqual(kaydiriciyaYuvarla({ kp: 4.2371, ki: 0.0499, kd: 0.6624 }),
                         { kp: 4.2, ki: 0, kd: 0.65 });
});
