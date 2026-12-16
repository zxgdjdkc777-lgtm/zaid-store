
(() => {
  "use strict";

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

  const say = (id, text, bad = false) => {
    const el = $(id);
    if (!el) return;
    el.textContent = text || "";
    el.style.color = bad ? "#dc2626" : "#15803d";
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
      say("loginMessage", "عنصر ناقص في admin.html: " + id, true);
      return;
    }
  }

  if (
    !window.supabase ||
    !window.SUPABASE_URL ||
    !window.SUPABASE_PUBLISHABLE_KEY
  ) {
    say("loginMessage", "تأكد من تحميل config.js قبل admin.js", true);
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

  // الحقول الإضافية

  function addField(anchorId, id, label) {
    if ($(id)) return;

    const anchor = $(anchorId)?.closest("label");
    if (!anchor) return;

    anchor.insertAdjacentHTML(
      "afterend",
      `<label>${label}
        <input id="${id}" type="number" min="1" step="1">
      </label>`
    );
  }

  addField("pPrice", "pOldPrice", "السعر القديم قبل الخصم (اختياري)");
  addField("editPrice", "editOldPrice", "السعر القديم قبل الخصم (اختياري)");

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

  $("bannerType").addEventListener("change", () => {
    const t = $("bannerType").value;
    $("bannerShowText").checked = t !== "image";
    $("bannerShowPrice").checked = ["offer", "product"].includes(t);
    $("bannerShowButton").checked = ["offer", "product"].includes(t);
  });

  // الحساب والصلاحيات

  async function getUser() {
    const { data, error } = await db.auth.getUser();
    if (error) throw error;
    return data.user || null;
  }

  async function isAdmin(user) {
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

    if (!file.type?.startsWith("image/")) {
      throw new Error("يرجى اختيار ملف صورة.");
    }

    if (file.size > 5 * 1024 * 1024) {
      throw new Error("حجم الصورة يجب ألا يتجاوز 5 ميغابايت.");
    }

    const ext = (file.name.split(".").pop() || "jpg")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "") || "jpg";

    const path =
      `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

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
    const raw = $(id)?.value.trim();
    if (!raw) return null;

    const old = Number(raw);
    const price = Number($(priceId).value);

    if (!Number.isFinite(old) || old <= price || old <= 0) {
      throw new Error("السعر القديم يجب أن يكون أكبر من السعر الحالي.");
    }

    return old;
  }

  // المنتجات

  async function loadProducts() {
    say("productMessage", "جارٍ تحميل المنتجات...");

    const { data, error } = await db
      .from("products")
      .select("id,name,price,old_price,image_url,stock,active,created_at")
      .order("created_at", { ascending: false });

    if (error) throw error;

    products = data || [];

    $("productCount").textContent = fmt(products.length);

    $("productsTable").innerHTML = products.map(p => `
      <tr>
        <td>${esc(p.name)}</td>
        <td>
          ${money(p.price)}
          ${Number(p.old_price) > Number(p.price)
            ? `<br><del>${money(p.old_price)}</del>`
            : ""}
        </td>
        <td>${p.stock ?? "—"}</td>
        <td>${p.active ? "ظاهر" : "مخفي"}</td>
        <td>
          <button type="button" class="small-btn"
            data-edit="${esc(p.id)}">تعديل</button>
          <button type="button" class="small-btn danger"
            data-delete="${esc(p.id)}">حذف</button>
        </td>
      </tr>
    `).join("") || '<tr><td colspan="5">لا توجد منتجات.</td></tr>';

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
    say("productMessage", "");
  }

  $("productForm").addEventListener("submit", async e => {
    e.preventDefault();

    const btn = $("saveProductBtn");
    btn.disabled = true;

    say("productMessage", "جارٍ إضافة المنتج...");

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

      say("productMessage", "تمت إضافة المنتج بنجاح.");

      await loadProducts();

    } catch (error) {
      say("productMessage", error.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  $("productsTable").addEventListener("click", async e => {
    const btn = e.target.closest("button");
    if (!btn) return;

    const id = btn.dataset.edit || btn.dataset.delete;

    const p = products.find(
      x => String(x.id) === String(id)
    );

    if (!p) return;

    if (btn.dataset.edit) {
      $("editId").value = p.id;
      $("editName").value = p.name || "";
      $("editPrice").value = p.price ?? 0;
      $("editOldPrice").value = p.old_price ?? "";
      $("editStock").value = p.stock ?? "";
      $("editImageFile").value = "";
      $("editActive").checked = !!p.active;

      say("editMessage", "");
      $("editDialog").showModal();
      return;
    }

    if (!confirm("حذف المنتج؟ إذا كان مرتبطاً بطلب سابق سيتم إخفاؤه بدلاً من حذفه.")) {
      return;
    }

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

        say("productMessage", "تم إخفاء المنتج للحفاظ على الطلبات السابقة.");

      } else if (error) {
        throw error;
      } else if (!data?.length) {
        throw new Error("لم يتم الحذف. تحقق من صلاحيات قاعدة البيانات.");
      } else {
        say("productMessage", "تم حذف المنتج.");
      }

      await loadProducts();

    } catch (error) {
      say("productMessage", error.message, true);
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

      say("productMessage", "تم تعديل المنتج بنجاح.");

      await loadProducts();

    } catch (error) {
      say("editMessage", error.message, true);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // الإعلانات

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
        <td>
          <button type="button" class="small-btn"
            data-be="${esc(b.id)}">تعديل</button>
          <button type="button" class="small-btn"
            data-bt="${esc(b.id)}">
            ${b.active ? "إخفاء" : "إظهار"}
          </button>
          <button type="button" class="small-btn danger"
            data-bd="${esc(b.id)}">حذف</button>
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

    say("bannerMessage", "جارٍ حفظ الإعلان...");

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

      if (
        !Number.isInteger(row.duration) ||
        row.duration < 2 ||
        row.duration > 30
      ) {
        throw new Error("مدة الإعلان يجب أن تكون بين 2 و30 ثانية.");
      }

      if (!Number.isInteger(row.sort_order) || row.sort_order < 0) {
        throw new Error("ترتيب الإعلان غير صالح.");
      }

      const image = await uploadImage($("bannerImageFile").files[0]);
      if (image) row.image_url = image;

      const old = banners.find(b => String(b.id) === String(id));

      if (
        !row.title &&
        !row.description &&
        !row.product_id &&
        !row.image_url &&
        !old?.image_url
      ) {
        throw new Error("أضف عنواناً أو وصفاً أو صورة أو اختر منتجاً.");
      }

      const result = id
        ? await db.from("store_banners").update(row).eq("id", id)
        : await db.from("store_banners").insert(row);

      if (result.error) throw result.error;

      resetBanner();
      say("bannerMessage", "تم حفظ الإعلان بنجاح.");

      await loadBanners();

    } catch (error) {
      say("bannerMessage", error.message, true);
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
      $("bannerSort").value = b.sort_order ?? 0;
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
        : await db.from("store_banners")
            .update({ active: !b.active }).eq("id", id);

      if (result.error) throw result.error;

      say("bannerMessage", "تم تنفيذ العملية.");
      await loadBanners();

    } catch (error) {
      say("bannerMessage", error.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  $("cancelBannerEdit").addEventListener("click", resetBanner);

  $("refreshBanners").addEventListener("click", () => {
    loadBanners().catch(e => say("bannerMessage", e.message, true));
  });

  // الطلبات

  async function loadOrders() {
    say("orderMessage", "جارٍ تحميل الطلبات...");

    const { data, error } = await db
      .from("orders")
      .select(`
        id,order_code,customer_name,customer_phone,
        district,address,note,subtotal,total,status,created_at,
        order_items(id,product_name,unit_price,quantity)
      `)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) throw error;

    orders = data || [];

    $("ordersTable").innerHTML = orders.map(o => `
      <tr>
        <td>${esc(o.order_code || o.id)}</td>
        <td>${esc(o.customer_name)}</td>
        <td>${esc(o.customer_phone)}</td>
        <td>${money(o.total)}</td>
        <td>${esc(o.status || "طلب جديد")}</td>
        <td>
          <button type="button" class="small-btn"
            data-order="${esc(o.id)}">عرض</button>
        </td>
      </tr>
    `).join("") || '<tr><td colspan="6">لا توجد طلبات.</td></tr>';

    if ($("orderCount")) {
      $("orderCount").textContent = fmt(orders.length);
    }

    say("orderMessage", "");
  }

  $("ordersTable").addEventListener("click", e => {
    const btn = e.target.closest("[data-order]");
    if (!btn) return;

    selectedOrder = orders.find(
      o => String(o.id) === String(btn.dataset.order)
    );

    if (!selectedOrder) return;

    const o = selectedOrder;

    $("orderTitle").textContent = "طلب " + (o.order_code || o.id);
    $("orderStatus").value = o.status || "طلب جديد";

    $("orderDetails").innerHTML = `
      <p><b>الزبون:</b> ${esc(o.customer_name)}</p>
      <p><b>الهاتف:</b> ${esc(o.customer_phone)}</p>
      <p><b>المنطقة:</b> ${esc(o.district)}</p>
      <p><b>العنوان:</b> ${esc(o.address)}</p>
      <p><b>ملاحظة:</b> ${esc(o.note || "لا توجد")}</p>
      <ul>
        ${(o.order_items || []).map(i => `
          <li>${esc(i.product_name)} — ${fmt(i.quantity)} × ${money(i.unit_price)}</li>
        `).join("")}
      </ul>
      <b>الإجمالي: ${money(o.total)}</b>
    `;

    say("orderDetailMessage", "");
    $("orderDialog").showModal();
  });

  $("saveOrderStatus").addEventListener("click", async () => {
    if (!selectedOrder) return;

    const btn = $("saveOrderStatus");
    btn.disabled = true;

    say("orderDetailMessage", "جارٍ حفظ الحالة...");

    try {
      const status = $("orderStatus").value;

      const { error } = await db
        .from("orders")
        .update({ status })
        .eq("id", selectedOrder.id);

      if (error) throw error;

      selectedOrder.status = status;

      say("orderDetailMessage", "تم تحديث حالة الطلب.");

      await loadOrders();

    } catch (error) {
      say("orderDetailMessage", error.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  $("closeOrderDialog").addEventListener("click", () => {
    $("orderDialog").close();
  });

  // أزرار التحديث

  if ($("refreshProducts")) {
    $("refreshProducts").addEventListener("click", () => {
      loadProducts().catch(e => say("productMessage", e.message, true));
    });
  }

  if ($("refreshOrders")) {
    $("refreshOrders").addEventListener("click", () => {
      loadOrders().catch(e => say("orderMessage", e.message, true));
    });
  }

  // تسجيل الدخول

  $("loginBtn").addEventListener("click", async () => {
    if (busy) return;

    busy = true;
    $("loginBtn").disabled = true;

    say("loginMessage", "جارٍ تسجيل الدخول...");

    try {
      const email = $("adminEmail").value.trim();
      const password = $("adminPassword").value;

      if (!email || !password) {
        throw new Error("أدخل البريد الإلكتروني وكلمة المرور.");
      }

      const { data, error } = await db.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      if (!(await isAdmin(data.user))) {
        say(
          "loginMessa
