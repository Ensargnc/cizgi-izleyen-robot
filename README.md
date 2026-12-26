# Çizgi İzleyen Robot Simülasyonu

Tarayıcıda çalışan bir çizgi izleyen robot. Robotun altındaki 5 sensör çizginin nerede olduğunu okur, PID kontrolü de ne kadar döneceğine karar verir. Katsayıları kaydırıcıyla değiştirip robotun nasıl davrandığını görebilirsin.

![Robot önce yalnız P ile pistten çıkıyor, sonra PID ile turu tamamlıyor](gorsel/robot.gif)

*Önce yalnız P: robot savrulup pistten çıkıyor. Sonra PID: turu 10,65 saniyede tamamlıyor.*

## Neler var?

- Kolay ve zor olmak üzere iki pist
- Kp, Ki, Kd ve hız ayarı, 6 hazır ayar
- Tur süresi, ortalama hata, salınım ve anlık hata grafiği
- Motor gecikmesi ve sensör okuma gecikmesi: gerçek robottaki gibi hemen tepki vermez
- Sayfada Arduino için örnek PID döngüsü

## Çalıştırma

`index.html` dosyasına çift tıkla. Kurulum gerekmez.

## PID ayarını bilgisayara buldurmak

`ayarla.js`, robotu ekransız sürdürüp en iyi katsayıları arar. İki yöntemi karşılaştırır: rastgele arama ve Twiddle.

```
node ayarla.js
```

Hız 200, her yöntem 80 deneme. Puan, iki pistteki ortalama hatadır, küçük olan iyidir:

| Ayar | Kp | Ki | Kd | Puan |
|---|---|---|---|---|
| Dengeli PD (elle) | 5,00 | 0,00 | 0,70 | 0,251 |
| PID (elle) | 5,00 | 1,00 | 0,70 | 0,225 |
| Rastgele arama | 6,48 | 2,27 | 0,96 | 0,196 |
| **Twiddle** | 6,28 | 1,02 | 0,93 | **0,193** |

## Dosyalar

| Dosya | İşi |
|---|---|
| `sim.js` | Fizik, sensörler ve PID |
| `index.html` | Ekran ve kaydırıcılar |
| `ayarla.js` | Katsayı arama |
| `ayarla.test.js` | 10 test, `node --test` ile çalışır |

## Sınırı

Bu bir simülasyondur, gerçek bir robotta denenmedi. Bulunan katsayılar gerçek robotta yeniden ayarlanmalıdır.

Kod, yapay zekâ desteğiyle geliştirildi.
