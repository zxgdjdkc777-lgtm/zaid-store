(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  const money = n =>
    new Intl.NumberFormat("ar-SY").format(Number(n || 0)) + " ل.س";

  const fmt = n =>
    new Intl.NumberFormat("ar-SY").format(Number(n || 0));

  const esc = s => String(s ?? "").replace(
    /[&<>"']/g,
    c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c])
  );

  const msg = (id, text, error = false) => {
    if ($(id)) {
      $(id).textContent = text;
      $(id).style.color = error ? "#dc2626" : "#15803d";
    }
  };

  // التأكد من وجود عناصر صفحة الإدارة
  const required = [
    "loginPanel", "dashboard", "loginBtn",
    "logoutBtn", "adminEmail", "adminPassword",
    "loginMessage", "productForm", "productsTable",
    "productMessage", "saveProductBtn",
    "pName", "pPrice", "pStock", "pImageFile",
    "pActive", "productCount", "ordersTable",
    "orderMessage", "bannerForm", "bannerId",
    "bannerTitle", "bannerDescription",
    "bannerProduct", "bannerImageFile",
    "bannerDuration", "bannerSort", "bannerActive",
    "saveBannerBtn", "bannerMessage",
    "bannersTable", "bannerCount",
    "refreshBanners", "cancelBannerEdit",
    "orderDialog", "orderTitle", "orderDetails",
    "orderStatus", "saveOrderStatus",
    "orderDetailMessage", "closeOrderDialog",
    "editDialog", "editForm", "editId",
    "editName", "editPrice", "editStock",
    "editImageFile", "editActive", "editMessage"
  ];

  for (const id of required) {
    if (!$(id)) {
      msg(
        "loginMessage",
        "عنصر ناقص في admin.html: " + id,
        true
      );
      return;
    }
  }

  // الاتصال بقاعدة البيانات
  if (
    !window.supabase ||
    !window.SUPABASE_URL ||
    !window.SUPABASE_PUBLISHABLE_KEY
  ) {
    msg(
      "loginMessage",
      "خطأ في الاتصال. تأكد من ملف config.js",
      true
    );
    return;
  }

  const db = window.supabase.createClient(
    window.SUPABASE_URL,
    window.SUPABASE_PUBLISHABLE_KEY
  );

  let products = [];
  let orders = [];
  let banners = [];
  let selectedOrder = null;
  let loginBusy = false;

  // إضافة حقل السعر القديم
  function addOldPrice(id, label) {
    if ($(id)) return;

    $("pPrice").closest("label").insertAdjacentHTML(
      "afterend",
      `<label>${label}
        <input id="${id}" type="number" min="1" step="1">
      </label>`
    );
  }

  addOldPrice(
    "pOldPrice",
    "السعر القديم قبل الخصم (اختياري)"
  );

  if (!$("editOldPrice")) {
    $("editPrice").closest("label").insertAdjacentHTML(
      "afterend",
      `<label>السعر القديم قبل الخصم (اختياري)
        <input id="editOldPrice" type="number" min="1" step="1">
      </label>`
    );
  }

  // أنواع الإعلانات
  if (!$("bannerType")) {
    $("bannerTitle").closest("label").insertAdjacentHTML(
      "beforebegin",
      `<label class="wide">نوع الإعلان
        <select id="bannerType">
          <option value="general">إعلان عام</option>
          <option value="offer">عرض وتخفيض</option>
          <option value="gift">هدية</option>
          <option value="occasion">مناسبة</option>
          <option value="product">منتج</option>
          <option value="image">صورة فقط</option>
        </select>
      </label>`
    );
  }

  for (const [id, label, checked] of [
    ["bannerShowText", "إظهار الكتابة", true],
    ["bannerShowPrice", "إظهار السعر", false],
    ["bannerShowButton", "إظهار زر التسوق", false]
  ]) {
    if (!$(id)) {
      $("bannerActive").closest("label").insertAdjacentHTML(
        "beforebegin",
        `<label class="check-label">
          <input type="checkbox" id="${id}" ${checked ? "checked" : ""}>
          ${label}
        </label>`
      );
    }
  }

  $("bannerTitle").required = false;

  // التحقق من الحساب وصلاحية المدير
  async function getUser() {
    const { data, error } = await db.auth.getUser();
    if (error) throw error;
    return data.user || null;
  }

  async function isAdmin() {
    const user = await getUser();
    if (!user) return false;

    const { data, error } = await db
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (error) throw error;

    return data?.role === "admin";
  }

  // رفع الصور
  async function uploadImage(file) {
    if (!file) return null;

    if (!file.type.startsWith("image/")) {
      throw new Error("يرجى اختيار صورة.");
    }

    if (file.size > 5 * 1024 * 1024) {
      throw new Error("حجم الصورة أكبر من 5 ميغابايت.");
    }

    const ext = (file.name.split(".").pop() || "jpg")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "") || "jpg";

    const path =
      Date.now() + "-" + crypto.randomUUID() + "." + ext;

    const { error } = await db.storage
      .from("product-images")
      .upload(path, file, {
        upsert: false,
        contentType: file.type
      });

    if (error) throw error;

    return db.storage
      .from("product-images")
      .getPublicUrl(path).data.publicUrl;
  }

  // تسجيل دخول المدير
  $("loginBtn").addEventListener("click", async () => {
    if (loginBusy) return;

    loginBusy = true;
    $("loginBtn").disabled = true;

    msg("loginMessage", "جارٍ تسجيل الدخول...");

    try {
      const email = $("adminEmail").value.trim();
      const password = $("adminPassword").value;

      if (!email || !password) {
        throw new Error("أدخل البريد الإلكتروني وكلمة المرور.");
      }

      const { error } = await db.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      await showSession();

    } catch (error) {
      msg("loginMessage", error.message, true);
    } finally {
      loginBusy = false;
      $("loginBtn").disabled = false;
    }
  });

  // عرض لوحة الإدارة
  async function showSession() {
    try {
      const ok = await isAdmin();

      $("loginPanel").hidden = ok;
      $("dashboard").hidden = !ok;
      $("logoutBtn").hidden = !ok;

      if (ok) {
        msg("loginMessage", "");
        await loadProducts();
        await Promise.all([
          loadOrders(),
          loadBanners()
        ]);
      } else {
        const user = await getUser();

        if (user) {
          msg(
            "loginMessage",
            "الحساب لا يملك صلاحية المدير.",
            true
          );
        }
      }

    } catch (error) {
      $("dashboard").hidden = true;
      $("loginPanel").hidden = false;
      msg("loginMessage", error.message, true);
    }
  }

  // تسجيل الخروج
  $("logoutBtn").addEventListener("click", async () => {
    const { error } = await db.auth.signOut();

    if (error) {
      alert(error.message);
      return;
    }

    $("dashboard").hidden = true;
    $("loginPanel").hidden = false;
    $("logoutBtn").hidden = true;
  });
            
