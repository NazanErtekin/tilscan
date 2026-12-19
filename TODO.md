# TODO

Teslim: 20 Aralık, Türkiye saatiyle 21:00 hedef (son sınır 21 Aralık 05:59).
Track: Stellar Payments with Fystack & Gaian.

Her maddede: kim yapacak · hangi gün. `⇄` birbirine bağlı işler.

## Kayıt ve organizasyon

- [x] Stellar Passport builder profili aç, GitHub'ı bağla (yoksa diskalifiye) — **Nazan** · 17 Ara
- [x] Stellar Passport builder profili aç, GitHub'ı bağla (yoksa diskalifiye) — **Büşra** · 17 Ara
- [ ] Takımı hackathon'a Passport üzerinden kaydet, repoyu Passport'a bağla (takım kaptanı) — **Büşra** · 17 Ara
- [ ] Mentorlara sor: bir proje hem sponsor track'e hem ana track'e girebilir mi? — **Büşra** · 17 Ara
- [x] Gün sonu karar: Gaian testnet'te mi, mainnet'te mi, yoksa B planı mı (Fystack / Abroad)? — **Nazan + Büşra** · 17 Ara (testnet)

## Akıllı kontrat (Soroban)

- [x] `spending-rules` kontratı: günlük limit, kasada kalacak en az tutar, hızlı/elle ödeme, harcama kaydı — **Nazan** · 17 Ara
- [x] Kontratı testnet'e deploy et, adresi README'ye yaz — **Nazan** · 17 Ara
- [x] Gerçek kasada `approve` + `spend` akışını bir kez elle dene — **Nazan** · 17 Ara

## Birikim (DeFindex, Blend)

- [x] DeFindex API anahtarı al (console.defindex.io) — **Nazan** · 17 Ara (gerek kalmadı, kasa kontratı doğrudan çağrılıyor)
- [x] Sıfırlamadan sonraki güncel testnet USDC kasa adresini bul — **Nazan** · 17 Ara
- [x] Kasaya yatır ve çek (API ile), `invest: false` sorununa bak — **Nazan** · 17 Ara (API yerine kontratla, kendi kasamızda)

## Ödeme (Gaian)

- [x] Gaian self-serve onboarding, API anahtarı al — **Büşra** · 17 Ara
- [x] API ile kullanıcı oluştur, KYC'yi başlat — **Büşra** · 17 Ara (test kullanıcısı 8 ülkede onaylı)
- [x] Sandbox VietQR koduyla fiyat teklifi al — **Büşra** · 17 Ara
- [x] Gaian'ın hangi ağı (testnet/mainnet) ve hangi USDC'yi kabul ettiğini öğren ⇄ kasa USDC'si — **Büşra** · 17 Ara (Stellar testnet, Circle USDC `GBBD47…LFLA5`; kasa Blend test USDC, uyuşmuyor)

## Backend (Next.js route handlers)

- [x] Kasa istemcisi: bakiye, yatırma, çekme (`src/lib/soroban.ts`) — **Nazan** · 18 Ara
- [x] Teklif tutarından gereken pay sayısını hesapla (yukarı yuvarla) — **Nazan** · 18 Ara
- [x] Relayer anahtarıyla `spend` çağrısı ⇄ Gaian teklif akışı — **Nazan** · 18 Ara
- [x] Onay (approve) verme ve "yetkiyi yenile" işlemi — **Nazan** · 18 Ara
- [x] Ödeme başarısız olursa USDC'yi kasaya geri yatırma — **Nazan** · 18 Ara
- [x] Gaian istemcisi: HMAC imzası, QR çözme, teklif, sipariş, durum (`src/server/gaian.ts`) — **Büşra** · 18 Ara

## UI (Next.js)

- [x] Freighter cüzdan bağlantısı — **Büşra** · 17 Ara
- [x] Ana ekran: bakiye — **Büşra** · 18 Ara
- [x] QR okutma + "QR yapıştır" alanı, 120 sn geri sayımlı onay ekranı — **Büşra** · 18 Ara
- [x] Kurallar ekranı: günlük limit, kasada kalacak en az tutar, hızlı ödeme aç/kapa — **Büşra** · 18 Ara
- [x] Harcama geçmişi (Horizon kayıtlarından) — **Büşra** · 19 Ara
- [x] Para ekleme ve çekme ekranları — **Büşra** · 19 Ara
- [x] Hata ve "tekrar yatır" ekranları — **Büşra** · 19 Ara

## Test ve deploy

- [x] Uçtan uca test: QR → teklif → `spend` → Gaian ödemesi → dekont — **Nazan** · 19 Ara (canlı sitede, Gaian sandbox ile elle ve hızlı ödeme)
- [x] Hata durumları: teklif süresi doldu, limit aşıldı, trustline yok, XLM yetersiz — **Nazan** · 19 Ara
- [x] Uygulamayı Vercel'e deploy et, ortam değişkenleri — **Nazan** · 19 Ara (https://tilscan.vercel.app)
- [x] Canlı sitede gerçek Freighter ile dene, telefonda sayfalara bak — **Nazan** · 19 Ara
- [ ] Hata düzeltme — **Nazan + Büşra** · 20 Ara

## Dokümantasyon ve teslim

- [x] README: ekran görüntüleri, mimari diyagram, nasıl çalıştırılır — **Büşra** · 19 Ara
- [x] README: kontrat adresleri ve kullanılan Stellar araçları güncel mi? — **Nazan** · 20 Ara
- [x] 3 dakikalık demo videosu, linki README'nin başına ekle — **Büşra** · 20 Ara
- [ ] Teslim formu: repo linki, video linki — **Büşra** · 20 Ara
- [ ] Son kontrol: repo public ve Passport'a bağlı mı — **Nazan + Büşra** · 20 Ara
- [ ] Türkiye saatiyle 21:00'de teslim — **Nazan + Büşra** · 20 Ara

## Zaman kalırsa

- [x] Ana ekranda faiz oranı (Blend havuzundan hesaplanıyor) — **Nazan**
- [ ] Reflector'dan bakiyenin yerel para karşılığı (testnet'te sadece ARS, BRL, MXN) — **Büşra**
- [ ] Fystack (Gaian çalışmazsa öncelikli B planı) — **Nazan**
- [ ] Bonus için ikinci ekosistem aracı (Cavos? Gaian G hesabı istiyor, uyumlu mu kontrol et) — **Büşra**
- [ ] Base'den Circle CCTP ile bakiye yükleme — **Nazan**
