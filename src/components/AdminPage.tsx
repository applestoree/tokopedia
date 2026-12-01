import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, Pencil, RefreshCw, Search, ShieldCheck, Trash2, ImageOff, LogOut, KeyRound, X } from "lucide-react";
import { supabase } from "../lib/supabase";

type ProductRow = {
  id: string; product_id: string; title: string; description: string; rich_description: string;
  price: number | string; images: string[]; shop_name: string; shop_city: string;
  shop_image: string | null; tokopedia_url: string | null; is_active: boolean;
};
type ProductForm = {
  product_id: string; title: string; description: string; rich_description: string;
  price: number | string; images: string[]; shop_name: string; shop_city: string;
  shop_image: string | null; tokopedia_url: string | null;
};
const emptyProduct: ProductForm = {
  product_id: "", title: "", description: "", rich_description: "", price: 0,
  images: [], shop_name: "Toko Terdaftar", shop_city: "Indonesia", shop_image: null, tokopedia_url: null,
};
const SESSION_KEY = "tokopedia_admin_session_v1";

async function adminCall<T = any>(action: string, payload: Record<string, unknown> = {}, token?: string): Promise<T> {
  const { data, error } = await supabase.functions.invoke("tokopedia-admin", {
    body: { action, ...payload }, headers: token ? { "x-admin-session": token } : {},
  });
  if (error) throw new Error(data?.error || error.message || "Permintaan admin gagal.");
  if (data?.error) throw new Error(data.error);
  return data as T;
}
function money(value: number | string) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(value) || 0);
}

export default function AdminPage() {
  const navigate = useNavigate();
  const [token, setToken] = useState(() => localStorage.getItem(SESSION_KEY) || "");
  const [pin, setPin] = useState("");
  const [loginError, setLoginError] = useState("");
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<ProductRow | null>(null);
  const [form, setForm] = useState<ProductForm>(emptyProduct);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newPin, setNewPin] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const logout = useCallback(async () => {
    if (token) { try { await adminCall("logout", {}, token); } catch { /* token expired */ } }
    localStorage.removeItem(SESSION_KEY); setToken(""); setProducts([]);
  }, [token]);

  const loadProducts = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError("");
    try {
      const result = await adminCall<{ products: ProductRow[] }>("list_products", {}, token);
      setProducts(result.products || []);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gagal memuat produk.";
      setError(message);
      if (/sesi admin/i.test(message)) { localStorage.removeItem(SESSION_KEY); setToken(""); }
    } finally { setLoading(false); }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    adminCall("verify", {}, token).then(loadProducts).catch(() => {
      localStorage.removeItem(SESSION_KEY); setToken(""); setProducts([]);
    });
  }, [token, loadProducts]);

  const filtered = useMemo(() => products.filter((p) =>
    [p.title, p.product_id, p.shop_name].some((v) => (v || "").toLowerCase().includes(query.toLowerCase()))
  ), [products, query]);

  const login = async (event: FormEvent) => {
    event.preventDefault(); setLoginError("");
    try {
      const result = await adminCall<{ token: string }>("login", { pin });
      localStorage.setItem(SESSION_KEY, result.token); setToken(result.token); setPin("");
    } catch (err) { setLoginError(err instanceof Error ? err.message : "Login gagal."); }
  };

  const openCreate = () => { setEditing(null); setForm({ ...emptyProduct }); setFormOpen(true); setError(""); };
  const openEdit = (product: ProductRow) => {
    setEditing(product);
    setForm({
      product_id: product.product_id, title: product.title, description: product.description || "",
      rich_description: product.rich_description || "", price: product.price, images: product.images || [],
      shop_name: product.shop_name || "", shop_city: product.shop_city || "",
      shop_image: product.shop_image, tokopedia_url: product.tokopedia_url,
    });
    setFormOpen(true); setError("");
  };

  const saveProduct = async (event: FormEvent) => {
    event.preventDefault(); if (!token || saving) return;
    setSaving(true); setError("");
    try {
      const payload = { ...form, images: form.images };
      if (editing) await adminCall("update_product", { id: editing.id, product: payload }, token);
      else await adminCall("create_product", { product: payload }, token);
      setFormOpen(false); setEditing(null); await loadProducts();
    } catch (err) { setError(err instanceof Error ? err.message : "Gagal menyimpan produk."); }
    finally { setSaving(false); }
  };

  const toggleActive = async (product: ProductRow) => {
    if (!token) return;
    const next = !product.is_active;
    if (!next && !window.confirm("Nonaktifkan produk ini? Data tetap disimpan (soft delete).")) return;
    try { await adminCall("set_product_active", { id: product.id, isActive: next }, token); await loadProducts(); }
    catch (err) { setError(err instanceof Error ? err.message : "Gagal mengubah status produk."); }
  };

  const changePin = async (event: FormEvent) => {
    event.preventDefault();
    try { await adminCall("change_pin", { newPin }, token); setNewPin(""); setSettingsOpen(false); window.alert("PIN admin berhasil diubah."); }
    catch (err) { setError(err instanceof Error ? err.message : "Gagal mengubah PIN."); }
  };

  const updateField = (key: keyof ProductForm, value: string | number | string[]) =>
    setForm((current) => ({ ...current, [key]: value }));

  if (!token) return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[#F7F8F9]">
      <header className="flex items-center gap-3 bg-white px-4 py-3 shadow-sm">
        <button onClick={() => navigate(-1)} className="rounded-lg p-2" aria-label="Kembali"><ArrowLeft size={20}/></button>
        <h1 className="text-base font-bold text-[#212121]">Admin Tokopedia</h1>
      </header>
      <main className="flex flex-1 items-center justify-center p-5">
        <form onSubmit={login} className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-sm">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[#E8F8E9] text-[#03AC0E]"><ShieldCheck size={28}/></div>
          <h2 className="text-center text-lg font-bold">Login Admin</h2>
          <p className="mb-5 mt-1 text-center text-xs text-[#757575]">Masukkan PIN admin 6 digit untuk mengelola katalog.</p>
          <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" type="password" maxLength={6} placeholder="••••••" className="h-12 w-full rounded-lg border border-[#E5E7EB] text-center text-xl tracking-[0.5em] outline-none focus:border-[#03AC0E]" />
          {loginError && <p role="alert" className="mt-3 text-xs text-red-600">{loginError}</p>}
          <button disabled={pin.length !== 6} className="mt-4 w-full rounded-lg bg-[#03AC0E] py-3 text-sm font-bold text-white disabled:opacity-50">Masuk</button>
          <p className="mt-3 text-center text-[10px] text-[#9AA0A6]">Sesi berlaku 24 jam · 5 percobaan salah mengunci login 15 menit</p>
        </form>
      </main>
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[#F7F8F9]">
      <header className="flex items-center justify-between bg-white px-3 py-3 shadow-sm">
        <div className="flex items-center gap-2"><button onClick={() => navigate(-1)} className="rounded-lg p-2"><ArrowLeft size={19}/></button><div><h1 className="text-sm font-bold">Kelola Produk</h1><p className="text-[10px] text-[#757575]">Tokopedia Seller Center</p></div></div>
        <div className="flex gap-1"><button onClick={() => setSettingsOpen(!settingsOpen)} className="rounded-lg p-2 text-[#03AC0E]" aria-label="Pengaturan PIN"><KeyRound size={18}/></button><button onClick={logout} className="rounded-lg p-2 text-[#757575]" aria-label="Keluar"><LogOut size={18}/></button></div>
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-3">
        <section className="mb-3 rounded-xl bg-[#03AC0E] p-4 text-white">
          <p className="text-xs text-white/80">KATALOG SUPABASE</p><div className="mt-1 flex items-end justify-between"><div><p className="text-2xl font-bold">{products.length}</p><p className="text-xs text-white/80">Total produk · {products.filter(p => p.is_active).length} aktif</p></div><button onClick={loadProducts} disabled={loading} className="rounded-lg bg-white/15 px-3 py-2 text-xs"><RefreshCw size={13} className="mr-1 inline"/>Muat ulang</button></div>
        </section>
        {settingsOpen && <form onSubmit={changePin} className="mb-3 rounded-xl border bg-white p-3"><h3 className="mb-2 text-sm font-bold">Ubah PIN Admin</h3><input value={newPin} onChange={e => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 6))} type="password" inputMode="numeric" maxLength={6} placeholder="PIN baru 6 digit" className="h-11 w-full rounded-lg border px-3 text-sm"/><button disabled={newPin.length !== 6} className="mt-2 w-full rounded-lg bg-[#03AC0E] py-2.5 text-xs font-bold text-white disabled:opacity-50">Simpan PIN</button></form>}
        {error && <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
        <div className="mb-3 flex gap-2"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9AA0A6]" size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Cari produk..." className="h-10 w-full rounded-lg border bg-white pl-9 pr-3 text-xs outline-none focus:border-[#03AC0E]"/></div><button onClick={openCreate} className="rounded-lg bg-[#03AC0E] px-3 text-xs font-bold text-white"><Plus size={15} className="mr-1 inline"/>Tambah</button></div>
        {loading ? <div className="rounded-xl bg-white p-6 text-center text-sm text-[#757575]">Memuat katalog…</div> : filtered.length === 0 ? <div className="rounded-xl bg-white p-6 text-center text-sm text-[#757575]">Produk tidak ditemukan.</div> : <div className="space-y-2">{filtered.map(product => <article key={product.id} className="flex gap-3 rounded-xl border bg-white p-3">{product.images?.[0] ? <img src={product.images[0]} alt="" className="h-16 w-16 rounded-lg object-cover"/> : <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-gray-100 text-gray-400"><ImageOff/></div>}<div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-2"><p className="line-clamp-2 text-xs font-bold">{product.title}</p><span className={product.is_active ? "rounded bg-green-50 px-2 py-1 text-[9px] text-green-700" : "rounded bg-gray-100 px-2 py-1 text-[9px] text-gray-600"}>{product.is_active ? "Aktif" : "Nonaktif"}</span></div><p className="mt-1 text-[10px] text-gray-500">{product.product_id} · {product.shop_name}</p><p className="mt-1 text-xs font-bold text-[#03AC0E]">{money(product.price)}</p><div className="mt-2 flex gap-3"><button onClick={() => openEdit(product)} className="text-[11px] font-semibold text-[#03AC0E]"><Pencil size={12} className="mr-1 inline"/>Edit</button><button onClick={() => toggleActive(product)} className="text-[11px] font-semibold text-gray-600">{product.is_active ? <><Trash2 size={12} className="mr-1 inline"/>Nonaktifkan</> : "Aktifkan kembali"}</button></div></div></article>)}</div>}
      </main>

      {formOpen && <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
        <form onSubmit={saveProduct} className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-4 sm:rounded-2xl">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-base font-bold">{editing ? "Edit Produk" : "Tambah Produk"}</h2><button type="button" onClick={() => setFormOpen(false)} className="rounded-lg p-2"><X size={18}/></button></div>
          <div className="space-y-3">
            {([
              ["product_id","Product ID"],["title","Nama produk"],["price","Harga"],["shop_name","Nama toko"],["shop_city","Kota toko"],["shop_image","URL gambar toko"],["tokopedia_url","URL Tokopedia"],
            ] as const).map(([key,label]) => <label key={key} className="block"><span className="mb-1 block text-xs font-semibold">{label}</span><input required={key === "product_id" || key === "title"} type={key === "price" ? "number" : "text"} value={form[key] ?? ""} onChange={e => updateField(key, key === "price" ? e.target.value : e.target.value)} className="h-10 w-full rounded-lg border px-3 text-sm outline-none focus:border-[#03AC0E]"/></label>)}
            <label className="block"><span className="mb-1 block text-xs font-semibold">Deskripsi</span><textarea rows={3} value={form.description} onChange={e => updateField("description",e.target.value)} className="w-full rounded-lg border p-3 text-sm"/></label>
            <label className="block"><span className="mb-1 block text-xs font-semibold">Rich description (HTML)</span><textarea rows={4} value={form.rich_description} onChange={e => updateField("rich_description",e.target.value)} className="w-full rounded-lg border p-3 text-sm"/></label>
            <label className="block"><span className="mb-1 block text-xs font-semibold">URL gambar produk (satu URL per baris)</span><textarea rows={3} value={form.images.join("\n")} onChange={e => updateField("images",e.target.value.split("\n").map(v => v.trim()).filter(Boolean))} className="w-full rounded-lg border p-3 text-sm"/></label>
          </div>
          <button disabled={saving} className="mt-4 w-full rounded-lg bg-[#03AC0E] py-3 text-sm font-bold text-white disabled:opacity-50">{saving ? "Menyimpan…" : "Simpan Produk"}</button>
        </form>
      </div>}
    </div>
  );
}
