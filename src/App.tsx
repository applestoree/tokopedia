import React, {
  useState,
  useEffect,
  useContext,
  createContext,
  useMemo,
  useCallback,
  useRef,
} from "react";
import { HashRouter, Route, Routes, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Search,
  Share2,
  ShoppingCart,
  MapPin,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Plus,
  Minus,
  CheckCircle2,
  AlertCircle,
  Package,
  Truck,
  CreditCard,
  Wallet,
  Building2,
  Banknote,
  Store,
  ExternalLink,
  X,
  ImageOff,
  Check,
  Sparkles,
  ShieldCheck,
  RefreshCw,
  Edit2,
  Trash2,
} from "lucide-react";

// ============================================================================
// 1. CONFIGURATION (src/config/airtable.ts)
// ============================================================================
export const AIRTABLE_CONFIG = {
  BASE_ID: "appOesONGuXYSN08p",
  TABLE_ID: "tblZ6RekQAxXCv4zP",
  API_URL: "https://api.airtable.com/v0/appOesONGuXYSN08p/tblZ6RekQAxXCv4zP",
  // Isi dengan PAT baru setelah token lama di-revoke/dirotasi.
  API_KEY: "PASTE_NEW_AIRTABLE_PAT_HERE",
};

// ============================================================================
// 2. TYPES (src/types/product.ts)
// ============================================================================
export interface Product {
  recordId: string;
  productId: string;
  title: string;
  description: string;
  richDescription: string;
  price: number;
  images: string[];
  shopName: string;
  shopCity: string;
  shopImage: string | null;
  tokopediaUrl: string | null;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface ShippingOption {
  id: "reguler" | "kargo" | "instant";
  name: string;
  estimate: string;
  cost: number;
}

export interface PaymentMethod {
  id: "bank_transfer" | "virtual_account" | "ewallet" | "cod";
  name: string;
  description: string;
}

export interface ShippingAddress {
  recipientName: string;
  phone: string;
  address: string;
  city: string;
  province: string;
  postalCode: string;
  notes: string;
}

export interface OrderConfirmationData {
  orderId: string;
  product: Product;
  quantity: number;
  subtotal: number;
  shippingCost: number;
  discount: number;
  total: number;
  shippingMethod: ShippingOption;
  paymentMethod: PaymentMethod;
  shippingAddress: ShippingAddress;
  createdAt: string;
}

// ============================================================================
// 3. UTILITIES (src/utils/currency.ts & src/utils/sanitizeHtml.ts)
// ============================================================================
export function formatIDR(amount: number): string {
  const validAmount = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(validAmount);
}

/**
 * Sanitasi HTML untuk mencegah XSS saat merender rich_text_description dari Airtable.
 * Menghapus tag berbahaya (<script>, <iframe>, <object>, <embed>, <style>, <link>, <meta>)
 * serta atribut event handler (on*) dan javascript: URI.
 */
export function sanitizeHtml(dirtyHtml: string): string {
  if (!dirtyHtml || typeof dirtyHtml !== "string") return "";

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(dirtyHtml, "text/html");

    const forbiddenTags = [
      "script",
      "iframe",
      "object",
      "embed",
      "form",
      "input",
      "button",
      "style",
      "link",
      "meta",
      "base",
      "svg",
      "math",
    ];

    forbiddenTags.forEach((tag) => {
      const elements = doc.querySelectorAll(tag);
      elements.forEach((el) => el.remove());
    });

    const allElements = doc.body.querySelectorAll("*");
    allElements.forEach((el) => {
      const attrs = Array.from(el.attributes);
      attrs.forEach((attr) => {
        const attrName = attr.name.toLowerCase();
        const attrVal = attr.value.trim().toLowerCase();
        if (
          attrName.startsWith("on") ||
          attrName === "srcdoc" ||
          attrVal.startsWith("javascript:") ||
          attrVal.startsWith("data:text/html")
        ) {
          el.removeAttribute(attr.name);
        }
      });

      if (el.tagName.toLowerCase() === "a") {
        el.setAttribute("target", "_blank");
        el.setAttribute("rel", "noopener noreferrer");
      }
    });

    return doc.body.innerHTML;
  } catch {
    return dirtyHtml.replace(/<[^>]*>?/gm, "");
  }
}

// ============================================================================
// 4. AIRTABLE API SERVICE (src/services/airtableService.ts)
// ============================================================================
interface AirtableRecord {
  id: string;
  createdTime?: string;
  fields: Record<string, unknown>;
}

interface AirtableListResponse {
  records: AirtableRecord[];
  offset?: string;
}

/**
 * Memetakan record mentah dari Airtable menjadi struktur Product aplikasi.
 * Menangani nilai kosong/null dan format images (string URL atau array Attachment).
 */
function mapAirtableRecordToProduct(record: AirtableRecord): Product {
  const f = record.fields || {};

  // Parsing images: mendukung string URL tunggal, dipisah koma, atau Airtable Attachment array
  let parsedImages: string[] = [];
  if (typeof f.images === "string" && f.images.trim().length > 0) {
    parsedImages = f.images
      .split(",")
      .map((url) => url.trim())
      .filter((url) => url.startsWith("http://") || url.startsWith("https://"));
  } else if (Array.isArray(f.images)) {
    parsedImages = f.images
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && "url" in item) {
          return String((item as { url: unknown }).url);
        }
        return "";
      })
      .filter((url) => url.startsWith("http://") || url.startsWith("https://"));
  }

  // Parsing shop_image: mendukung string atau Attachment array
  let parsedShopImage: string | null = null;
  if (typeof f.shop_image === "string" && f.shop_image.trim().length > 0) {
    parsedShopImage = f.shop_image.trim();
  } else if (Array.isArray(f.shop_image) && f.shop_image.length > 0) {
    const first = f.shop_image[0];
    if (typeof first === "string") parsedShopImage = first;
    else if (first && typeof first === "object" && "url" in first) {
      parsedShopImage = String((first as { url: unknown }).url);
    }
  }

  const parsedPrice =
    typeof f.price === "number"
      ? f.price
      : typeof f.price === "string"
      ? Number(f.price.replace(/[^0-9.-]+/g, "")) || 0
      : 0;

  return {
    recordId: record.id,
    productId:
      typeof f.id === "string" && f.id.trim().length > 0
        ? f.id.trim()
        : record.id,
    title:
      typeof f.title === "string" && f.title.trim().length > 0
        ? f.title.trim()
        : "Produk Tanpa Judul",
    description: typeof f.description === "string" ? f.description : "",
    richDescription:
      typeof f.rich_text_description === "string"
        ? f.rich_text_description
        : "",
    price: parsedPrice,
    images: parsedImages,
    shopName:
      typeof f.shop_name === "string" && f.shop_name.trim().length > 0
        ? f.shop_name.trim()
        : "Toko Terdaftar",
    shopCity:
      typeof f.shop_city === "string" && f.shop_city.trim().length > 0
        ? f.shop_city.trim()
        : "Indonesia",
    shopImage: parsedShopImage,
    tokopediaUrl:
      typeof f.tokopedia_url === "string" && f.tokopedia_url.trim().length > 0
        ? f.tokopedia_url.trim()
        : null,
  };
}

export async function getProducts(offset?: string): Promise<{
  products: Product[];
  offset?: string;
}> {
  const url = new URL(AIRTABLE_CONFIG.API_URL);
  if (offset) {
    url.searchParams.set("offset", offset);
  }

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: {
      Authorization: `Bearer ${AIRTABLE_CONFIG.API_KEY}`,
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Gagal memuat data dari Airtable (HTTP ${response.status})`);
  }

  const data: AirtableListResponse = await response.json();
  const products = (data.records || []).map(mapAirtableRecordToProduct);

  return {
    products,
    offset: data.offset,
  };
}

export async function getNextProductsPage(offset: string) {
  return getProducts(offset);
}

export interface ProductWriteInput {
  id: string; title: string; description: string; rich_text_description: string;
  price: number; images: string; shop_name: string; shop_city: string;
  shop_image: string; tokopedia_url: string;
}
function toAirtableFields(input: ProductWriteInput) {
  return {
    id: input.id.trim(), title: input.title.trim(), description: input.description,
    rich_text_description: input.rich_text_description, price: Number(input.price) || 0,
    images: input.images.trim(), shop_name: input.shop_name.trim(),
    shop_city: input.shop_city.trim(), shop_image: input.shop_image.trim(),
    tokopedia_url: input.tokopedia_url.trim(),
  };
}
function airtableWriteHeaders() {
  return { Authorization: `Bearer ${AIRTABLE_CONFIG.API_KEY}`, "Content-Type": "application/json" };
}
export async function getAllProducts(): Promise<Product[]> {
  const all: Product[] = [];
  let offset: string | undefined;
  do {
    const page = await getProducts(offset);
    all.push(...page.products);
    offset = page.offset;
  } while (offset);
  return all;
}
export async function createProduct(input: ProductWriteInput): Promise<Product> {
  const response = await fetch(AIRTABLE_CONFIG.API_URL, {
    method: "POST", headers: airtableWriteHeaders(),
    body: JSON.stringify({ records: [{ fields: toAirtableFields(input) }] }),
  });
  if (!response.ok) throw new Error(`Gagal menambahkan produk (HTTP ${response.status}): ${await response.text()}`);
  const data = await response.json();
  return mapAirtableRecordToProduct(data.records[0]);
}
export async function updateProduct(recordId: string, input: ProductWriteInput): Promise<Product> {
  const response = await fetch(`${AIRTABLE_CONFIG.API_URL}/${encodeURIComponent(recordId)}`, {
    method: "PATCH", headers: airtableWriteHeaders(),
    body: JSON.stringify({ fields: toAirtableFields(input) }),
  });
  if (!response.ok) throw new Error(`Gagal memperbarui produk (HTTP ${response.status}): ${await response.text()}`);
  return mapAirtableRecordToProduct(await response.json());
}
export async function deleteProduct(recordId: string): Promise<void> {
  const response = await fetch(`${AIRTABLE_CONFIG.API_URL}/${encodeURIComponent(recordId)}`, {
    method: "DELETE", headers: airtableWriteHeaders(),
  });
  if (!response.ok) throw new Error(`Gagal menghapus produk (HTTP ${response.status}): ${await response.text()}`);
}

export async function getProductById(
  productId: string
): Promise<Product | null> {
  const safeId = productId.replace(/"/g, '\\"');
  const url = new URL(AIRTABLE_CONFIG.API_URL);
  url.searchParams.set("filterByFormula", `{id} = "${safeId}"`);
  url.searchParams.set("maxRecords", "1");

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: {
      Authorization: `Bearer ${AIRTABLE_CONFIG.API_KEY}`,
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Airtable API Error: ${response.status}`);
  }

  const data: AirtableListResponse = await response.json();
  if (data.records && data.records.length > 0) {
    return mapAirtableRecordToProduct(data.records[0]);
  }
  return null;
}

// ============================================================================
// 5. HOOKS & CONTEXT (useProducts, CartContext, useCart)
// ============================================================================
function useProducts() {
  const [products, setProducts] = useState<Product[]>([]);
  const [nextOffset, setNextOffset] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchInitialProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getProducts();
      setProducts(result.products);
      setNextOffset(result.offset);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan saat menghubungi Airtable."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMoreProducts = useCallback(async () => {
    if (!nextOffset || loadingMore) return;
    setLoadingMore(true);
    try {
      const result = await getNextProductsPage(nextOffset);
      setProducts((prev) => {
        const existingIds = new Set(prev.map((p) => p.recordId));
        const uniqueNew = result.products.filter(
          (p) => !existingIds.has(p.recordId)
        );
        return [...prev, ...uniqueNew];
      });
      setNextOffset(result.offset);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat halaman berikutnya."
      );
    } finally {
      setLoadingMore(false);
    }
  }, [nextOffset, loadingMore]);

  useEffect(() => {
    fetchInitialProducts();
  }, [fetchInitialProducts]);

  return {
    products,
    loading,
    loadingMore,
    error,
    hasMore: Boolean(nextOffset),
    refetch: fetchInitialProducts,
    loadMore: loadMoreProducts,
  };
}

interface CartContextValue {
  cart: CartItem[];
  totalCartCount: number;
  addToCart: (product: Product, quantity?: number) => void;
  updateCartQuantity: (productId: string, quantity: number) => void;
  removeFromCart: (productId: string) => void;
  checkoutItem: CartItem | null;
  setCheckoutItem: React.Dispatch<React.SetStateAction<CartItem | null>>;
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

const CART_STORAGE_KEY = "tokopedia_mobile_cart_v1";
const CHECKOUT_STORAGE_KEY = "tokopedia_mobile_checkout_v1";

function CartProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [checkoutItem, setCheckoutItem] = useState<CartItem | null>(() => {
    try {
      const saved = localStorage.getItem(CHECKOUT_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Abaikan quota error
    }
  }, [cart]);

  useEffect(() => {
    try {
      if (checkoutItem) {
        localStorage.setItem(
          CHECKOUT_STORAGE_KEY,
          JSON.stringify(checkoutItem)
        );
      } else {
        localStorage.removeItem(CHECKOUT_STORAGE_KEY);
      }
    } catch {
      // Abaikan quota error
    }
  }, [checkoutItem]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2800);
  }, []);

  const addToCart = useCallback(
    (product: Product, quantity = 1) => {
      setCart((prev) => {
        const existingIndex = prev.findIndex(
          (item) => item.product.productId === product.productId
        );
        if (existingIndex > -1) {
          const updated = [...prev];
          updated[existingIndex] = {
            ...updated[existingIndex],
            product,
            quantity: updated[existingIndex].quantity + quantity,
          };
          return updated;
        }
        return [...prev, { product, quantity }];
      });
      showToast("Barang berhasil ditambahkan ke keranjang");
    },
    [showToast]
  );

  const updateCartQuantity = useCallback(
    (productId: string, quantity: number) => {
      if (quantity <= 0) {
        setCart((prev) =>
          prev.filter((item) => item.product.productId !== productId)
        );
        return;
      }
      setCart((prev) =>
        prev.map((item) =>
          item.product.productId === productId ? { ...item, quantity } : item
        )
      );
    },
    []
  );

  const removeFromCart = useCallback((productId: string) => {
    setCart((prev) =>
      prev.filter((item) => item.product.productId !== productId)
    );
  }, []);

  const totalCartCount = useMemo(
    () => cart.reduce((acc, item) => acc + item.quantity, 0),
    [cart]
  );

  return (
    <CartContext.Provider
      value={{
        cart,
        totalCartCount,
        addToCart,
        updateCartQuantity,
        removeFromCart,
        checkoutItem,
        setCheckoutItem,
        toastMessage,
        showToast,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}

// ============================================================================
// 6. UI COMPONENTS (src/components/ui/*)
// ============================================================================
function PrimaryButton({
  children,
  onClick,
  disabled = false,
  className = "",
  type = "button",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-lg bg-[#00AA5B] px-4 py-3 text-sm font-bold text-white transition-all active:scale-[0.98] hover:bg-[#03AC0E] disabled:cursor-not-allowed disabled:bg-[#E5E7EB] disabled:text-[#757575] ${className}`}
    >
      {children}
    </button>
  );
}

function SecondaryButton({
  children,
  onClick,
  disabled = false,
  className = "",
  type = "button",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-lg border border-[#00AA5B] bg-white px-4 py-3 text-sm font-bold text-[#00AA5B] transition-all active:scale-[0.98] hover:bg-[#00AA5B]/5 disabled:cursor-not-allowed disabled:border-[#E5E7EB] disabled:text-[#757575] ${className}`}
    >
      {children}
    </button>
  );
}

function LoadingSkeleton() {
  return (
    <div className="animate-pulse space-y-3 pb-24">
      <div className="aspect-square w-full bg-[#E5E7EB]" />
      <div className="space-y-3 bg-white p-4">
        <div className="h-7 w-40 rounded-md bg-[#E5E7EB]" />
        <div className="h-5 w-full rounded-md bg-[#E5E7EB]" />
        <div className="h-5 w-3/4 rounded-md bg-[#E5E7EB]" />
        <div className="h-4 w-28 rounded-md bg-[#E5E7EB]" />
      </div>
      <div className="flex items-center gap-3 bg-white p-4">
        <div className="h-12 w-12 rounded-full bg-[#E5E7EB]" />
        <div className="flex-1 space-y-2">
          <div className="h-4 w-36 rounded bg-[#E5E7EB]" />
          <div className="h-3 w-24 rounded bg-[#E5E7EB]" />
        </div>
      </div>
      <div className="space-y-2 bg-white p-4">
        <div className="h-5 w-32 rounded bg-[#E5E7EB]" />
        <div className="h-4 w-full rounded bg-[#E5E7EB]" />
        <div className="h-4 w-full rounded bg-[#E5E7EB]" />
        <div className="h-4 w-2/3 rounded bg-[#E5E7EB]" />
      </div>
    </div>
  );
}

function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center bg-white p-6 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[#F94D63]/10 text-[#F94D63]">
        <AlertCircle className="h-8 w-8" />
      </div>
      <h3 className="mb-1 text-base font-bold text-[#212121]">
        Gagal Memuat Produk
      </h3>
      <p className="mb-5 max-w-xs text-sm text-[#757575]">{message}</p>
      <PrimaryButton onClick={onRetry} className="px-6 py-2.5">
        <RefreshCw className="h-4 w-4" />
        Coba Lagi
      </PrimaryButton>
    </div>
  );
}

function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-[#E5E7EB] bg-white p-6 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#F3F4F5] text-[#757575]">
        <Package className="h-6 w-6" />
      </div>
      <h4 className="mb-1 text-sm font-bold text-[#212121]">{title}</h4>
      <p className="mb-4 text-xs text-[#757575]">{description}</p>
      {actionLabel && onAction && (
        <SecondaryButton onClick={onAction} className="px-4 py-2 text-xs">
          {actionLabel}
        </SecondaryButton>
      )}
    </div>
  );
}

function Modal({
  isOpen,
  onClose,
  title,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[1px] sm:items-center">
      <div
        className="w-full max-w-[430px] animate-[slideUp_0.2s_ease-out] rounded-t-2xl bg-white shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3.5">
          <h3 className="text-base font-bold text-[#212121]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#757575] hover:bg-[#F3F4F5]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="max-h-[80vh] overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}

function ToastBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-16 z-50 flex justify-center px-4">
      <div className="flex max-w-[398px] items-center gap-2 rounded-lg bg-[#212121] px-4 py-2.5 text-xs font-medium text-white shadow-lg">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#00AA5B]" />
        <span>{message}</span>
      </div>
    </div>
  );
}

// ============================================================================
// 7. LAYOUT COMPONENTS (src/components/layout/*)
// ============================================================================
function AppLayout({ children }: { children: React.ReactNode }) {
  const { toastMessage } = useCart();

  return (
    <div className="h-full min-h-0 w-full overflow-hidden bg-[#E9ECEF] text-[#212121] antialiased selection:bg-[#00AA5B]/20">
      <div className="relative mx-auto flex h-full min-h-0 w-full max-w-[500px] flex-col overflow-hidden bg-[#F3F4F5] shadow-[0_0_24px_rgba(0,0,0,0.06)]">
        <ToastBanner message={toastMessage} />
        {children}
      </div>
    </div>
  );
}

function PageHeader({
  title,
  onBack,
  rightContent,
  searchBar,
}: {
  title?: string;
  onBack?: () => void;
  rightContent?: React.ReactNode;
  searchBar?: React.ReactNode;
}) {
  return (
    <header className="z-30 flex h-14 w-full shrink-0 items-center gap-2.5 border-b border-[#E5E7EB] bg-white px-3">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          aria-label="Kembali"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#212121] transition-colors hover:bg-[#F3F4F5] active:bg-[#E5E7EB]"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
      )}
      {searchBar ? (
        <div className="min-w-0 flex-1">{searchBar}</div>
      ) : (
        <h1 className="min-w-0 flex-1 truncate text-base font-bold text-[#212121]">
          {title}
        </h1>
      )}
      {rightContent && (
        <div className="flex shrink-0 items-center gap-1">{rightContent}</div>
      )}
    </header>
  );
}

function BottomActionBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="z-30 w-full shrink-0 border-t border-[#E5E7EB] bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.05)]">
      {children}
    </div>
  );
}

// ============================================================================
// 8. PRODUCT COMPONENTS (src/components/product/*)
// ============================================================================
function ProductImageGallery({
  images,
  title,
  onShare,
}: {
  images: string[];
  title: string;
  onShare: () => void;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    setActiveIndex(0);
    setFailedUrls({});
  }, [images]);

  const validImages = images.filter((url) => !failedUrls[url]);
  const hasImages = validImages.length > 0;
  const currentUrl = hasImages
    ? validImages[Math.min(activeIndex, validImages.length - 1)]
    : null;

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || validImages.length <= 1) return;
    const diff = touchStartX.current - e.changedTouches[0].clientX;
    if (Math.abs(diff) > 40) {
      if (diff > 0 && activeIndex < validImages.length - 1) {
        setActiveIndex((prev) => prev + 1);
      } else if (diff < 0 && activeIndex > 0) {
        setActiveIndex((prev) => prev - 1);
      }
    }
    touchStartX.current = null;
  };

  return (
    <div className="relative bg-white">
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative aspect-square w-full overflow-hidden bg-[#F8F9FA]"
      >
        {currentUrl ? (
          <img
            src={currentUrl}
            alt={title}
            onError={() => {
              setFailedUrls((prev) => ({ ...prev, [currentUrl]: true }));
              setActiveIndex(0);
            }}
            className="h-full w-full object-contain transition-opacity duration-200"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#F3F4F5] p-6 text-center text-[#757575]">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white shadow-xs">
              <ImageOff className="h-8 w-8 text-[#757575]" />
            </div>
            <p className="text-xs font-medium">Gambar produk belum tersedia</p>
          </div>
        )}

        {/* Tombol Share Mengambang */}
        <button
          type="button"
          onClick={onShare}
          aria-label="Bagikan produk"
          className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-[#212121] shadow-sm backdrop-blur-xs transition-transform active:scale-95"
        >
          <Share2 className="h-4 w-4" />
        </button>

        {/* Indikator Jumlah Gambar (Hanya jika > 1 atau ada gambar) */}
        {hasImages && (
          <div className="absolute bottom-3 left-3 rounded-md border border-[#E5E7EB] bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#212121] shadow-2xs">
            {activeIndex + 1}/{validImages.length}
          </div>
        )}
      </div>

      {/* Thumbnail Strip jika lebih dari 1 gambar */}
      {validImages.length > 1 && (
        <div className="flex gap-2 overflow-x-auto border-t border-[#E5E7EB] px-4 py-2.5">
          {validImages.map((imgUrl, idx) => (
            <button
              key={`${imgUrl}-${idx}`}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 transition-all ${
                idx === activeIndex
                  ? "border-[#00AA5B] ring-2 ring-[#00AA5B]/20"
                  : "border-[#E5E7EB] opacity-75 hover:opacity-100"
              }`}
            >
              <img
                src={imgUrl}
                alt={`${title} ${idx + 1}`}
                className="h-full w-full object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ProductPrice({ price }: { price: number }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="text-[22px] font-extrabold tracking-tight text-[#212121]">
        {formatIDR(price)}
      </span>
    </div>
  );
}

function ProductInfo({ product }: { product: Product }) {
  return (
    <section className="bg-white px-4 py-3.5">
      <ProductPrice price={product.price} />
      <h2 className="mt-1.5 text-[15px] font-medium leading-snug text-[#212121]">
        {product.title}
      </h2>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center rounded-md bg-[#F3F4F5] px-2 py-0.5 text-[11px] font-medium text-[#757575]">
          ID: {product.productId}
        </span>
        {product.tokopediaUrl && (
          <a
            href={product.tokopediaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-md bg-[#00AA5B]/10 px-2 py-0.5 text-[11px] font-semibold text-[#00AA5B] hover:bg-[#00AA5B]/15"
          >
            <span>Lihat di Tokopedia</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>

      {product.description && (
        <p className="mt-3 border-t border-[#E5E7EB] pt-2.5 text-xs leading-relaxed text-[#757575]">
          {product.description}
        </p>
      )}
    </section>
  );
}

function ShopCard({ product }: { product: Product }) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [product.shopImage]);

  const isOfficial = product.shopName.toLowerCase().includes("official");

  return (
    <section className="mt-2 bg-white px-4 py-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {product.shopImage && !imgError ? (
            <img
              src={product.shopImage}
              alt={product.shopName}
              onError={() => setImgError(true)}
              className="h-12 w-12 shrink-0 rounded-full border border-[#E5E7EB] object-cover"
            />
          ) : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#00AA5B]/10 text-[#00AA5B]">
              <Store className="h-6 w-6" />
            </div>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {isOfficial && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[#7C3AED]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#7C3AED]">
                  <ShieldCheck className="h-3 w-3" />
                  Official
                </span>
              )}
              <h3 className="truncate text-sm font-bold text-[#212121]">
                {product.shopName}
              </h3>
            </div>
            <div className="mt-1 flex items-center gap-1 text-xs text-[#757575]">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#757575]" />
              <span className="truncate">{product.shopCity}</span>
            </div>
          </div>
        </div>

        {product.tokopediaUrl && (
          <a
            href={product.tokopediaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 rounded-lg border border-[#00AA5B] px-3 py-1.5 text-xs font-bold text-[#00AA5B] transition-colors hover:bg-[#00AA5B]/5"
          >
            Kunjungi
          </a>
        )}
      </div>
    </section>
  );
}

function ProductDescription({
  description,
  richDescription,
}: {
  description: string;
  richDescription: string;
}) {
  const [expanded, setExpanded] = useState(false);

  const sanitizedHtml = useMemo(
    () => sanitizeHtml(richDescription),
    [richDescription]
  );

  const hasContent = Boolean(description.trim() || sanitizedHtml.trim());

  return (
    <section className="mt-2 bg-white px-4 py-4">
      <h3 className="text-sm font-bold text-[#212121]">Deskripsi Produk</h3>

      {!hasContent ? (
        <p className="mt-2 text-xs text-[#757575]">
          Tidak ada deskripsi tambahan untuk produk ini.
        </p>
      ) : (
        <div className="mt-2.5">
          <div
            className={`relative overflow-hidden text-[13px] leading-relaxed text-[#212121] transition-all ${
              expanded ? "max-h-none" : "max-h-36"
            }`}
          >
            {description && (
              <p className="mb-2.5 whitespace-pre-line text-[#212121]">
                {description}
              </p>
            )}

            {sanitizedHtml && (
              <div
                className="rich-text-content space-y-2 text-[#212121] [&_li]:ml-4 [&_li]:list-disc [&_ol]:ml-4 [&_ol]:list-decimal [&_p]:leading-relaxed [&_strong]:font-bold"
                dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
              />
            )}

            {!expanded && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-white to-transparent" />
            )}
          </div>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#00AA5B] hover:text-[#03AC0E]"
          >
            <span>{expanded ? "Sembunyikan" : "Baca Selengkapnya"}</span>
            {expanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        </div>
      )}
    </section>
  );
}

function AddToCartButton({ onClick }: { onClick: () => void }) {
  return (
    <SecondaryButton onClick={onClick} className="flex-1 py-2.5 text-xs">
      <Plus className="h-4 w-4" />
      <span>Keranjang</span>
    </SecondaryButton>
  );
}

function BuyNowButton({ onClick }: { onClick: () => void }) {
  return (
    <PrimaryButton onClick={onClick} className="flex-1 py-2.5 text-xs">
      Beli Sekarang
    </PrimaryButton>
  );
}

// ============================================================================
// 9. CHECKOUT COMPONENTS (src/components/checkout/*)
// ============================================================================
function QuantitySelector({
  quantity,
  onDecrease,
  onIncrease,
}: {
  quantity: number;
  onDecrease: () => void;
  onIncrease: () => void;
}) {
  return (
    <div className="inline-flex items-center rounded-lg border border-[#E5E7EB] bg-white">
      <button
        type="button"
        onClick={onDecrease}
        disabled={quantity <= 1}
        aria-label="Kurangi jumlah"
        className="flex h-8 w-8 items-center justify-center text-[#00AA5B] transition-colors hover:bg-[#F3F4F5] disabled:text-[#E5E7EB]"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <span className="min-w-[32px] text-center text-xs font-bold text-[#212121]">
        {quantity}
      </span>
      <button
        type="button"
        onClick={onIncrease}
        aria-label="Tambah jumlah"
        className="flex h-8 w-8 items-center justify-center text-[#00AA5B] transition-colors hover:bg-[#F3F4F5]"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function CheckoutProductCard({
  item,
  onQuantityChange,
}: {
  item: CartItem;
  onQuantityChange: (newQty: number) => void;
}) {
  const { product, quantity } = item;
  const thumbnail = product.images[0] || null;
  const subtotal = product.price * quantity;

  return (
    <section className="rounded-xl bg-white p-4 shadow-2xs">
      <div className="mb-3 flex items-center gap-2 border-b border-[#E5E7EB] pb-2.5">
        <Store className="h-4 w-4 text-[#00AA5B]" />
        <span className="text-xs font-bold text-[#212121]">
          {product.shopName}
        </span>
        <span className="text-[11px] text-[#757575]">• {product.shopCity}</span>
      </div>

      <div className="flex gap-3">
        {thumbnail ? (
          <img
            src={thumbnail}
            alt={product.title}
            className="h-16 w-16 shrink-0 rounded-lg border border-[#E5E7EB] object-cover"
          />
        ) : (
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F3F4F5] text-[#757575]">
            <Package className="h-6 w-6" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 text-xs font-medium leading-snug text-[#212121]">
            {product.title}
          </h3>
          <p className="mt-1 text-sm font-bold text-[#212121]">
            {formatIDR(product.price)}
          </p>

          <div className="mt-2.5 flex items-center justify-between">
            <span className="text-[11px] text-[#757575]">Jumlah</span>
            <QuantitySelector
              quantity={quantity}
              onDecrease={() => onQuantityChange(Math.max(1, quantity - 1))}
              onIncrease={() => onQuantityChange(quantity + 1)}
            />
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-[#E5E7EB] pt-2.5">
        <span className="text-xs text-[#757575]">Subtotal Produk</span>
        <span className="text-sm font-bold text-[#212121]">
          {formatIDR(subtotal)}
        </span>
      </div>
    </section>
  );
}

const SHIPPING_OPTIONS: ShippingOption[] = [
  {
    id: "reguler",
    name: "Reguler",
    estimate: "Estimasi tiba 2 - 4 hari",
    cost: 15000,
  },
  {
    id: "kargo",
    name: "Kargo",
    estimate: "Estimasi tiba 4 - 7 hari",
    cost: 25000,
  },
  {
    id: "instant",
    name: "Instant",
    estimate: "Estimasi tiba 2 - 3 jam",
    cost: 35000,
  },
];

function ShippingMethodSelector({
  selectedId,
  onSelect,
}: {
  selectedId: ShippingOption["id"];
  onSelect: (option: ShippingOption) => void;
}) {
  return (
    <section className="rounded-xl bg-white p-4 shadow-2xs">
      <div className="mb-3 flex items-center gap-2">
        <Truck className="h-4 w-4 text-[#00AA5B]" />
        <h3 className="text-sm font-bold text-[#212121]">Pilih Pengiriman</h3>
      </div>

      <div className="space-y-2">
        {SHIPPING_OPTIONS.map((option) => {
          const isSelected = option.id === selectedId;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onSelect(option)}
              className={`flex w-full items-center justify-between rounded-lg border p-3 text-left transition-all ${
                isSelected
                  ? "border-[#00AA5B] bg-[#00AA5B]/5"
                  : "border-[#E5E7EB] bg-white hover:bg-[#F3F4F5]/50"
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#212121]">
                    {option.name}
                  </span>
                  <span className="text-xs font-bold text-[#00AA5B]">
                    {formatIDR(option.cost)}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#757575]">
                  {option.estimate}
                </p>
              </div>

              <div
                className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                  isSelected
                    ? "border-[#00AA5B] bg-[#00AA5B] text-white"
                    : "border-[#757575]/40"
                }`}
              >
                {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

const PAYMENT_METHODS: PaymentMethod[] = [
  {
    id: "virtual_account",
    name: "Virtual Account",
    description: "BCA, Mandiri, BNI, BRI Virtual Account (Simulasi)",
  },
  {
    id: "bank_transfer",
    name: "Transfer Bank",
    description: "Verifikasi manual transfer antar bank (Simulasi)",
  },
  {
    id: "ewallet",
    name: "E-Wallet",
    description: "GoPay, OVO, DANA, ShopeePay (Simulasi)",
  },
  {
    id: "cod",
    name: "COD (Bayar di Tempat)",
    description: "Bayar tunai saat kurir tiba di alamat tujuan (Simulasi)",
  },
];

function PaymentMethodSelector({
  selectedId,
  onSelect,
}: {
  selectedId: PaymentMethod["id"];
  onSelect: (method: PaymentMethod) => void;
}) {
  const getIcon = (id: PaymentMethod["id"]) => {
    switch (id) {
      case "virtual_account":
        return <CreditCard className="h-4 w-4 text-[#00AA5B]" />;
      case "bank_transfer":
        return <Building2 className="h-4 w-4 text-[#00AA5B]" />;
      case "ewallet":
        return <Wallet className="h-4 w-4 text-[#00AA5B]" />;
      case "cod":
        return <Banknote className="h-4 w-4 text-[#00AA5B]" />;
    }
  };

  return (
    <section className="rounded-xl bg-white p-4 shadow-2xs">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-bold text-[#212121]">Metode Pembayaran</h3>
        <span className="rounded bg-[#F3F4F5] px-2 py-0.5 text-[10px] font-semibold text-[#757575]">
          Simulasi UI
        </span>
      </div>

      <div className="space-y-2">
        {PAYMENT_METHODS.map((method) => {
          const isSelected = method.id === selectedId;
          return (
            <label
              key={method.id}
              onClick={() => onSelect(method)}
              className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-3 transition-all ${
                isSelected
                  ? "border-[#00AA5B] bg-[#00AA5B]/5"
                  : "border-[#E5E7EB] bg-white hover:bg-[#F3F4F5]/50"
              }`}
            >
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#00AA5B]/10">
                  {getIcon(method.id)}
                </div>
                <div>
                  <p className="text-xs font-bold text-[#212121]">
                    {method.name}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#757575]">
                    {method.description}
                  </p>
                </div>
              </div>

              <input
                type="radio"
                name="payment_method"
                checked={isSelected}
                onChange={() => onSelect(method)}
                className="h-4 w-4 accent-[#00AA5B]"
              />
            </label>
          );
        })}
      </div>
    </section>
  );
}

function OrderSummary({
  subtotal,
  shippingCost,
  discount,
  total,
  quantity,
}: {
  subtotal: number;
  shippingCost: number;
  discount: number;
  total: number;
  quantity: number;
}) {
  return (
    <section className="rounded-xl bg-white p-4 shadow-2xs">
      <h3 className="mb-3 text-sm font-bold text-[#212121]">
        Ringkasan Belanja
      </h3>

      <div className="space-y-2 text-xs">
        <div className="flex items-center justify-between text-[#757575]">
          <span>Total Harga ({quantity} Barang)</span>
          <span className="font-medium text-[#212121]">
            {formatIDR(subtotal)}
          </span>
        </div>
        <div className="flex items-center justify-between text-[#757575]">
          <span>Total Ongkos Kirim</span>
          <span className="font-medium text-[#212121]">
            {formatIDR(shippingCost)}
          </span>
        </div>
        <div className="flex items-center justify-between text-[#757575]">
          <span>Total Diskon Barang</span>
          <span className="font-medium text-[#00AA5B]">
            {discount > 0 ? `-${formatIDR(discount)}` : formatIDR(0)}
          </span>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-[#E5E7EB] pt-3">
        <span className="text-sm font-bold text-[#212121]">Total Tagihan</span>
        <span className="text-base font-extrabold text-[#212121]">
          {formatIDR(total)}
        </span>
      </div>
    </section>
  );
}

function OrderConfirmation({
  order,
  onBackToProduct,
}: {
  order: OrderConfirmationData;
  onBackToProduct: () => void;
}) {
  return (
    <main className="flex flex-1 flex-col overflow-y-auto bg-[#F3F4F5] p-4 pb-10">
      <div className="rounded-2xl bg-white p-5 text-center shadow-xs">
        <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-[#00AA5B]/15 text-[#00AA5B]">
          <CheckCircle2 className="h-10 w-10" />
        </div>
        <span className="inline-block rounded-full bg-[#00AA5B]/10 px-3 py-1 text-[11px] font-bold text-[#00AA5B]">
          Pesanan Simulasi Berhasil Dibuat
        </span>
        <h2 className="mt-2.5 text-lg font-extrabold text-[#212121]">
          Terima Kasih atas Pesanan Anda!
        </h2>
        <p className="mt-1 text-xs text-[#757575]">
          ID Pesanan: <strong className="text-[#212121]">{order.orderId}</strong>
        </p>

        {/* Detail Pesanan */}
        <div className="mt-5 rounded-xl border border-[#E5E7EB] bg-[#F8F9FA] p-4 text-left">
          <div className="mb-3 rounded-lg border border-[#E5E7EB] bg-white p-3 text-xs">
            <p className="font-bold text-[#212121]">{order.shippingAddress.recipientName}</p>
            <p className="mt-1 text-[#757575]">{order.shippingAddress.phone}</p>
            <p className="mt-1 leading-relaxed text-[#424242]">
              {order.shippingAddress.address}, {order.shippingAddress.city}, {order.shippingAddress.province} {order.shippingAddress.postalCode}
            </p>
            {order.shippingAddress.notes && (
              <p className="mt-1 text-[#757575]">Catatan: {order.shippingAddress.notes}</p>
            )}
          </div>
          <div className="flex gap-3 border-b border-[#E5E7EB] pb-3">
            {order.product.images[0] ? (
              <img
                src={order.product.images[0]}
                alt={order.product.title}
                className="h-14 w-14 shrink-0 rounded-lg border border-[#E5E7EB] object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-white text-[#757575]">
                <Package className="h-6 w-6" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-xs font-bold text-[#212121]">
                {order.product.title}
              </p>
              <p className="mt-1 text-[11px] text-[#757575]">
                {order.quantity} barang × {formatIDR(order.product.price)}
              </p>
            </div>
          </div>

          <div className="mt-3 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#757575]">Kurir Pengiriman</span>
              <span className="font-semibold text-[#212121]">
                {order.shippingMethod.name} ({formatIDR(order.shippingCost)})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#757575]">Metode Pembayaran</span>
              <span className="font-semibold text-[#212121]">
                {order.paymentMethod.name}
              </span>
            </div>
            <div className="flex justify-between border-t border-[#E5E7EB] pt-2 text-sm">
              <span className="font-bold text-[#212121]">Total Pembayaran</span>
              <span className="font-extrabold text-[#00AA5B]">
                {formatIDR(order.total)}
              </span>
            </div>
          </div>
        </div>

        {/* Tombol Aksi */}
        <div className="mt-6 space-y-2.5">
          {order.product.tokopediaUrl && (
            <a
              href={order.product.tokopediaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#00AA5B] px-4 py-3 text-sm font-bold text-white transition-all hover:bg-[#03AC0E]"
            >
              <span>Lihat di Tokopedia</span>
              <ExternalLink className="h-4 w-4" />
            </a>
          )}

          <SecondaryButton onClick={onBackToProduct} className="w-full">
            Kembali ke Produk
          </SecondaryButton>
        </div>
      </div>
    </main>
  );
}

// ============================================================================
// 10. PAGES (ProductDetailPage & CheckoutPage)
// ============================================================================
function ProductDetailPage({
  products,
  selectedProductId,
  onSelectProductId,
  loading,
  loadingMore,
  error,
  hasMore,
  onLoadMore,
  onRetry,
  onNavigateToCheckout,
}: {
  products: Product[];
  selectedProductId: string | null;
  onSelectProductId: (id: string) => void;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  hasMore: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
  onNavigateToCheckout: () => void;
}) {
  const {
    cart,
    totalCartCount,
    addToCart,
    updateCartQuantity,
    removeFromCart,
    setCheckoutItem,
    showToast,
  } = useCart();

  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isCartModalOpen, setIsCartModalOpen] = useState(false);
  const [fetchedDirectProduct, setFetchedDirectProduct] =
    useState<Product | null>(null);
  const [fetchingSingle, setFetchingSingle] = useState(false);
  const [lookupRetry, setLookupRetry] = useState(0);
  const mainScrollRef = useRef<HTMLElement | null>(null);

  const scrollMainToTop = useCallback(() => {
    mainScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // Cari produk aktif dari list atau fetch langsung via getProductById jika diperlukan
  const currentProduct = useMemo(() => {
    if (!selectedProductId) return products[0] || null;
    const foundInList = products.find((p) => p.productId === selectedProductId);
    if (foundInList) return foundInList;
    if (
      fetchedDirectProduct &&
      fetchedDirectProduct.productId === selectedProductId
    ) {
      return fetchedDirectProduct;
    }
    return null;
  }, [products, selectedProductId, fetchedDirectProduct]);

  useEffect(() => {
    if (!selectedProductId || loading) return;
    const existsInList = products.some(
      (p) => p.productId === selectedProductId
    );
    if (existsInList) {
      setFetchingSingle(false);
      return;
    }

    let cancelled = false;
    setFetchedDirectProduct(null);
    setFetchingSingle(true);
    getProductById(selectedProductId)
      .then((prod) => {
        if (!cancelled) setFetchedDirectProduct(prod);
      })
      .catch(() => {
        if (!cancelled) setFetchedDirectProduct(null);
      })
      .finally(() => {
        if (!cancelled) setFetchingSingle(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedProductId, products, loading, lookupRetry]);

  const retryProductLoad = useCallback(() => {
    onRetry();
    setLookupRetry((value) => value + 1);
  }, [onRetry]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.productId.toLowerCase().includes(q) ||
        p.shopName.toLowerCase().includes(q)
    );
  }, [products, searchQuery]);

  const handleShare = async () => {
    if (!currentProduct) return;
    const shareUrl = currentProduct.tokopediaUrl || window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({
          title: currentProduct.title,
          text: `${currentProduct.title} - ${formatIDR(currentProduct.price)}`,
          url: shareUrl,
        });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        showToast("Tautan produk berhasil disalin");
      } else {
        showToast("Tautan produk siap dibagikan");
      }
    } catch {
      // Pengguna membatalkan dialog share
    }
  };

  const handleBuyNow = () => {
    if (!currentProduct) return;
    setCheckoutItem({
      product: currentProduct,
      quantity: 1,
    });
    onNavigateToCheckout();
  };

  const handleCheckoutFromCart = (item: CartItem) => {
    setCheckoutItem(item);
    setIsCartModalOpen(false);
    onNavigateToCheckout();
  };

  return (
    <>
      <PageHeader
        onBack={() => setIsSearchOpen(true)}
        searchBar={
          <button
            type="button"
            onClick={() => setIsSearchOpen(true)}
            className="flex h-9 w-full items-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#F3F4F5] px-3 text-left text-xs text-[#757575] transition-colors hover:border-[#00AA5B]"
          >
            <Search className="h-4 w-4 shrink-0 text-[#757575]" />
            <span className="truncate">
              {currentProduct ? currentProduct.title : "Cari produk di katalog..."}
            </span>
          </button>
        }
        rightContent={
          <>
            <button
              type="button"
              onClick={handleShare}
              aria-label="Bagikan"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#212121] hover:bg-[#F3F4F5]"
            >
              <Share2 className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setIsCartModalOpen(true)}
              aria-label="Keranjang Belanja"
              className="relative flex h-9 w-9 items-center justify-center rounded-full text-[#212121] hover:bg-[#F3F4F5]"
            >
              <ShoppingCart className="h-5 w-5" />
              {totalCartCount > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#F94D63] px-1 text-[10px] font-bold text-white">
                  {totalCartCount > 99 ? "99+" : totalCartCount}
                </span>
              )}
            </button>
          </>
        }
      />

      <main ref={mainScrollRef} className="flex-1 overflow-y-auto pb-6">
        {loading || fetchingSingle ? (
          <LoadingSkeleton />
        ) : error ? (
          <ErrorState message={error} onRetry={onRetry} />
        ) : !currentProduct ? (
          <div className="p-4">
            <EmptyState
              title="Produk Tidak Ditemukan"
              description={
                selectedProductId
                  ? `Produk dengan ID "${selectedProductId}" tidak ditemukan.`
                  : "Belum ada data produk yang tersedia dari Airtable."
              }
              actionLabel="Coba Lagi"
              onAction={retryProductLoad}
            />
          </div>
        ) : (
          <div className="animate-[fadeIn_0.2s_ease-in]">
            {/* Product Image Gallery */}
            <ProductImageGallery
              images={currentProduct.images}
              title={currentProduct.title}
              onShare={handleShare}
            />

            {/* Product Information */}
            <ProductInfo product={currentProduct} />

            {/* Shop Card */}
            <ShopCard product={currentProduct} />

            {/* Product Description */}
            <ProductDescription
              description={currentProduct.description}
              richDescription={currentProduct.richDescription}
            />

            {/* Katalog Produk Airtable Lainnya (Switch Produk & Pagination Offset) */}
            {products.length > 1 && (
              <section className="mt-2 bg-white px-4 py-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#212121]">
                    Produk Lainnya di Katalog
                  </h3>
                  <span className="text-[11px] font-medium text-[#757575]">
                    {products.length} produk
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {products.map((item) => {
                    const isActive =
                      item.productId === currentProduct.productId;
                    return (
                      <button
                        key={item.recordId}
                        type="button"
                        onClick={() => {
                          onSelectProductId(item.productId);
                          scrollMainToTop();
                        }}
                        className={`flex flex-col overflow-hidden rounded-xl border text-left transition-all ${
                          isActive
                            ? "border-[#00AA5B] ring-2 ring-[#00AA5B]/20"
                            : "border-[#E5E7EB] bg-white hover:border-[#00AA5B]/60"
                        }`}
                      >
                        <div className="aspect-square w-full bg-[#F8F9FA]">
                          {item.images[0] ? (
                            <img
                              src={item.images[0]}
                              alt={item.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[#757575]">
                              <Package className="h-7 w-7" />
                            </div>
                          )}
                        </div>
                        <div className="flex flex-1 flex-col justify-between p-2.5">
                          <div>
                            <p className="line-clamp-2 text-xs font-medium text-[#212121]">
                              {item.title}
                            </p>
                            <p className="mt-1 text-xs font-extrabold text-[#212121]">
                              {formatIDR(item.price)}
                            </p>
                          </div>
                          <div className="mt-2 flex items-center gap-1 text-[10px] text-[#757575]">
                            <MapPin className="h-3 w-3 shrink-0" />
                            <span className="truncate">{item.shopCity}</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {hasMore && (
                  <div className="mt-4">
                    <SecondaryButton
                      onClick={onLoadMore}
                      disabled={loadingMore}
                      className="w-full py-2.5 text-xs"
                    >
                      {loadingMore
                        ? "Memuat produk berikutnya..."
                        : "Muat Lebih Banyak Produk"}
                    </SecondaryButton>
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </main>

      {/* Bottom Action Bar */}
      {currentProduct && !loading && !error && (
        <BottomActionBar>
          <div className="flex items-center gap-2.5">
            <AddToCartButton onClick={() => addToCart(currentProduct, 1)} />
            <BuyNowButton onClick={handleBuyNow} />
          </div>
        </BottomActionBar>
      )}

      {/* Modal Pencarian & Daftar Produk Airtable */}
      <Modal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        title="Pilih Produk dari Katalog"
      >
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#757575]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama produk, ID, atau toko..."
              className="w-full rounded-lg border border-[#E5E7EB] bg-[#F3F4F5] py-2.5 pl-9 pr-3 text-xs text-[#212121] outline-none focus:border-[#00AA5B] focus:bg-white"
            />
          </div>

          {filteredProducts.length === 0 ? (
            <EmptyState
              title="Produk tidak ditemukan"
              description="Coba kata kunci pencarian lain."
            />
          ) : (
            <div className="space-y-2">
              {filteredProducts.map((item) => (
                <button
                  key={item.recordId}
                  type="button"
                  onClick={() => {
                    onSelectProductId(item.productId);
                    setIsSearchOpen(false);
                    scrollMainToTop();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl border border-[#E5E7EB] p-2.5 text-left transition-colors hover:border-[#00AA5B] hover:bg-[#00AA5B]/5"
                >
                  {item.images[0] ? (
                    <img
                      src={item.images[0]}
                      alt={item.title}
                      className="h-12 w-12 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#F3F4F5] text-[#757575]">
                      <Package className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-[#212121]">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-xs font-extrabold text-[#00AA5B]">
                      {formatIDR(item.price)}
                    </p>
                    <p className="mt-0.5 text-[10px] text-[#757575]">
                      {item.shopName} • {item.shopCity}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#757575]" />
                </button>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* Modal Keranjang Belanja */}
      <Modal
        isOpen={isCartModalOpen}
        onClose={() => setIsCartModalOpen(false)}
        title={`Keranjang (${totalCartCount})`}
      >
        {cart.length === 0 ? (
          <EmptyState
            title="Keranjang masih kosong"
            description="Tambahkan produk dari katalog untuk mulai berbelanja."
            actionLabel="Lanjut Belanja"
            onAction={() => setIsCartModalOpen(false)}
          />
        ) : (
          <div className="space-y-3">
            {cart.map((item) => (
              <div
                key={item.product.productId}
                className="rounded-xl border border-[#E5E7EB] p-3"
              >
                <div className="flex gap-3">
                  {item.product.images[0] ? (
                    <img
                      src={item.product.images[0]}
                      alt={item.product.title}
                      className="h-14 w-14 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-[#F3F4F5] text-[#757575]">
                      <Package className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-xs font-bold text-[#212121]">
                      {item.product.title}
                    </p>
                    <p className="mt-0.5 text-xs font-extrabold text-[#212121]">
                      {formatIDR(item.product.price)}
                    </p>
                    <div className="mt-2 flex items-center justify-between">
                      <QuantitySelector
                        quantity={item.quantity}
                        onDecrease={() =>
                          updateCartQuantity(
                            item.product.productId,
                            item.quantity - 1
                          )
                        }
                        onIncrease={() =>
                          updateCartQuantity(
                            item.product.productId,
                            item.quantity + 1
                          )
                        }
                      />
                      <button
                        type="button"
                        onClick={() => removeFromCart(item.product.productId)}
                        className="text-[11px] font-semibold text-[#F94D63] hover:underline"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                </div>
                <div className="mt-3 border-t border-[#E5E7EB] pt-2.5">
                  <PrimaryButton
                    onClick={() => handleCheckoutFromCart(item)}
                    className="w-full py-2 text-xs"
                  >
                    Checkout Produk Ini ({formatIDR(item.product.price * item.quantity)})
                  </PrimaryButton>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </>
  );
}

const ADDRESS_STORAGE_KEY = "tokopedia_mobile_shipping_address_v1";
const ORDER_STORAGE_KEY = "tokopedia_mobile_orders_v1";

const DEFAULT_SHIPPING_ADDRESS: ShippingAddress = {
  recipientName: "",
  phone: "",
  address: "",
  city: "",
  province: "",
  postalCode: "",
  notes: "",
};

function ShippingAddressForm({
  address,
  onChange,
}: {
  address: ShippingAddress;
  onChange: (nextAddress: ShippingAddress) => void;
}) {
  const update = (field: keyof ShippingAddress, value: string) => {
    onChange({ ...address, [field]: value });
  };

  const fields: {
    key: keyof ShippingAddress;
    label: string;
    placeholder: string;
    required?: boolean;
  }[] = [
    { key: "recipientName", label: "Nama penerima", placeholder: "Nama lengkap", required: true },
    { key: "phone", label: "Nomor telepon", placeholder: "08xxxxxxxxxx", required: true },
    { key: "address", label: "Alamat lengkap", placeholder: "Nama jalan, gedung, nomor rumah, RT/RW", required: true },
    { key: "city", label: "Kota/Kabupaten", placeholder: "Kota atau kabupaten", required: true },
    { key: "province", label: "Provinsi", placeholder: "Provinsi", required: true },
    { key: "postalCode", label: "Kode pos", placeholder: "Kode pos", required: true },
  ];

  return (
    <section className="rounded-xl bg-white p-4 shadow-2xs">
      <div className="mb-3 flex items-center gap-2">
        <MapPin className="h-4 w-4 text-[#00AA5B]" />
        <h3 className="text-sm font-bold text-[#212121]">Alamat Pengiriman</h3>
      </div>
      <div className="grid grid-cols-1 gap-3">
        {fields.map((field) => (
          <label key={field.key} className="block">
            <span className="mb-1 block text-xs font-semibold text-[#424242]">
              {field.label}{field.required ? " *" : ""}
            </span>
            <input
              type={field.key === "phone" || field.key === "postalCode" ? "tel" : "text"}
              inputMode={field.key === "phone" || field.key === "postalCode" ? "numeric" : "text"}
              autoComplete={field.key === "recipientName" ? "name" : field.key === "phone" ? "tel" : "off"}
              value={address[field.key]}
              onChange={(event) => update(field.key, event.target.value)}
              placeholder={field.placeholder}
              required={field.required}
              className="h-11 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#212121] outline-none transition focus:border-[#00AA5B] focus:ring-2 focus:ring-[#00AA5B]/10"
            />
          </label>
        ))}
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[#424242]">
            Catatan kurir (opsional)
          </span>
          <textarea
            value={address.notes}
            onChange={(event) => update("notes", event.target.value)}
            rows={2}
            placeholder="Contoh: rumah pagar hitam, titip satpam"
            className="w-full resize-y rounded-lg border border-[#E5E7EB] bg-white px-3 py-2.5 text-sm text-[#212121] outline-none focus:border-[#00AA5B] focus:ring-2 focus:ring-[#00AA5B]/10"
          />
        </label>
      </div>
      <p className="mt-2 text-[11px] text-[#757575]">
        Alamat disimpan di perangkat ini untuk checkout berikutnya.
      </p>
    </section>
  );
}

function CheckoutPage({
  onBackToProduct,
}: {
  onBackToProduct: () => void;
}) {
  const {
    checkoutItem,
    setCheckoutItem,
    showToast,
    removeFromCart,
  } = useCart();

  const [shippingAddress, setShippingAddress] = useState<ShippingAddress>(() => {
    try {
      const saved = localStorage.getItem(ADDRESS_STORAGE_KEY);
      return saved ? { ...DEFAULT_SHIPPING_ADDRESS, ...JSON.parse(saved) } : DEFAULT_SHIPPING_ADDRESS;
    } catch {
      return DEFAULT_SHIPPING_ADDRESS;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(ADDRESS_STORAGE_KEY, JSON.stringify(shippingAddress));
    } catch {
      // Abaikan jika penyimpanan browser tidak tersedia.
    }
  }, [shippingAddress]);

  const [selectedShipping, setSelectedShipping] = useState<ShippingOption>(
    SHIPPING_OPTIONS[0]
  );
  const [selectedPayment, setSelectedPayment] = useState<PaymentMethod>(
    PAYMENT_METHODS[0]
  );

  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [confirmedOrder, setConfirmedOrder] =
    useState<OrderConfirmationData | null>(null);

  const handleQuantityChange = (newQty: number) => {
    if (!checkoutItem) return;
    setCheckoutItem({
      ...checkoutItem,
      quantity: Math.max(1, newQty),
    });
  };

  // Perhitungan Dinamis
  const productPrice = checkoutItem?.product.price || 0;
  const quantity = checkoutItem?.quantity || 1;
  const subtotal = productPrice * quantity;
  const shippingCost = selectedShipping.cost;
  const discount = 0;
  const total = subtotal + shippingCost - discount;

  const handleValidateAndOpenConfirm = () => {
    if (!checkoutItem) {
      showToast("Tidak ada produk yang dipilih untuk checkout");
      return;
    }
    const requiredAddressFields: (keyof ShippingAddress)[] = [
      "recipientName",
      "phone",
      "address",
      "city",
      "province",
      "postalCode",
    ];
    const missingAddress = requiredAddressFields.some(
      (field) => !shippingAddress[field].trim()
    );
    if (missingAddress) {
      showToast("Lengkapi seluruh alamat pengiriman terlebih dahulu");
      return;
    }
    const phoneDigits = shippingAddress.phone.replace(/[^0-9]/g, "");
    if (phoneDigits.length < 9 || phoneDigits.length > 15) {
      showToast("Periksa kembali nomor telepon penerima");
      return;
    }
    if (!selectedPayment) {
      showToast("Silakan pilih metode pembayaran");
      return;
    }
    setIsConfirmModalOpen(true);
  };

  const handleFinalizeSimulatedOrder = () => {
    if (!checkoutItem) return;
    const randomCode = Math.floor(100000 + Math.random() * 900000);
    const newOrder: OrderConfirmationData = {
      orderId: `INV/${new Date().getFullYear()}/TKP/${randomCode}`,
      product: checkoutItem.product,
      quantity: checkoutItem.quantity,
      subtotal,
      shippingCost,
      discount,
      total,
      shippingMethod: selectedShipping,
      paymentMethod: selectedPayment,
      shippingAddress: { ...shippingAddress },
      createdAt: new Date().toISOString(),
    };

    try {
      const savedOrders = JSON.parse(localStorage.getItem(ORDER_STORAGE_KEY) || "[]");
      localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify([newOrder, ...savedOrders]));
    } catch {
      // Pesanan tetap ditampilkan walaupun penyimpanan lokal gagal.
    }

    removeFromCart(checkoutItem.product.productId);
    setCheckoutItem(null);
    setIsConfirmModalOpen(false);
    setConfirmedOrder(newOrder);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (confirmedOrder) {
    return (
      <>
        <PageHeader title="Status Pesanan" onBack={onBackToProduct} />
        <OrderConfirmation
          order={confirmedOrder}
          onBackToProduct={onBackToProduct}
        />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Checkout" onBack={onBackToProduct} />

      <main className="flex-1 space-y-2.5 overflow-y-auto p-3 pb-6">
        {!checkoutItem ? (
          <EmptyState
            title="Belum Ada Produk Dipilih"
            description="Silakan pilih produk terlebih dahulu dari halaman detail produk."
            actionLabel="Kembali ke Produk"
            onAction={onBackToProduct}
          />
        ) : (
          <>
            {/* A. Alamat Penerima */}
            <ShippingAddressForm
              address={shippingAddress}
              onChange={setShippingAddress}
            />

            {/* B. Ringkasan Produk & Quantity Selector */}
            <CheckoutProductCard
              item={checkoutItem}
              onQuantityChange={handleQuantityChange}
            />

            {/* B. Opsi Pengiriman */}
            <ShippingMethodSelector
              selectedId={selectedShipping.id}
              onSelect={setSelectedShipping}
            />

            {/* C. Metode Pembayaran */}
            <PaymentMethodSelector
              selectedId={selectedPayment.id}
              onSelect={setSelectedPayment}
            />

            {/* D. Ringkasan Pembayaran */}
            <OrderSummary
              subtotal={subtotal}
              shippingCost={shippingCost}
              discount={discount}
              total={total}
              quantity={quantity}
            />
          </>
        )}
      </main>

      {/* Checkout Bottom Bar */}
      {checkoutItem && (
        <BottomActionBar>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-medium text-[#757575]">
                Total Tagihan
              </p>
              <p className="text-base font-extrabold text-[#212121]">
                {formatIDR(total)}
              </p>
            </div>
            <PrimaryButton
              onClick={handleValidateAndOpenConfirm}
              className="min-w-[165px] py-3 text-sm"
            >
              Buat Pesanan
            </PrimaryButton>
          </div>
        </BottomActionBar>
      )}

      {/* Modal Konfirmasi Pesanan Simulasi */}
      <Modal
        isOpen={isConfirmModalOpen}
        onClose={() => setIsConfirmModalOpen(false)}
        title="Konfirmasi Pesanan"
      >
        {checkoutItem && (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#F3F4F5] p-3 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-[#212121]">
                <Sparkles className="h-4 w-4 text-[#00AA5B]" />
                <span>Simulasi Checkout Tokopedia</span>
              </div>
              <p className="mt-1 text-[11px] text-[#757575]">
                Pastikan detail produk, pengiriman, dan metode pembayaran sudah
                sesuai sebelum membuat pesanan simulasi.
              </p>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[#757575]">Produk</span>
                <span className="max-w-[210px] truncate font-bold text-[#212121]">
                  {checkoutItem.product.title}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#757575]">Jumlah</span>
                <span className="font-semibold text-[#212121]">
                  {checkoutItem.quantity} barang
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#757575]">Pengiriman</span>
                <span className="font-semibold text-[#212121]">
                  {selectedShipping.name} ({formatIDR(shippingCost)})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#757575]">Penerima</span>
                <span className="max-w-[210px] truncate font-semibold text-[#212121]">
                  {shippingAddress.recipientName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#757575]">Pembayaran</span>
                <span className="font-semibold text-[#212121]">
                  {selectedPayment.name}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#E5E7EB] pt-2 text-sm">
                <span className="font-bold text-[#212121]">Total Bayar</span>
                <span className="font-extrabold text-[#00AA5B]">
                  {formatIDR(total)}
                </span>
              </div>
            </div>

            <div className="flex gap-2.5 pt-1">
              <SecondaryButton
                onClick={() => setIsConfirmModalOpen(false)}
                className="flex-1 py-2.5 text-xs"
              >
                Batal
              </SecondaryButton>
              <PrimaryButton
                onClick={handleFinalizeSimulatedOrder}
                className="flex-1 py-2.5 text-xs"
              >
                Konfirmasi Pesanan
              </PrimaryButton>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

// ============================================================================
/** Route components powered by React Router's HashRouter for GitHub Pages. */
function ProductRoute({
  products,
  loading,
  loadingMore,
  error,
  hasMore,
  refetch,
  loadMore,
}: {
  products: Product[];
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  hasMore: boolean;
  refetch: () => void;
  loadMore: () => void;
}) {
  const { slug } = useParams();
  const navigate = useNavigate();

  return (
    <AppLayout>
      <ProductDetailPage
        products={products}
        selectedProductId={slug ? decodeURIComponent(slug) : null}
        onSelectProductId={(id) => navigate(`/${encodeURIComponent(id)}`)}
        loading={loading}
        loadingMore={loadingMore}
        error={error}
        hasMore={hasMore}
        onLoadMore={loadMore}
        onRetry={refetch}
        onNavigateToCheckout={() => navigate("/checkout")}
      />
    </AppLayout>
  );
}

function AdminPage() {
  const navigate = useNavigate();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<Product | null>(null);
  const [showForm, setShowForm] = useState(false);
  const emptyForm: ProductWriteInput = {
    id: "", title: "", description: "", rich_text_description: "",
    price: 0, images: "", shop_name: "", shop_city: "", shop_image: "", tokopedia_url: "",
  };
  const [form, setForm] = useState<ProductWriteInput>(emptyForm);
  const loadProducts = useCallback(async () => {
    setLoading(true); setError(null);
    try { setProducts(await getAllProducts()); }
    catch (err) { setError(err instanceof Error ? err.message : "Gagal mengambil produk dari Airtable."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { loadProducts(); }, [loadProducts]);
  const startCreate = () => { setEditing(null); setForm({ ...emptyForm }); setShowForm(true); setError(null); setNotice(null); };
  const startEdit = (product: Product) => {
    setEditing(product);
    setForm({
      id: product.productId, title: product.title === "Produk Tanpa Judul" ? "" : product.title,
      description: product.description, rich_text_description: product.richDescription,
      price: product.price, images: product.images.join(", "),
      shop_name: product.shopName === "Toko Terdaftar" ? "" : product.shopName,
      shop_city: product.shopCity === "Indonesia" ? "" : product.shopCity,
      shop_image: product.shopImage || "", tokopedia_url: product.tokopediaUrl || "",
    });
    setShowForm(true); setError(null); setNotice(null);
  };
  const setField = (key: keyof ProductWriteInput, value: string | number) => setForm((current) => ({ ...current, [key]: value }));
  const saveProduct = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form.id.trim() || !form.title.trim()) { setError("ID produk dan nama produk wajib diisi."); return; }
    setSaving(true); setError(null); setNotice(null);
    try {
      if (editing) { await updateProduct(editing.recordId, form); setNotice("Produk berhasil diperbarui di Airtable."); }
      else { await createProduct(form); setNotice("Produk baru berhasil ditambahkan ke Airtable."); }
      setShowForm(false); setEditing(null); await loadProducts();
    } catch (err) { setError(err instanceof Error ? err.message : "Gagal menyimpan produk."); }
    finally { setSaving(false); }
  };
  const removeProduct = async (product: Product) => {
    if (!window.confirm(`Hapus produk "${product.title}" dari Airtable? Tindakan ini tidak dapat dibatalkan.`)) return;
    setDeletingId(product.recordId); setError(null); setNotice(null);
    try {
      await deleteProduct(product.recordId);
      setNotice("Produk berhasil dihapus dari Airtable.");
      setProducts((current) => current.filter((item) => item.recordId !== product.recordId));
    } catch (err) { setError(err instanceof Error ? err.message : "Gagal menghapus produk."); }
    finally { setDeletingId(null); }
  };
  const inputClass = "mt-1 w-full rounded-lg border border-[#D9DEE3] bg-white px-3 py-2.5 text-sm text-[#212121] outline-none focus:border-[#03AC0E] focus:ring-2 focus:ring-[#03AC0E]/10";
  const labelClass = "block text-xs font-semibold text-[#424242]";
  return (
    <AppLayout>
      <PageHeader title="Kelola Produk" onBack={() => navigate(-1)}
        rightContent={<button type="button" onClick={() => navigate(products[0] ? `/${encodeURIComponent(products[0].productId)}` : "/")} className="rounded-lg px-2 py-2 text-xs font-semibold text-[#03AC0E]">Lihat Toko</button>} />
      <main className="min-h-0 flex-1 overflow-y-auto bg-[#F7F8F9] p-3">
        <section className="mb-3 rounded-xl bg-[#03AC0E] p-4 text-white">
          <p className="text-xs font-medium text-white/80">TOKOPEDIA SELLER CENTER</p>
          <h2 className="mt-1 text-xl font-bold">Manajemen Produk</h2>
          <p className="mt-1 text-xs text-white/90">Tambah, ubah, dan hapus produk langsung pada tabel Airtable.</p>
          <div className="mt-4 flex items-end justify-between">
            <div><p className="text-xs text-white/80">Total produk</p><p className="text-2xl font-bold">{loading ? "…" : products.length}</p></div>
            <button type="button" onClick={loadProducts} disabled={loading} className="rounded-lg bg-white/15 px-3 py-2 text-xs font-semibold disabled:opacity-50"><RefreshCw className="mr-1 inline h-3.5 w-3.5" /> Muat ulang</button>
          </div>
        </section>
        {error && <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
        {notice && <div role="status" className="mb-3 rounded-lg border border-green-200 bg-green-50 p-3 text-xs text-green-800">{notice}</div>}
        {showForm && <form onSubmit={saveProduct} className="mb-4 rounded-xl border border-[#E2E5E8] bg-white p-4">
          <div className="mb-4 flex items-center justify-between"><h3 className="text-sm font-bold text-[#212121]">{editing ? "Edit Produk" : "Tambah Produk"}</h3><button type="button" onClick={() => setShowForm(false)} aria-label="Tutup formulir" className="rounded-full p-1 text-[#757575] hover:bg-gray-100"><X className="h-5 w-5" /></button></div>
          <div className="grid grid-cols-1 gap-3">
            <label className={labelClass}>ID Produk *<input className={inputClass} value={form.id} onChange={(e) => setField("id", e.target.value)} placeholder="PRD-001" required /></label>
            <label className={labelClass}>Nama Produk *<input className={inputClass} value={form.title} onChange={(e) => setField("title", e.target.value)} placeholder="Nama produk" required /></label>
            <label className={labelClass}>Harga (Rupiah) *<input className={inputClass} type="number" min="0" step="1" value={form.price} onChange={(e) => setField("price", Number(e.target.value))} required /></label>
            <label className={labelClass}>Deskripsi<textarea className={inputClass} rows={3} value={form.description} onChange={(e) => setField("description", e.target.value)} /></label>
            <label className={labelClass}>Rich Text Description (HTML)<textarea className={inputClass} rows={4} value={form.rich_text_description} onChange={(e) => setField("rich_text_description", e.target.value)} /></label>
            <label className={labelClass}>URL Gambar Produk<textarea className={inputClass} rows={2} value={form.images} onChange={(e) => setField("images", e.target.value)} placeholder="URL gambar, pisahkan dengan koma" /></label>
            <label className={labelClass}>Nama Toko<input className={inputClass} value={form.shop_name} onChange={(e) => setField("shop_name", e.target.value)} /></label>
            <label className={labelClass}>Kota Toko<input className={inputClass} value={form.shop_city} onChange={(e) => setField("shop_city", e.target.value)} /></label>
            <label className={labelClass}>URL Gambar Toko<input className={inputClass} type="url" value={form.shop_image} onChange={(e) => setField("shop_image", e.target.value)} /></label>
            <label className={labelClass}>URL Tokopedia<input className={inputClass} type="url" value={form.tokopedia_url} onChange={(e) => setField("tokopedia_url", e.target.value)} /></label>
          </div>
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={() => setShowForm(false)} disabled={saving} className="flex-1 rounded-lg border border-[#D9DEE3] px-3 py-2.5 text-sm font-semibold text-[#424242]">Batal</button>
            <button type="submit" disabled={saving} className="flex-1 rounded-lg bg-[#03AC0E] px-3 py-2.5 text-sm font-bold text-white disabled:opacity-60">{saving ? "Menyimpan…" : editing ? "Simpan Perubahan" : "Tambah Produk"}</button>
          </div>
        </form>}
        <div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-bold text-[#212121]">Daftar Produk Airtable</h3><button type="button" onClick={startCreate} className="inline-flex items-center gap-1 rounded-lg bg-[#03AC0E] px-3 py-2 text-xs font-bold text-white shadow-sm"><Plus className="h-4 w-4" /> Tambah</button></div>
        {loading ? <div className="rounded-xl bg-white p-6 text-center text-sm text-[#757575]">Memuat semua produk dari Airtable…</div>
        : products.length === 0 ? <div className="rounded-xl bg-white p-6 text-center text-sm text-[#757575]">Belum ada produk. Tekan Tambah untuk membuat produk pertama.</div>
        : <div className="space-y-2">{products.map((product) => <article key={product.recordId} className="flex gap-3 rounded-xl border border-[#E6E8EB] bg-white p-3">
          {product.images[0] ? <img src={product.images[0]} alt="" className="h-16 w-16 shrink-0 rounded-lg bg-[#F3F4F5] object-cover" /> : <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-[#F3F4F5] text-[#9AA0A6]"><ImageOff className="h-6 w-6" /></div>}
          <div className="min-w-0 flex-1"><p className="line-clamp-2 text-sm font-semibold text-[#212121]">{product.title}</p><p className="mt-1 text-[11px] text-[#757575]">{product.productId} · {product.shopName}</p><p className="mt-1 text-sm font-bold text-[#03AC0E]">{formatIDR(product.price)}</p>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => startEdit(product)} className="inline-flex items-center gap-1 rounded-md border border-[#D9DEE3] px-2.5 py-1.5 text-xs font-semibold text-[#424242]"><Edit2 className="h-3.5 w-3.5" /> Edit</button>
              <button type="button" onClick={() => removeProduct(product)} disabled={deletingId === product.recordId} className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-600 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" /> {deletingId === product.recordId ? "Menghapus…" : "Hapus"}</button>
              <button type="button" onClick={() => navigate(`/${encodeURIComponent(product.productId)}`)} className="ml-auto rounded-md px-2 py-1.5 text-xs font-semibold text-[#03AC0E]">Lihat</button>
            </div>
          </div>
        </article>)}</div>}
      </main>
    </AppLayout>
  );
}

function NotFoundPage() {
  const navigate = useNavigate();

  return (
    <AppLayout>
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center bg-white p-6 text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[#E8F8E9] text-[#03AC0E]">
          <Package className="h-8 w-8" />
        </div>
        <h1 className="text-lg font-bold text-[#212121]">Halaman Tidak Ditemukan</h1>
        <p className="mt-2 max-w-xs text-sm text-[#757575]">Alamat yang Anda buka tidak tersedia atau produk tidak ditemukan.</p>
        <PrimaryButton onClick={() => navigate("/")} className="mt-5">
          Kembali
        </PrimaryButton>
      </main>
    </AppLayout>
  );
}

function TokopediaCommerceApp() {
  const {
    products,
    loading,
    loadingMore,
    error,
    hasMore,
    refetch,
    loadMore,
  } = useProducts();
  const { checkoutItem } = useCart();
  const navigate = useNavigate();

  const returnToProduct = () => {
    const productId = checkoutItem?.product.productId || products[0]?.productId;
    navigate(productId ? `/${encodeURIComponent(productId)}` : "/", { replace: true });
  };

  return (
    <Routes>
      <Route
        path="/checkout"
        element={
          <AppLayout>
            <CheckoutPage onBackToProduct={returnToProduct} />
          </AppLayout>
        }
      />
      <Route path="/admin" element={<AdminPage />} />
      <Route
        path="/:slug"
        element={
          <ProductRoute
            products={products}
            loading={loading}
            loadingMore={loadingMore}
            error={error}
            hasMore={hasMore}
            refetch={refetch}
            loadMore={loadMore}
          />
        }
      />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export default function App() {
  return (
    <HashRouter>
      <CartProvider>
        <TokopediaCommerceApp />
      </CartProvider>
    </HashRouter>
  );
}
