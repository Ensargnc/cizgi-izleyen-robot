// Robotun PID katsayılarını (Kp, Ki, Kd) bilgisayara buldurur.
//
// Çalıştırma:  node ayarla.js
//
// FİKİR: OPTİMİZASYON
// Elimizde bir "not veren" fonksiyon var: verilen Kp/Ki/Kd ile robotu ekransız
// olarak sürdürür ve ne kadar kötü sürdüğünü bir sayıyla söyler (puan: küçük =
// iyi). Optimizasyon, bu sayıyı en küçük yapan ayarı aramaktır. Sinir ağında
// da aynı şeyi yapmıştık (kaybı küçültmek), ama orada türev vardı ve gradyan
// inişi kullandık. Burada robotun puanının türevini bilmiyoruz. Bu yüzden
// türev kullanmayan iki yöntem deniyoruz:
//   1) Rastgele arama: rastgele ayarlar dene, en iyisini tut.
//   2) Twiddle: bir ayardan başla, her katsayıyı biraz artırıp azalt, işe
//      yarayan yöne daha cesur, yaramayana daha temkinli adım at.
const Sim = require('./sim.js');

// Sayfadaki kaydırıcıların aralıkları: bulunan ayar sayfada denenebilsin
const SINIRLAR = { kp: [0, 12], ki: [0, 4], kd: [0, 1.5] };
const ADLAR = Object.keys(SINIRLAR);

const HIZ = 200;     // sabit hız (sayfanın varsayılanı)
const DT = 1 / 240;  // sayfadaki zaman adımının aynısı
const SURE = 22;     // her pistte 22 saniye (yaklaşık 2 tur)
const EN_BUYUK_HATA = 3;  // çizgi kaybolunca hata ±3 sayılır

function sinirla(P) {
  const sonuc = {};
  for (const ad of ADLAR) {
    const [a, b] = SINIRLAR[ad];
    sonuc[ad] = Math.max(a, Math.min(b, P[ad]));
  }
  return sonuc;
}

// Not verme: robotu her pistte SURE saniye sürdür, ortalama |hata|'yı ölç.
// Pistten çıkarsa en kötü hatadan (3) da kötü bir ceza alır. Erken çıkan daha
// çok ceza alır. Böylece "pistten çıkmayan en kötü ayar" bile her zaman
// "pistten çıkan en iyi ayar"dan iyi sayılır.
function puanla(P, pistler = ['kolay', 'zor']) {
  const detay = pistler.map(pist => {
    const s = Sim.create(pist);
    const ayar = { kp: P.kp, ki: P.ki, kd: P.kd, v: HIZ };
    let t = 0, toplam = 0, n = 0;
    while (t < SURE) {
      Sim.step(s, ayar, DT);
      t += DT;
      toplam += Math.min(Math.abs(s.e), EN_BUYUK_HATA);
      n++;
      if (s.off) break;
    }
    const ortHata = toplam / n;
    const puan = s.off ? EN_BUYUK_HATA * (2 - t / SURE) : ortHata;
    return { pist, ortHata, cikti: s.off, sure: t, puan };
  });
  const puan = detay.reduce((a, d) => a + d.puan, 0) / detay.length;
  return { puan, detay };
}

// TWIDDLE (koordinat inişi): Sebastian Thrun'ın robotik derslerinde PID
// ayarı için anlattığı yöntem.
//   Her katsayı için bir adım boyu (dp) tut. Sırayla her katsayıyı:
//     - dp kadar artır. Daha iyiyse kabul et ve dp'yi büyüt (1.1 katı).
//     - değilse dp kadar azalt. Daha iyiyse kabul et ve dp'yi büyüt.
//     - ikisi de kötüyse eski değerde kal ve dp'yi küçült (0.9 katı).
//   Adımlar küçüldükçe arama en iyi noktanın etrafında incelir.
function twiddle(puanFn, baslangic, butce = 100, herDenemede = null,
                 adimlar = { kp: 1, ki: 0.5, kd: 0.2 }) {
  let p = sinirla(baslangic);
  const dp = { ...adimlar };
  let deneme = 0;
  const gecmis = [];

  function dene(aday) {
    if (herDenemede) herDenemede(aday);
    const puan = puanFn(aday);
    deneme++;
    return puan;
  }

  let enIyi = dene(p);
  gecmis.push({ deneme, P: p, puan: enIyi, enIyi });

  // Adımlar çok küçüldüyse aramanın anlamı kalmaz
  while (deneme < butce && ADLAR.reduce((a, ad) => a + dp[ad], 0) > 1e-3) {
    for (const ad of ADLAR) {
      let iyilesti = false;
      for (const yon of [+1, -1]) {
        if (deneme >= butce) break;
        const aday = sinirla({ ...p, [ad]: p[ad] + yon * dp[ad] });
        if (aday[ad] === p[ad]) continue;  // sınıra dayandı, boşuna deneme
        const puan = dene(aday);
        if (puan < enIyi) {
          enIyi = puan;
          p = aday;
          iyilesti = true;
        }
        gecmis.push({ deneme, P: aday, puan, enIyi });
        if (iyilesti) break;
      }
      dp[ad] *= iyilesti ? 1.1 : 0.9;
    }
  }
  return { enIyi: p, puan: enIyi, gecmis };
}

// Tekrarlanabilir rastgele sayılar (aynı tohum = aynı sayılar). Math.random'ın
// tohumu ayarlanamadığı için küçük bir üreteç (mulberry32) kullanıyoruz.
function rastgeleUretec(tohum) {
  return function () {
    tohum = (tohum + 0x6D2B79F5) | 0;
    let t = Math.imul(tohum ^ (tohum >>> 15), 1 | tohum);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// RASTGELE ARAMA: hiçbir akıl yürütme yok, sadece şans. Karşılaştırma için
// iyi bir "taban çizgisi": akıllı yöntem bundan iyi değilse işe yaramıyordur.
function rastgeleArama(puanFn, butce = 100, tohum = 1) {
  const rastgele = rastgeleUretec(tohum);
  let enIyi = null, enIyiPuan = Infinity;
  const gecmis = [];
  for (let deneme = 1; deneme <= butce; deneme++) {
    const aday = {};
    for (const ad of ADLAR) {
      const [a, b] = SINIRLAR[ad];
      aday[ad] = a + rastgele() * (b - a);
    }
    const puan = puanFn(aday);
    if (puan < enIyiPuan) { enIyiPuan = puan; enIyi = aday; }
    gecmis.push({ deneme, P: aday, puan, enIyi: enIyiPuan });
  }
  return { enIyi, puan: enIyiPuan, gecmis };
}

// Sayfadaki kaydırıcıların adımları: Kp ve Ki 0.1, Kd 0.05
const ADIMLAR = { kp: 0.1, ki: 0.1, kd: 0.05 };
function kaydiriciyaYuvarla(P) {
  const sonuc = {};
  for (const ad of ADLAR) {
    // Önce adım sayısını yuvarla, sonra küçük kayan nokta artıklarını temizle
    sonuc[ad] = Number((Math.round(P[ad] / ADIMLAR[ad]) * ADIMLAR[ad]).toFixed(2));
  }
  return sinirla(sonuc);
}

const PRESETS = [  // index.html'deki hazır ayarlar
  { n: 'Sadece P', kp: 3, ki: 0, kd: 0 },
  { n: 'Az D', kp: 3, ki: 0, kd: 0.2 },
  { n: 'Dengeli PD', kp: 5, ki: 0, kd: 0.7 },
  { n: 'PID', kp: 5, ki: 1, kd: 0.7 },
  { n: 'Agresif', kp: 8, ki: 0, kd: 0.2 },
  { n: 'Uyuşuk', kp: 1, ki: 0, kd: 0.7 },
];

const yaz = P => `Kp ${P.kp.toFixed(2)}  Ki ${P.ki.toFixed(2)}  Kd ${P.kd.toFixed(2)}`;
const durum = s => s.detay.map(d => `${d.pist}: ${d.cikti ? 'PİSTTEN ÇIKTI' : 'hata ' + d.ortHata.toFixed(3)}`).join(', ');

function main(butce = 80) {
  const puanFn = P => puanla(P).puan;
  const baslangic = PRESETS[0];
  console.log(`Her deneme: robot kolay ve zor pistte ${SURE}'er saniye sürülür, hız ${HIZ}.`);
  console.log('Puan = ortalama |hata| (küçük = iyi). Pistten çıkmak 3\'ten büyük ceza.\n');
  console.log(`Başlangıç (${baslangic.n}): ${yaz(baslangic)}  puan ${puanFn(baslangic).toFixed(3)}\n`);

  console.log(`--- Twiddle (${butce} deneme) ---`);
  let sonGorulen = Infinity;
  const t0 = Date.now();
  const tw = twiddle(puanFn, baslangic, butce);
  for (const g of tw.gecmis) {
    if (g.enIyi < sonGorulen) {  // sadece iyileşmeleri göster
      console.log(`deneme ${String(g.deneme).padStart(3)}: puan ${g.enIyi.toFixed(3)}   ${yaz(g.P)}`);
      sonGorulen = g.enIyi;
    }
  }
  console.log(`(${((Date.now() - t0) / 1000).toFixed(1)} sn)\n`);

  console.log(`--- Rastgele arama (${butce} deneme) ---`);
  const ra = rastgeleArama(puanFn, butce, 1);
  console.log(`en iyi: puan ${ra.puan.toFixed(3)}   ${yaz(ra.enIyi)}\n`);

  console.log('--- Karşılaştırma ---');
  const satirlar = PRESETS.map(p => [p.n, p]);
  satirlar.push(['Rastgele arama', ra.enIyi], ['Twiddle', tw.enIyi]);
  for (const [ad, P] of satirlar) {
    const s = puanla(P);
    console.log(`${ad.padEnd(15)} puan ${s.puan.toFixed(3).padStart(6)}   ${yaz(P)}   ${durum(s)}`);
  }

  const kazanan = tw.puan <= ra.puan ? tw.enIyi : ra.enIyi;
  const sayfa = kaydiriciyaYuvarla(kazanan);
  console.log(`\nSayfada dene: Kp ${sayfa.kp}, Ki ${sayfa.ki}, Kd ${sayfa.kd}, hız ${HIZ}` +
              `  (yuvarlanmış hali puan ${puanla(sayfa).puan.toFixed(3)})`);
}

module.exports = { SINIRLAR, sinirla, puanla, twiddle, rastgeleArama, rastgeleUretec, kaydiriciyaYuvarla };

if (require.main === module) main(Number(process.argv[2]) || 80);
