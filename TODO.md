# TODO: Cavos ve Reflector

Proje teslim edildi. Bu liste, demoyu kolaylaştırmak ve bonus almak için yapılacak son işler.

**Takvim:** ilk haller 19 Aralık akşamı · son karar 20 Aralık 15:00 · son merge 20 Aralık 18:00

**Kural:** 15:00'te sorunsuz çalışmayan işi bırakıyoruz. `main` hep çalışır durumda kalıyor.

## Önce

- [ ] Mentorlara sor: teslimden sonra repo ve site güncellenebiliyor mu? — **Büşra** · 19 Ara
- [ ] cavos.xyz'de uygulama oluştur, App ID'yi al (ücretli plan isterse alma) — **Nazan** · 19 Ara
- [ ] Cavos'ta izinli adresler: `https://tilscan.vercel.app` ve `http://localhost:3000` — **Nazan** · 19 Ara
- [ ] Cavos'ta Google ve e-posta girişini aç — **Nazan** · 19 Ara

## Cavos: Google veya e-postayla giriş — Nazan

Branch: `feat/cavos-login` · Dosyalar: `use-wallet.ts`, `wallet-gate.tsx`

- [ ] `@cavos/kit` paketini ekle, App ID'yi ortam değişkeni yap
- [ ] Giriş ekranına ikinci seçenek olarak ekle, Freighter aynen kalsın
- [ ] Yeni hesabı testnet'te aç ve test XLM'i otomatik yükle
- [ ] İşlemleri Cavos cüzdanıyla imzala
- [ ] Sayfa yenilenince giriş açık kalsın, çıkış yapılabilsin
- [ ] Baştan sona dene: giriş → Add $10 → limitler → örnek kodu öde → para çek
- [ ] Hızlı ödemeyi dene
- [ ] Freighter ile ödemenin hâlâ çalıştığını dene
- [ ] Telefonda dene; çalışırsa "bilgisayarda aç" mesajını güncelle
- [ ] App ID'yi Vercel'e ekle

## Reflector: piyasa kuruyla karşılaştırma — Büşra

Branch: `feat/reflector-rate` · Dosyalar: yeni `lib/reflector.ts`, `scan/confirm.tsx`

- [x] Mainnet kontratından kuru oku (sadece okuma, imza gerekmiyor)
- [x] Onay ekranına "Gaian'ın kuru piyasadan %X farklı" satırını ekle
- [x] VND listede yok: Vietnam kodunda satırı gösterme
- [x] Reflector cevap vermezse veya fiyat eskiyse satırı gizle, ödemeyi durdurma
- [x] Brezilya ve Vietnam koduyla dene

## Birlikte kontrol

- [ ] Büşra'nın PR'ını test et — **Nazan** · 20 Ara
- [ ] Nazan'ın PR'ını kendi Google hesabınla test et — **Büşra** · 20 Ara
- [ ] Karar: hangileri merge edilecek? — **Nazan + Büşra** · 20 Ara 15:00

## Merge sonrası

- [ ] README: Cavos, Reflector ve yeni "Try it" adımları — **Nazan** · 20 Ara
- [ ] README ekran görüntülerini yenile — **Nazan** · 20 Ara
- [ ] Canlı sitede Google girişiyle bir ödeme dene — **Nazan + Büşra** · 20 Ara
- [ ] Passport'taki açıklamayı güncelle (izin varsa) — **Büşra** · 20 Ara
- [ ] Vakit kalırsa videoyu yeniden çek — **Büşra** · 20 Ara
- [ ] Bu dosyayı sil (son merge, 18:00'den önce) — **Nazan** · 20 Ara
