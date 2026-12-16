(() => {
  "use strict";

  // =====================================
  // 1. الإعدادات العامة
  // =====================================

  const $ = id => document.getElementById(id);

  const money = n =>
    new Intl.NumberFormat("ar-SY").format(Number(n || 0)) + " ل.س";

  const fmt = n =>
    new Intl.NumberFormat("ar-SY").format(Number(n || 0));

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);

  const message = (id, text, error = false) => {
    if (!$ (id)) return;
    $(id).textContent = text;
    $(id).style.color = error ? "#dc2626" : "#15803d";
  };

  const required = [
    "loginPanel", "dashboard", "loginBtn", "logoutBtn",
    "adminEmail", "adminPassword", "loginMessage",
    "productForm", "productsTable", "productMessage",
    "saveProductBtn", "pName", "pPrice", "pStock",
    "pImageFile", "pActive", "productCount",
    "ordersTable", "orderMessage",
    "bannerForm", "bannerId", "bannerTitle",
    "bannerDescription", "bannerProduct",
    "bannerImageFile", "bannerDuration", "bannerSort",
    "bannerActive", "saveBannerBtn", "bannerMessage",
    "bannersTable", "bannerCount", "refreshBanners",
    "cancelBannerEdit", "orderDialog", "orderTitle",
    "orderDetails", "orderStatus", "saveOrderStatus",
    "orderDetailMessage", "closeOrderDialog",
    "editDialog", "editForm", "editId", "editName",
    "editPrice", "editStock", "editImageFile",
    "editActive", "editMessage"
  ];

  for (const id of required) {
    if (!$(id)) {
      message("loginMessage", "عنصر ناقص في صفحة الإدارة: " + id, true);
      return;
    }
  }

  if (
    !window.supabase ||
    !window.SUPABASE_URL ||
    !window.SUPABASE_PUBLISHABLE_KEY
  ) {
    message("loginMessage", "تعذر الاتصال. تحقق من config.js", true);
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
  let busy = false;

  // =====================================
  // 2. الحقول الإضافية
  // =====================================

  function addOldPrice(inputId, priceId) {
    if ($(inputId)) return;

    $(priceId).closest("label").insertAdjacentHTML(
      "afterend",
      `<label>السعر القديم قبل الخصم (اختياري)
        <input id="${inputId}" type="number" min="1" step="1">
        <small id="${inputId}Hint"></small>
      </label>`
    );

    $(inputId).addEventListener("input", update);
    $(priceId).addEventListener("input", update);

    function update() {
      const old = Number($(inputId).value);
      const price = Number($(priceId).value);

      $(inputId + "Hint").textContent =
        $(inputId).value && old > price && price > 0
          ? "نسبة الخصم " + Math.round((1 - price / old) * 100) + "%"
          : "";
    }
  }

  addOldPrice("pOldPrice", "pPrice");
  addOldPrice("editOldPrice", "editPrice");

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
    if (!$ (id)) {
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

  $("bannerType").addEventListener("change", () => {
    const type = $("bannerType").value;
    $("bannerShowText").checked = type !== "image";
    $("bannerShowPrice").checked = ["offer", "product"].includes(type);
    $("bannerShowButton").checked = ["offer", "product"].includes(type);
  });

  // =====================================
  // 3. تسجيل الدخول وصلاحيات المدير
  // =====================================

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

  async function showSession() {
    try {
      const ok = await isAdmin();

      $("loginPanel").hidden = ok;
      $("dashboard").hidden = !ok;
      $("logoutBtn").hidden = !ok;

      if (!ok) {
        const user = await getUser();

        if (user) {
          message(
            "loginMessage",
            "الحساب لا يملك صلاحية المدير. تحقق من role في profiles.",
            true
          );
        }

        return;
      }

      message("loginMessage", "");

      await loadProducts();

      await Promise.all([
        loadOrders(),
        loadBanners(),
        loadStats(),
        loadCustomerPoints()
      ]);

    } catch (error) {
      $("dashboard").hidden = true;
      $("loginPanel").hidden = false;
      $("logoutBtn").hidden = true;
      message("loginMessage", error.message, true);
    }
  }

  $("loginBtn").addEventListener("click", async () => {
    if (busy) return;

    busy = true;
    $("loginBtn").disabled = true;
    message("loginMessage", "جارٍ تسجيل الدخول...");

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
      message("loginMessage", error.message, true);
    } finally {
      busy = false;
      $("loginBtn").disabled = false;
    }
  });

  $("adminPassword").addEventListener("keydown", e => {
    if (e.key === "Enter") $("loginBtn").click();
  });

  $("logoutBtn").addEventListener("click", async () => {
    const { error } = await db.auth.signOut();

    if (error) {
      message("loginMessage", error.message, true);
      return;
    }

    $("dashboard").hidden = true;
    $("loginPanel").hidden = false;
    $("logoutBtn").hidden = true;
    message("loginMessage", "تم تسجيل الخروج.");
  });

  // =====================================
  // 4. رفع الصور
  // =====================================

  async function uploadImage(file) {
    if (!file) return null;

    if (!file.type.startsWith("image/")) {
      throw new Error("يرجى اختيار صورة صحيحة.");
    }

    if (file.size > 5 * 1024 * 1024) {
      throw new Error("حجم الصورة يجب ألا يتجاوز 5 ميغابايت.");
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

  function oldPrice(id, priceId) {
    const raw = $(id).value.trim();
    if (!raw) return null;

    const old = Number(raw);
    const price = Number($(priceId).value);

    if (!Number.isFinite(old) || old <= price || old <= 0) {
      throw new Error("السعر القديم يجب أن يكون أكبر من السعر الحالي.");
    }

    return old;
  }

  // =====================================
  // 5. إدارة المنتجات
  // =====================================

  async function loadProducts() {
    message("productMessage", "جارٍ تحميل المنتجات...");

    const { data, error } = await db
      .from("products")
      .select("id,name,price,old_price,image_url,stock,active,created_at")
      .order("created_at", { ascending: false });

    if (error) throw error;

    products = data || [];

    $("productCount").textContent = fmt(products.length);

    $("productsTable").innerHTML = products.map(p => {
      const discount =
        Number(p.old_price) > Number(p.price) &&
        Number(p.old_price) > 0;

      return `
        <tr>
          <td>${esc(p.name)}</td>
          <td>
            ${money(p.price)}
            ${discount ? `
              <br><del>${money(p.old_price)}</del>
              <b style="color:#15803d">
                خصم ${Math.round((1 - p.price / p.old_price) * 100)}%
              </b>
            ` : ""}
          </td>
          <td>${p.stock ?? "—"}</td>
          <td>${p.active ? "ظاهر" : "مخفي"}</td>
          <td class="action-cell">
            <button class="small-btn" data-edit="${esc(p.id)}">تعديل</button>
            <button class="small-btn danger" data-delete="${esc(p.id)}">حذف</button>
          </td>
        </tr>
      `;
    }).join("") || '<tr><td colspan="5">لا توجد منتجات.</td></tr>';

    const select = $("bannerProduct");
    const previous = select.value;

    select.innerHTML =
      '<option value="">إعلان مستقل بدون منتج</option>' +
      products.map(p => `
        <option value="${esc(p.id)}">
          ${esc(p.name)} — ${money(p.price)}
        </option>
      `).join("");

    select.value = previous;

    renderBanners();
  }

  $("productForm").addEventListener("submit", async e => {
    e.preventDefault();

    const btn = $("saveProductBtn");
    btn.disabled = true;

    message("productMessage", "جارٍ إضافة المنتج...");

    try {
      const name = $("pName").value.trim();
      const price = Number($("pPrice").value);

      if (!name || !Number.isFinite(price) || price < 0) {
        throw new Error("تحقق من اسم المنتج والسعر.");
      }

      const row = {
        name,
        price,
        old_price: oldPrice("pOldPrice", "pPrice"),
        stock: $("pStock").value === ""
          ? null : Number($("pStock").value),
        active: $("pActive").checked
      };

      const image = await uploadImage($("pImageFile").files[0]);
      if (image) row.image_url = image;

      const { error } = await db.from("products").insert(row);
      if (error) throw error;

      $("productForm").reset();
      $("pActive").checked = true;
      $("pStock").value = 0;

      message("productMessage", "تمت إضافة المنتج بنجاح.");

      await loadProducts();

    } catch (error) {
      message("productMessage", error.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  $("productsTable").addEventListener("click", async e => {
    const btn = e.target.closest("button");
    if (!btn) return;

    const p = products.find(x =>
      String(x.id) === String(btn.dataset.edit || btn.dataset.delete)
    );

    if (!p) return;

    if (btn.dataset.edit) {
      $("editId").value = p.id;
      $("editName").value = p.name;
      $("editPrice").value = p.price;
      $("editOldPrice").value = p.old_price ?? "";
      $("editStock").value = p.stock ?? "";
      $("editImageFile").value = "";
      $("editActive").checked = !!p.active;
      message("editMessage", "");
      $("editDialog").showModal();
      return;
    }

    if (!confirm("هل تريد حذف المنتج؟ إذا كان مرتبطاً بطلب قديم سيتم إخفاؤه بدلاً من حذفه.")) return;

    btn.disabled = true;

    try {
      const { data, error } = await db
        .from("products")
        .delete()
        .eq("id", p.id)
        .select("id");

      if (error?.code === "23503") {
        const result = await db
          .from("products")
          .update({ active: false })
          .eq("id", p.id);

        if (result.error) throw result.error;

        message("productMessage", "تم إخفاء المنتج للحفاظ على الطلبات القديمة.");

      } else if (error) {
        throw error;
      } else if (!data?.length) {
        throw new Error("لم يتم الحذف. تحقق من صلاحيات قاعدة البيانات.");
      } else {
        message("productMessage", "تم حذف المنتج.");
      }

      await loadProducts();
      await loadBanners();

    } catch (error) {
      message("productMessage", error.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  $("editForm").addEventListener("submit", async e => {
    e.preventDefault();

    const btn = $("updateProductBtn");
    if (btn) btn.disabled = true;

    try {
      const row = {
        name: $("editName").value.trim(),
        price: Number($("editPrice").value),
        old_price: oldPrice("editOldPrice", "editPrice"),
        stock: $("editStock").value === ""
          ? null : Number($("editStock").value),
        active: $("editActive").checked
      };

      if (!row.name || !Number.isFinite(row.price) || row.price < 0) {
        throw new Error("تحقق من الاسم والسعر.");
      }

      const image = await uploadImage($("editImageFile").files[0]);
      if (image) row.image_url = image;

      const { error } = await db
        .from("products")
        .update(row)
        .eq("id", $("editId").value);

      if (error) throw error;

      $("editDialog").close();
      message("productMessage", "تم تعديل المنتج بنجاح.");

      await loadProducts();

    } catch (error) {
      message("editMessage", error.message, true);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // =====================================
  // 6. إدارة الإعلانات
  // =====================================

  async function loadBanners() {
    const { data, error } = await db
      .from("store_banners")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) throw error;

    banners = data || [];
    renderBanners();
  }

  function renderBanners() {
    $("bannerCount").textContent = fmt(banners.length);

    $("bannersTable").innerHTML = banners.map(b => `
      <tr>
        <td>${esc(b.title || "إعلان بدون عنوان")}</td>
        <td>${esc(products.find(p =>
          String(p.id) === String(b.product_id)
        )?.name || "إعلان مستقل")}</td>
        <td>${fmt(b.duration)} ثانية</td>
        <td>${fmt(b.sort_order)}</td>
        <td>${b.active ? "ظاهر" : "مخفي"}</td>
        <td class="action-cell">
          <button class="small-btn" data-be="${esc(b.id)}">تعديل</button>
          <button class="small-btn" data-bt="${esc(b.id)}">
            ${b.active ? "إخفاء" : "إظهار"}
          </button>
          <button class="small-btn danger" data-bd="${esc(b.id)}">حذف</button>
        </td>
      </tr>
    `).join("") || '<tr><td colspan="6">لا توجد إعلانات.</td></tr>';
  }

  function resetBanner() {
    $("bannerForm").reset();
    $("bannerId").value = "";
    $("bannerDuration").value = 4;
    $("bannerSort").value = 0;
    $("bannerActive").checked = true;
    $("bannerType").value = "general";
    $("bannerShowText").checked = true;
    $("bannerShowPrice").checked = false;
    $("bannerShowButton").checked = false;
    $("saveBannerBtn").textContent = "حفظ الإعلان";
    $("cancelBannerEdit").hidden = true;
  }

  $("bannerForm").addEventListener("submit", async e => {
    e.preventDefault();

    const btn = $("saveBannerBtn");
    btn.disabled = true;

    message("bannerMessage", "جارٍ حفظ الإعلان...");

    try {
      const id = $("bannerId").value;

      const row = {
        title: $("bannerTitle").value.trim() || null,
        description: $("bannerDescription").value.trim(),
        product_id: $("bannerProduct").value || null,
        banner_type: $("bannerType").value,
        show_text: $("bannerShowText").checked,
        show_price: $("bannerShowPrice").checked,
        show_button: $("bannerShowButton").checked,
        duration: Number($("bannerDuration").value),
        sort_order: Number($("bannerSort").value),
        active: $("bannerActive").checked
      };

      if (!Number.isInteger(row.duration) ||
          row.duration < 2 || row.duration > 30) {
        throw new Error("مدة الإعلان يجب أن تكون بين 2 و30 ثانية.");
      }

      if (!Number.isInteger(row.sort_order) || row.sort_order < 0) {
        throw new Error("ترتيب الإعلان غير صالح.");
      }

      const image = await uploadImage($("bannerImageFile").files[0]);
      if (image) row.image_url = image;

      const old = banners.find(b => String(b.id) === String(id));

      if (!row.title && !row.description &&
          !row.product_id && !row.image_url && !old?.image_url) {
        throw new Error("أضف عنواناً أو وصفاً أو صورة أو منتجاً.");
      }

      const result = id
        ? await db.from("store_banners").update(row).eq("id", id)
        : await db.from("store_banners").insert(row);

      if (result.error) throw result.error;

      resetBanner();
      message("bannerMessage", "تم حفظ الإعلان بنجاح.");

      await loadBanners();

    } catch (error) {
      message("bannerMessage", error.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  $("bannersTable").addEventListener("click", async e => {
    const btn = e.target.closest("button");
    if (!btn) return;

    const d = btn.dataset;
    const id = d.be || d.bt || d.bd;
    const b = banners.find(x => String(x.id) === String(id));

    if (!b) return;

    if (d.be) {
      $("bannerId").value = b.id;
      $("bannerTitle").value = b.title || "";
      $("bannerDescription").value = b.description || "";
      $("bannerProduct").value = b.product_id || "";
      $("bannerType").value = b.banner_type || "general";
      $("bannerShowText").checked = b.show_text !== false;
      $("bannerShowPrice").checked = b.show_price === true;
      $("bannerShowButton").checked = b.show_button === true;
      $("bannerDuration").value = b.duration || 4;
      $("bannerSort").value = b.sort_order || 0;
      $("bannerActive").checked = !!b.active;
      $("bannerImageFile").value = "";
      $("saveBannerBtn").textContent = "حفظ التعديلات";
      $("cancelBannerEdit").hidden = false;
      $("bannerForm").scrollIntoView({ behavior: "smooth" });
      return;
    }

    if (d.bd && !confirm("هل تريد حذف الإعلان؟")) return;

    btn.disabled = true;

    try {
      const result = d.bd
        ? await db.from("store_banners").delete().eq("id", id)
        : await db.from("store_banners").update({
            active: !b.active
          }).eq("id", id);

      if (result.error) throw result.error;

      message("bannerMessage", "تم تنفيذ العملية.");
      await loadBanners();

    } catch (error) {
      message("bannerMessage", error.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  $("cancelBannerEdit").addEventListener("click", resetBanner);

  $("refreshBanners").addEventListener("click", () => {
    loadBanners().catch(e => message("bannerMessage", e.message, true));
  });

  // =====================================
  // 7. إدارة الطلبات
  // =====================================

  async function loadOrders() {
    message("orderMessage", "جارٍ تحميل الطلبات...");

    const { data, error } = await db
      .from("orders")
      .select(`
        id,order_code,customer_name,customer_phone,
        district,address,note,subtotal,total,status,
        created_at,
        order_items(id,product_name,unit_price,quantity)
      `)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) throw error;

    orders = data || [];

    $("ordersTable").innerHTML = orders.map(o => `
      <tr>
        <td>${esc(o.order_code || o.id)}</td>
        <td>${esc(o.customer
