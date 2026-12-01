import { supabase } from "./supabase";

type ProductRow = { id: string; product_id: string; title: string; description: string | null; rich_description: string | null; price: number | string; images: string[] | null; shop_name: string | null; shop_city: string | null; shop_image: string | null; tokopedia_url: string | null; };

export interface Product { recordId: string; productId: string; title: string; description: string; richDescription: string; price: number; images: string[]; shopName: string; shopCity: string; shopImage: string | null; tokopediaUrl: string | null; }

function mapProduct(row: ProductRow): Product {
  return { recordId: row.id, productId: row.product_id, title: row.title, description: row.description || "", richDescription: row.rich_description || "", price: Number(row.price) || 0, images: Array.isArray(row.images) ? row.images.filter((url) => typeof url === "string" && /^https?:\/\//i.test(url)) : [], shopName: row.shop_name || "Toko Terdaftar", shopCity: row.shop_city || "Indonesia", shopImage: row.shop_image || null, tokopediaUrl: row.tokopedia_url || null };
}

const PAGE_SIZE = 20;

export async function getProducts(offset?: string): Promise<{ products: Product[]; offset?: string }> {
  const start = Math.max(0, Number.parseInt(offset || "0", 10) || 0);
  const { data, error } = await supabase.from("tokopedia_products").select("id,product_id,title,description,rich_description,price,images,shop_name,shop_city,shop_image,tokopedia_url").eq("is_active", true).order("created_at", { ascending: false }).range(start, start + PAGE_SIZE - 1);
  if (error) throw new Error(`Gagal memuat katalog Supabase: ${error.message}`);
  const rows = (data || []) as ProductRow[];
  return { products: rows.map(mapProduct), offset: rows.length === PAGE_SIZE ? String(start + PAGE_SIZE) : undefined };
}

export async function getNextProductsPage(offset: string) { return getProducts(offset); }

export async function getAllProducts(): Promise<Product[]> {
  const products: Product[] = []; let offset = 0;
  while (true) {
    const { data, error } = await supabase.from("tokopedia_products").select("id,product_id,title,description,rich_description,price,images,shop_name,shop_city,shop_image,tokopedia_url").eq("is_active", true).order("created_at", { ascending: false }).range(offset, offset + 499);
    if (error) throw new Error(`Gagal memuat katalog Supabase: ${error.message}`);
    const rows = (data || []) as ProductRow[]; products.push(...rows.map(mapProduct));
    if (rows.length < 500) break; offset += 500;
  }
  return products;
}

export async function getProductById(productId: string): Promise<Product | null> {
  const { data, error } = await supabase.from("tokopedia_products").select("id,product_id,title,description,rich_description,price,images,shop_name,shop_city,shop_image,tokopedia_url").eq("product_id", productId).eq("is_active", true).maybeSingle();
  if (error) throw new Error(`Gagal mencari produk di Supabase: ${error.message}`);
  return data ? mapProduct(data as ProductRow) : null;
}

export async function createOrder(payload: { invoice_number: string; customer_name: string; customer_phone: string; delivery_method: string; delivery_address: Record<string, string>; payment_method: string; product_id: string; product_snapshot: Product; quantity: number; subtotal: number; shipping_fee: number; discount: number; total: number; }): Promise<void> {
  const { error } = await supabase.from("tokopedia_orders").insert(payload);
  if (error) throw new Error(`Pesanan gagal disimpan ke Supabase: ${error.message}`);
}
