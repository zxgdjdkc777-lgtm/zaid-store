
const { createClient } = supabase;
const db = createClient(window.SUPABASE_URL, window.SUPABASE_PUBLISHABLE_KEY);

const $ = (id) => document.getElementById(id);

let products = [];
let cart = [];
let currentUser = null;
let authMode = "login";

let banners = [];
let currentBannerIndex = 0;
let bannerTimer = null;

const money = (n) =>
  new Intl.NumberFormat("ar-SY").format(Number(n || 0)) + " ل.س";

const escapeHtml = (s = "") =>
  String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));

// ===============================
// تصميم الإعلانات المتحركة
// ===============================

function addBannerStyles() {
  if ($("bannerStyles")) return;

  const style = document.createElement("style");
  style.id = "bannerStyles";

  style.textContent = `
    .hero.has-banners {
      position: relative;
      overflow: hidden;
    }

    .hero.has-banners .hero-art {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 280px;
      position: relative;
    }

    .hero-banner-image {
      width: 100%;
      height: 100%;
      max-height: 330px;
      object-fit: contain;
      border-radius: 18px;
      animation: bannerAppear .65s ease;
    }

    .hero.has-banners .hero-copy {
      animation: bannerAppear .5s ease;
    }

    .banner-controls {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-top: 20px;
    }

    .banner-controls button {
      border: 1px solid rgba(255,255,255,.4);
      background: rgba(255,255,255,.15);
      color: white;
      border-radius: 50%;
      width: 35px;
      height: 35px;
      cursor: pointer;
      font-size: 18px;
    }

    .banner-dots {
      display: flex;
      gap: 7px;
      align-items: center;
    }

    .banner-dot {
      width: 8px;
      height: 8px;
      border: 0;
      border-radius: 20px;
      background: rgba(255,255,255,.45);
      cursor: pointer;
      padding: 0;
    }

    .banner-dot.active {
      width: 24px;
      background: white;
    }

    .banner-product-highlight {
      outline: 3px solid #6b3db5;
      border-radius: 16px;
      animation: bannerHighlight 1.5s ease;
    }

    @keyframes bannerAppear {
      from { opacity: 0; transform: translateY(12px); }
      to { opacity: 1; transform: translateY(0); }
    }

    @keyframes bannerHighlight {
      0%, 100% { outline-offset: 0; }
      50% { outline-offset: 7px; }
    }

    @media(max-width:700px) {
      .hero.has-banners {
        gap: 12px;
      }

      .hero.has-banners .hero-art {
        min-height: 170px;
      }

      .hero-banner-image {
        max-height: 190px;
      }

      .banner-controls {
        margin-top: 12px;
      }
    }
  `;

  document.head.appendChild(style);
}

function getBannerProduct(banner) {
  return products.find(p =>
    String(p.id) === String(banner.product_id)
  );
}

function renderBanner(index) {
  if (!banners.length) return;

  const hero = document.querySelector(".hero");
  if (!hero) return;

  const copy = hero.querySelector(".hero-copy");
  const art = hero.querySelector(".hero-art");

  if (!copy || !art) return;

  currentBannerIndex =
    (index + banners.length) % banners.length;

  const banner = banners[currentBannerIndex];
  const product = getBannerProduct(banner);

  const image =
    banner.image_url ||
    product?.image_url ||
    "";

  const title = banner.title || "مرحباً بكم في متجر زيد";

  const description =
    banner.description ||
    (product ? product.name : "تسوّق الآن من متجر زيد");

  copy.innerHTML = `
    <span class="eyebrow">
      ${escapeHtml(title)}
    </span>

    <h1>
      ${escapeHtml(title)}
    </h1>

    <p>
      ${escapeHtml(description)}
    </p>

    <a class="gold-btn" href="#products"
       ${product ? `data-view-product="${escapeHtml(product.id)}"` : ""}>
      ${product ? "شاهد المنتج" : "تسوّق الآن"}
      <span>←</span>
    </a>

    ${banners.length > 1 ? `
      <div class="banner-controls">
        <button type="button" data-banner-prev aria-label="الإعلان السابق">›</button>

        <div class="banner-dots">
          ${banners.map((b, i) => `
            <button type="button"
              class="banner-dot ${i === currentBannerIndex ? "active" : ""}"
              data-banner-dot="${i}"
              aria-label="الإعلان ${i + 1}">
            </button>
          `).join("")}
        </div>

        <button type="button" data-banner-next aria-label="الإعلان التالي">‹</button>
      </div>
    ` : ""}
  `;

  if (image) {
    art.innerHTML = `
      <img
        class="hero-banner-image"
        src="${escapeHtml(image)}"
        alt="${escapeHtml(title)}"
      >
    `;
  } else {
    art.innerHTML = `
      <div class="halo"></div>
      <div class="phone">Z</div>
      <div class="headphones">◖</div>
      <div class="watch">10:09</div>
      <div class="platform"></div>
    `;
  }

  hero.classList.add("has-banners");

  startBannerTimer();
}

function startBannerTimer() {
  clearInterval(bannerTimer);

  if (banners.length < 2) return;

  const banner = banners[currentBannerIndex];

  const duration = Math.max(
    2,
    Math.min(30, Number(banner.duration) || 4)
  );

  bannerTimer = setInterval(() => {
    renderBanner(currentBannerIndex + 1);
  }, duration * 1000);
}

async function loadBanners() {
  const { data, error } = await db
    .from("store_banners")
    .select("id,title,description,image_url,product_id,active,sort_order,duration")
    .eq("active", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Banner loading error:", error.message);
    return;
  }

  banners = data || [];

  if (banners.length) {
    addBannerStyles();
    renderBanner(0);
  }
}

// التحكم بالإعلانات

document.querySelector(".hero")?.addEventListener("click", e => {
  const next = e.target.closest("[data-banner-next]");
  const prev = e.target.closest("[data-banner-prev]");
  const dot = e.target.closest("[data-banner-dot]");
  const view = e.target.closest("[data-view-product]");

  if (next) {
    renderBanner(currentBannerIndex + 1);
    return;
  }

  if (prev) {
    renderBanner(currentBannerIndex - 1);
    return;
  }

  if (dot) {
    renderBanner(Number(dot.dataset.bannerDot));
    return;
  }

  if (view) {
    const id = view.dataset.viewProduct;

    setTimeout(() => {
      const card = Array.from(
        $("productsGrid").querySelectorAll("[data-product-card]")
      ).find(el => el.dataset.productCard === id);

      if (card) {
        card.scrollIntoView({
          behavior: "smooth",
          block: "center"
        });

        card.classList.add("banner-product-highlight");

        setTimeout(() => {
          card.classList.remove("banner-product-highlight");
        }, 1600);
      }
    }, 100);
  }
});

// ===============================
// المنتجات
// ===============================

function productCard(p) {
  const img = p.image_url
    ? `<img src="${escapeHtml(p.image_url)}"
        alt="${escapeHtml(p.name)}" loading="lazy">`
    : `<div class="product-placeholder">Z</div>`;

  return `
    <article class="product-card"
      data-product-card="${escapeHtml(p.id)}">

      ${img}

      <div class="product-info">
        <h3>${escapeHtml(p.name)}</h3>

        <p>${escapeHtml(
          p.description || "منتج مميز من متجر زيد"
        )}</p>

        <strong>${money(p.price)}</strong>

        <button class="add-btn"
          data-add="${escapeHtml(p.id)}">
          ＋ أضف إلى السلة
        </button>
      </div>
    </article>
  `;
}

async function loadProducts() {
  $("productStatus").textContent = "جارٍ تحميل المنتجات…";

  const { data, error } = await db
    .from("products")
    .select("id,name,price,image_url,stock,active")
    .eq("active", true)
    .order("created_at", { ascending: false });

  if (error) {
    $("productStatus").textContent =
      "تعذّر تحميل المنتجات";

    $("emptyState").hidden = false;

    $("emptyState").textContent =
      "حدث خطأ في تحميل المنتجات: " + error.message;

    return;
  }

  products = data || [];

  $("productStatus").textContent =
    `${products.length} منتج`;

  $("productsGrid").innerHTML =
    products.map(productCard).join("");

  $("emptyState").hidden = products.length > 0;

  // تحديث الإعلان المرتبط بالمنتج
  if (banners.length) {
    renderBanner(currentBannerIndex);
  }
}

// ===============================
// سلة المشتريات
// ===============================

function renderCart() {
  $("cartCount").textContent =
    cart.reduce((n, x) => n + x.qty, 0);

  $("cartItems").innerHTML = cart.length
    ? cart.map(x => `
      <div class="cart-row">
        <div>
          <b>${escapeHtml(x.name)}</b>
          <small>${money(x.price)} × ${x.qty}</small>
        </div>

        <div class="qty">
          <button data-qty="${x.id}" data-delta="-1">−</button>
          <b>${x.qty}</b>
          <button data-qty="${x.id}" data-delta="1">+</button>
        </div>
      </div>
    `).join("")
    : `<p class="muted">السلة فارغة حاليًا.</p>`;

  $("cartTotal").textContent = money(
    cart.reduce((n, x) => n + x.price * x.qty, 0)
  );
}

function openCart() {
  $("cartDrawer").classList.add("open");
  $("backdrop").classList.add("show");
}

function closeDrawers() {
  $("cartDrawer").classList.remove("open");
  $("backdrop").classList.remove("show");
}

// ===============================
// تسجيل الدخول والحساب
// ===============================

function openAuth() {
  $("authMessage").textContent = "";
  $("authDialog").showModal();
}

function setAuthMode(mode) {
  authMode = mode;

  $("authTitle").textContent =
    mode === "login" ? "تسجيل الدخول" : "إنشاء حساب";

  $("authSubmit").textContent =
    mode === "login" ? "دخول" : "إنشاء الحساب";

  $("nameField").hidden = mode === "login";

  $("toggleAuth").textContent =
    mode === "login"
      ? "ليس لديك حساب؟ أنشئ حسابًا"
      : "لديك حساب؟ سجّل الدخول";
}

async function refreshUser() {
  const { data } = await db.auth.getUser();

  currentUser = data.user;

  $("accountBtn").textContent =
    currentUser ? "✓" : "♙";

  const adminLink = $("adminLink");

  if (adminLink) {
    adminLink.hidden = true;

    if (currentUser) {
      const { data: profile } = await db
        .from("profiles")
        .select("role")
        .eq("id", currentUser.id)
        .maybeSingle();

      adminLink.hidden = profile?.role !== "admin";
    }
  }
}

// ===============================
// إضافة المنتجات للسلة
// ===============================

$("productsGrid").addEventListener("click", e => {
  const btn = e.target.closest("[data-add]");

  if (!btn) return;

  const p = products.find(
    x => String(x.id) === btn.dataset.add
  );

  if (!p) return;

  const item = cart.find(
    x => String(x.id) === String(p.id)
  );

  if (item) {
    item.qty++;
  } else {
    cart.push({
      id: p.id,
      name: p.name,
      price: Number(p.price),
      qty: 1
    });
  }

  renderCart();

  btn.textContent = "تمت الإضافة ✓";

  setTimeout(() => {
    btn.textContent = "＋ أضف إلى السلة";
  }, 900);
});

// تعديل الكميات

$("cartItems").addEventListener("click", e => {
  const b = e.target.closest("[data-qty]");

  if (!b) return;

  const item = cart.find(
    x => String(x.id) === b.dataset.qty
  );

  if (!item) return;

  item.qty += Number(b.dataset.delta);

  if (item.qty <= 0) {
    cart = cart.filter(x => x !== item);
  }

  renderCart();
});

// ===============================
// فتح وإغلاق السلة
// ===============================

$("cartBtn").addEventListener("click", openCart);

$("backdrop").addEventListener("click", closeDrawers);

document.querySelectorAll("[data-close]").forEach(b =>
  b.addEventListener("click", closeDrawers)
);

// ===============================
// الحساب
// ===============================

$("accountBtn").addEventListener("click", async () => {
  await refreshUser();
  openAuth();
});

$("toggleAuth").addEventListener("click", () => {
  setAuthMode(
    authMode === "login" ? "signup" : "login"
  );
});

$("authSubmit").addEventListener("click", async () => {
  const email = $("email").value.trim();
  const password = $("password").value;

  $("authMessage").textContent = "جارٍ التنفيذ…";

  let result;

  if (authMode === "login") {
    result = await db.auth.signInWithPassword({
      email,
      password
    });
  } else {
    result = await db.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: $("fullName").value.trim()
        }
      }
    });
  }

  $("authMessage").textContent = result.error
    ? result.error.message
    : (
      authMode === "signup"
        ? "تم إنشاء الحساب. إذا كان تأكيد البريد مفعّلًا، افتح رسالة التأكيد ثم سجّل الدخول."
        : "تم تسجيل الدخول بنجاح."
    );

  if (!result.error) {
    await refreshUser();

    if (authMode === "login") {
      setTimeout(
        () => $("authDialog").close(),
        700
      );
    }
  }
});

// ===============================
// إتمام الطلب
// ===============================

$("checkoutBtn").addEventListener("click", async () => {
  if (!cart.length) return;

  await refreshUser();

  closeDrawers();

  if (!currentUser) {
    openAuth();

    $("authMessage").textContent =
      "سجّل الدخول أولًا لإتمام الطلب.";

    return;
  }

  $("checkoutMessage").textContent = "";

  $("checkoutDialog").showModal();
});

$("placeOrderBtn").addEventListener("click", async () => {
  await refreshUser();

  if (!currentUser) {
    $("checkoutMessage").textContent =
      "يرجى تسجيل الدخول أولًا.";

    return;
  }

  const customerName =
    $("customerName").value.trim();

  const customerPhone =
    $("customerPhone").value.trim();

  const district =
    $("district").value.trim();

  const address =
    $("address").value.trim();

  if (
    !customerName ||
    !customerPhone ||
    !district ||
    !address
  ) {
    $("checkoutMessage").textContent =
      "يرجى تعبئة الحقول المطلوبة.";

    return;
  }

  $("checkoutMessage").textContent =
    "جارٍ إرسال الطلب…";

  const subtotal = cart.reduce(
    (n, x) => n + x.price * x.qty,
    0
  );

  const orderCode =
    "ZS-" + Date.now().toString().slice(-8);

  const { data: order, error } = await db
    .from("orders")
    .insert({
      order_code: orderCode,
      customer_id: currentUser.id,
      customer_name: customerName,
      customer_phone: customerPhone,
      district,
      address,
      note: $("note").value.trim() || null,
      subtotal,
      delivery_fee: 0,
      total: subtotal,
      status: "طلب جديد",
      payment_method: "cash_on_delivery"
    })
    .select("id")
    .single();

  if (error) {
    $("checkoutMessage").textContent =
      "لم يتم حفظ الطلب: " + error.message;

    return;
  }

  const rows = cart.map(x => ({
    order_id: order.id,
    product_id: x.id,
    product_name: x.name,
    unit_price: x.price,
    quantity: x.qty
  }));

  const { error: itemError } = await db
    .from("order_items")
    .insert(rows);

  if (itemError) {
    $("checkoutMessage").textContent =
      "تم إنشاء الطلب لكن تعذّر حفظ تفاصيله: " +
      itemError.message;

    return;
  }

  $("checkoutMessage").textContent =
    `تم استلام طلبك بنجاح. رقم الطلب: ${orderCode}`;

  cart = [];

  renderCart();

  setTimeout(
    () => $("checkoutDialog").close(),
    2200
  );
});

// ===============================
// تشغيل الموقع
// ===============================

$("year").textContent =
  new Date().getFullYear();

setAuthMode("login");

renderCart();

refreshUser();

loadProducts();

loadBanners();
                
