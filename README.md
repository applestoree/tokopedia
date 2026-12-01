# Tokopedia Mobile Commerce

Aplikasi mobile-first berbasis React, Vite, TypeScript, dan Supabase. Katalog produk dan penyimpanan pesanan menggunakan tabel khusus Tokopedia di Supabase.

## Teknologi
- React 18 + TypeScript
- Vite 6
- React Router dengan HashRouter
- Supabase JavaScript SDK
- Tailwind CSS

## Menjalankan secara lokal
```bash
npm install
npm run dev
```

Buat file `.env.local` bila ingin menimpa konfigurasi project default:
```env
VITE_SUPABASE_URL=https://jhpbtooefyzdndstlzva.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
```

Build dan preview:
```bash
npm run build
npm run preview
```

## Supabase
Aplikasi menggunakan project Supabase `jhpbtooefyzdndstlzva` dan hanya mengakses resource ber-prefix `tokopedia`:
- `public.tokopedia_products`: katalog produk aktif, dibaca publik.
- `public.tokopedia_orders`: penyimpanan order checkout.

Frontend menggunakan publishable key, bukan service-role key. RLS harus tetap aktif. Jangan pernah memasukkan service-role key ke environment frontend.

Policy order saat ini menerima INSERT dari pengunjung tanpa login dengan validasi dasar. Artinya endpoint checkout publik masih dapat menerima order spam atau nilai pesanan yang dimanipulasi oleh client. Sebelum menerima transaksi produksi bernilai nyata, tambahkan rate limiting/anti-abuse serta validasi harga, stok, dan total di server. Jangan menganggap nilai total dari browser sebagai nilai pembayaran yang tervalidasi.

### Katalog dan Admin
Halaman `/#/admin` menampilkan produk aktif dalam mode baca saja. Policy saat ini hanya mengizinkan SELECT publik. Operasi tambah, ubah, dan hapus memerlukan autentikasi admin serta RLS policy berbasis role admin. Akses tulis publik tidak diaktifkan demi keamanan.

### Checkout
Checkout menyimpan satu produk per order ke `tokopedia_orders`, termasuk snapshot produk, alamat, metode pengiriman, metode pembayaran, subtotal, ongkir, diskon, dan total. Konfirmasi hanya ditampilkan setelah Supabase mengonfirmasi INSERT berhasil.

Keranjang dan alamat pengiriman tetap disimpan di localStorage perangkat. Metode pembayaran dan biaya pengiriman masih berupa opsi statis; aplikasi belum memproses pembayaran online atau memvalidasi stok/harga di server.

## GitHub Pages
Vite base path dikonfigurasi ke `/tokopedia/` dan routing menggunakan HashRouter:
- `/#/checkout`
- `/#/admin`
- `/#/<product-id>`

Setiap push ke `main` menjalankan workflow GitHub Actions untuk build dan deployment ke GitHub Pages. Pilih **GitHub Actions** sebagai Pages build source di repository Settings → Pages.

## Data produk
Katalog dibaca dari tabel `public.tokopedia_products` dan hanya produk dengan `is_active = true` yang ditampilkan. Tambahkan atau perbarui data katalog melalui Supabase Dashboard; halaman Admin aplikasi saat ini hanya menyediakan tampilan baca saja.
