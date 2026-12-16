(() => {
  "use strict";

  // Zaid Store - Admin dashboard
  // Supabase JS v2 + config.js + admin.html
  const $ = (id) => document.getElementById(id);
  const money = (n) => new Intl.NumberFormat("ar-SY").format(Number(n || 0)) + " ل.س";
  const fmt = (n) => new Intl.NumberFormat("ar-SY").format(Number(n || 0));
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
  const say = (id, text, error = false) => {
    const el = $(id);
    if (!el) return;
    el.textContent = text || "";
    el.style.color = error ? "#dc2626" : "#15803d";
  };
  const errorText = (e) => e?.message || String(e || "حدث خطأ غير معروف.");

  const required = [
    "loginPanel", "dashboard", "loginBtn", "logoutBtn", "adminEmail",
    "adminPassword", "loginMessage", "productForm", "productsTable",
    "productMessage", "saveProductBtn", "pName", "pPrice", "pStock",
    "pImageFile", "pActive", "productCount", "ordersTable", "orderMessage",
    "bannerForm", "bannerId", "bannerTitle", "bannerDescription",
    "bannerProduct", "bannerImageFile", "bannerDuration", "bannerSort",
    "bannerActive", "saveBannerBtn", "bannerMessage", "bannersTable",
    "bannerCount", "refreshBanners", "cancelBannerEdit", "orderDialog",
    "orderTitle", "orderDetails", "orderStatus", "saveOrderStatus",
    "orderDetailMessage", "closeOrderDialog", "editDialog", "editForm",
    "editId", "editName", "editPrice", "editStock", "editImageFile",
    "editActive", "editMessage"
  ];

  for (const id of required) {
    if (!$(id)) {
      say("loginMessage", "عنصر ناقص في admin.html: " + id, true);
      return;
    }
  }

  if (!window.supabase || !window.SUPABASE_URL ||
      !window.SUPABASE_PUBLISHABLE_KEY) {
    say("loginMessage",
      "إعداد Supabase غير جاهز. تحقق من config.js.", true);
    return;
  }

  let db;
  try {
    db = window.supabase.createClient(
      window.SUPABASE_URL,
      window.SUPABASE_PUBLISHABLE_KEY
    );
  } catch (e) {
    say("loginMessage", "تعذر تشغيل Supabase: " + errorText(e), true);
    return;
  }

  function setLoginView(isAdmin) {
    $("loginPanel").hidden = !!isAdmin;
    $("dashboard").hidden = !isAdmin;
    $("logoutBtn").hidden = !isAdmin;
  }

  setLoginView(false);
  say("loginMessage", "تم تحميل لوحة الإدارة. أدخل بيانات المدير.");

  let products = [];
  let orders = [];
  let banners = [];
  let selectedOrder = null;
  let busy = false;
  let hasOldPrice = true;
  let hasStock = true;
  let hasBannerExtras = true;

  function addOptionalFields() {
    const addOld = (inputId, priceId) => {
      if ($(inputId)) return;
      const anchor = $(priceId)?.closest("label");
      if (!anchor) return;

      anchor.insertAdjacentHTML("afterend",
        `<label>السعر القديم قبل الخصم (اختياري)
        <input id="${inputId}" type="number" min="1" step="1">
        <small id="${inputId}Hint"></small></label>`);

      const update = () => {
        const raw = $(inputId).value;
        const old = Number(raw);
        const price = Number($(priceId).value);
        $(inputId + "Hint").textContent =
          raw && old > price && price > 0
            ? "نسبة الخصم " +
              Math.round((1 - price / old) * 100) + "%"
            : "";
      };

      $(inputId).addEventListener("input", update);
      $(priceId).addEventListener("input", update);
    };

    addOld("pOldPrice", "pPrice");
    addOld("editOldPrice", "editPrice");

    if (!$("bannerType")) {
      const anchor = $("bannerTitle")?.closest("label");
      anchor?.insertAdjacentHTML("beforebegin",
        `<label class="wide">نوع الإعلان
        <select id="bannerType">
          <option value="general">إعلان عام</option>
          <option value="offer">عرض وتخفيض</option>
          <option value="gift">هدية</option>
          <option value="occasion">مناسبة</option>
          <option value="product">منتج</option>
          <option value="image">صورة فقط</option>
        </select></label>`);
    }

    for (const [id, label, checked] of [
      ["bannerShowText", "إظهار الكتابة", true],
      ["bannerShowPrice", "إظهار السعر", false],
      ["bannerShowButton", "إظهار زر التسوق", false]
    ]) {
      if (!$(id)) {
        $("bannerActive")?.closest("label")?.insertAdjacentHTML(
          "beforebegin",
          `<label class="check-label">
          <input type="checkbox" id="${id}" ${checked ? "checked" : ""}>
          ${label}</label>`
        );
      }
    }

    if ($("bannerTitle")) $("bannerTitle").required = false;
  }

  addOptionalFields();

  async function getUser() {
    const { data, error } = await db.auth.getUser();
    if (error) throw error;
    return data.user || null;
  }

  async function checkAdmin(user) {
    if (!user) return false;
    const { data, error } = await db.from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (error) {
      throw new Error("تعذر التحقق من صلاحية المدير: " + error.message);
    }
    return data?.role === "admin";
  }

  async function uploadImage(file) {
    if (!file) return null;
    if (!file.type?.startsWith("image/"))
      throw new Error("يرجى اختيار ملف صورة صحيح.");
    if (file.size > 5 * 1024 * 1024)
      throw new Error("حجم الصورة يجب ألا يتجاوز 5 ميغابايت.");

    const ext = (file.name.split(".").pop() || "jpg")
      .toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";

    const unique = window.crypto?.randomUUID
      ? window.crypto.randomUUID()
      : String(Date.now()) + Math.random().toString(16).slice(2);

    const path = Date.now() + "-" + unique + "." + ext;

    const { error } = await db.storage.from("product-images")
      .upload(path, file, {
        upsert: false,
        contentType: file.type
      });

    if (error) throw error;

    return db.storage.from("product-images")
      .getPublicUrl(path).data.publicUrl;
  }

  function readOldPrice(inputId, priceId) {
    const raw = $(inputId)?.value?.trim() || "";
    if (!raw) return null;

    const old = Number(raw);
    const price = Number($(priceId).value);

    if (!Number.isFinite(old) || old <= price || old <= 0)
      throw new Error("السعر القديم يجب أن يكون أكبر من السعر الحالي.");

    return old;
  }

  async function loadProducts() {
    say("productMessage", "جارٍ تحميل المنتجات...");

    let result = await db.from("products")
      .select("id,name,price,old_price,image_url,stock,active,created_at")
      .order("created_at", { ascending: false });

    if (result.error) {
      result = await db.from("products")
        .select("id,name,price,image_url,active")
        .order("id", { ascending: false });

      if (result.error) throw result.error;
      hasOldPrice = false;
      hasStock = false;
    } else {
      hasOldPrice = true;
      hasStock = true;
    }

    products = result.data || [];
    $("productCount").textContent = fmt(products.length);

    $("productsTable").innerHTML = products.map((p) => {
      const discounted = Number(p.old_price) > Number(p.price);
      return `<tr>
        <td>${esc(p.name)}</td>
        <td>${money(p.price)}
        ${discounted
          ? `<br><del>${money(p.old_price)}</del>
             <br><b style="color:#15803d">خصم ${
               Math.round((1 - Number(p.price) /
               Number(p.old_price)) * 100)
             }%</b>`
          : ""}
        </td>
        <td>${p.stock ?? "—"}</td>
        <td>${p.active ? "ظاهر" : "مخفي"}</td>
        <td class="action-cell">
          <button type="button" class="small-btn"
            data-edit="${esc(p.id)}">تعديل</button>
          <button type="button" class="small-btn danger"
            data-delete="${esc(p.id)}">حذف</button>
        </td>
      </tr>`;
    }).join("") || '<tr><td colspan="5">لا توجد منتجات.</td></tr>';

    const select = $("bannerProduct");
    const previous = select.value;

    select.innerHTML =
      '<option value="">إعلان مستقل بدون منتج</option>' +
      products.map((p) =>
        `<option value="${esc(p.id)}">${esc(p.name)} — ${money(p.price)}</option>`
      ).join("");

    select.value = previous;
    renderBanners();
    say("productMessage", "تم تحميل " + fmt(products.length) + " منتج.");
  }

  async function loadBanners() {
    const { data, error } = await db.from("store_banners")
      .select("*")
      .order("sort_order", { ascending: true });

    if (error) throw error;
    banners = data || [];
    hasBannerExtras = !banners.length ||
      ("banner_type" in banners[0]);

    renderBanners();
  }

  function renderBanners() {
    $("bannerCount").textContent = fmt(banners.length);

    $("bannersTable").innerHTML = banners.map((b) => {
      const product = products.find(
        (p) => String(p.id) === String(b.product_id)
      );

      return `<tr>
        <td>${esc(b.title || "إعلان بدون عنوان")}</td>
        <td>${esc(product?.name || "إعلان مستقل")}</td>
        <td>${fmt(b.duration || 4)} ثانية</td>
        <td>${fmt(b.sort_order || 0)}</td>
        <td>${b.active ? "ظاهر" : "مخفي"}</td>
        <td class="action-cell">
          <button type="button" class="small-btn"
            data-be="${esc(b.id)}">تعديل</button>
          <button type="button" class="small-btn"
            data-bt="${esc(b.id)}">${b.active ? "إخفاء" : "إظهار"}</button>
          <button type="button" class="small-btn danger"
            data-bd="${esc(b.id)}">حذف</button>
        </td>
      </tr>`;
    }).join("") || '<tr><td colspan="6">لا توجد إعلانات.</td></tr>';
  }

  function resetBanner() {
    $("bannerForm").reset();
    $("bannerId").value = "";
    $("bannerDuration").value = 4;
    $("bannerSort").value = 0;
    $("bannerActive").checked = true;

    if ($("bannerType")) $("bannerType").value = "general";
    if ($("bannerShowText")) $("bannerShowText").checked = true;
    if ($("bannerShowPrice")) $("bannerShowPrice").checked = false;
    if ($("bannerShowButton")) $("bannerShowButton").checked = false;

    $("saveBannerBtn").textContent = "حفظ الإعلان";
    $("cancelBannerEdit").hidden = true;
        }  async function loadOrders() {
    say("orderMessage", "جارٍ تحميل الطلبات...");

    let result = await db.from("orders").select(
      "id,order_code,customer_name,customer_phone,district,address,note,subtotal,total,status,created_at,order_items(id,product_name,unit_price,quantity)"
    ).order("created_at", { ascending: false }).limit(100);

    if (result.error) {
      result = await db.from("orders").select(
        "id,order_code,customer_name,customer_phone,district,address,note,subtotal,total,status,created_at"
      ).order("created_at", { ascending: false }).limit(100);

      if (result.error) throw result.error;
    }

    orders = result.data || [];

    $("ordersTable").innerHTML = orders.map((o) => `
      <tr>
        <td>${esc(o.order_code || o.id)}</td>
        <td>${esc(o.customer_name || "—")}</td>
        <td>${esc(o.customer_phone || "—")}</td>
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

    say("orderMessage", "تم تحميل " + fmt(orders.length) + " طلب.");
  }

  async function loadStats() {
    if (!$("statsPanel")) {
      const section = document.createElement("section");
      section.id = "statsPanel";
      section.className = "admin-panel";

      section.innerHTML = `
        <div class="admin-section-head">
          <h2>إحصائيات المتجر</h2>
          <button type="button" class="outline-btn" id="refreshStats">
            تحديث
          </button>
        </div>
        <p>إجمالي الطلبات: <b id="statTotal">—</b></p>
        <p>الطلبات المسلّمة: <b id="statDelivered">—</b></p>
        <p>قيمة الطلبات المسلّمة: <b id="statSales">—</b></p>
        <p id="statsMessage" class="muted"></p>
      `;

      document.querySelector(".admin-welcome")?.after(section);
      $("refreshStats").addEventListener("click", () => loadStats());
    }

    try {
      const { data, error } = await db.from("orders")
        .select("id,status,total");

      if (error) throw error;

      const rows = data || [];
      const delivered = rows.filter(
        (o) => o.status === "تم التسليم"
      );

      $("statTotal").textContent = fmt(rows.length);
      $("statDelivered").textContent = fmt(delivered.length);
      $("statSales").textContent = money(
        delivered.reduce(
          (sum, o) => sum + Number(o.total || 0), 0
        )
      );

      say("statsMessage", "");
    } catch (e) {
      say("statsMessage", errorText(e), true);
    }
  }

  async function showSession() {
    try {
      const user = await getUser();
      const admin = await checkAdmin(user);

      setLoginView(admin);

      if (!admin) {
        if (user) {
          say(
            "loginMessage",
            "تم تسجيل الدخول، لكن الحساب ليس مديراً. تحقق أن profiles.role يساوي admin.",
            true
          );
        }
        return;
      }

      say("loginMessage", "");
      await loadProducts();

      const results = await Promise.allSettled([
        loadOrders(),
        loadBanners(),
        loadStats()
      ]);

      const failed = results.find(
        (r) => r.status === "rejected"
      );

      if (failed) {
        say(
          "loginMessage",
          "فُتحت لوحة الإدارة، لكن تعذر تحميل بعض البيانات: " +
          errorText(failed.reason),
          true
        );
      }
    } catch (e) {
      setLoginView(false);
      say("loginMessage", errorText(e), true);
    }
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

      if (!data?.user) {
        throw new Error("لم يرجع Supabase بيانات المستخدم.");
      }

      await showSession();

    } catch (e) {
      setLoginView(false);
      say("loginMessage", errorText(e), true);

    } finally {
      busy = false;
      $("loginBtn").disabled = false;
    }
  });

  $("adminPassword").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      $("loginBtn").click();
    }
  });

  // تسجيل الخروج
  $("logoutBtn").addEventListener("click", async () => {
    try {
      const { error } = await db.auth.signOut();
      if (error) throw error;

      setLoginView(false);
      say("loginMessage", "تم تسجيل الخروج.");

    } catch (e) {
      say("loginMessage", errorText(e), true);
    }
  });

  // إضافة منتج
  $("productForm").addEventListener("submit", async (e) => {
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
        active: $("pActive").checked
      };

      if (hasOldPrice) {
        row.old_price = readOldPrice("pOldPrice", "pPrice");
      }

      if (hasStock) {
        row.stock = $("pStock").value === ""
          ? null
          : Number($("pStock").value);

        if (
          row.stock !== null &&
          (!Number.isInteger(row.stock) || row.stock < 0)
        ) {
          throw new Error("الكمية يجب أن تكون عدداً صحيحاً غير سالب.");
        }
      }

      const image = await uploadImage(
        $("pImageFile").files[0]
      );

      if (image) row.image_url = image;

      let result = await db.from("products").insert(row);

      if (result.error && ("old_price" in row || "stock" in row)) {
        const retry = { ...row };
        delete retry.old_price;
        delete retry.stock;

        result = await db.from("products").insert(retry);
      }

      if (result.error) throw result.error;

      $("productForm").reset();
      $("pActive").checked = true;
      $("pStock").value = 0;

      say("productMessage", "تمت إضافة المنتج بنجاح.");
      await loadProducts();

    } catch (e) {
      say("productMessage", errorText(e), true);

    } finally {
      btn.disabled = false;
    }
  });

  // تعديل أو حذف المنتجات
  $("productsTable").addEventListener("click", async (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;

    const p = products.find(
      (x) => String(x.id) === String(
        btn.dataset.edit || btn.dataset.delete
      )
    );

    if (!p) return;

    if (btn.dataset.edit) {
      $("editId").value = p.id;
      $("editName").value = p.name || "";
      $("editPrice").value = p.price ?? "";

      if ($("editOldPrice")) {
        $("editOldPrice").value = p.old_price ?? "";
      }

      $("editStock").value = p.stock ?? "";
      $("editImageFile").value = "";
      $("editActive").checked = !!p.active;

      say("editMessage", "");
      $("editDialog").showModal();
      return;
    }

    if (!confirm(
      "حذف المنتج؟ إذا كان مرتبطاً بطلب قديم سيتم إخفاؤه بدلاً من حذفه."
    )) return;

    btn.disabled = true;

    try {
      const result = await db.from("products")
        .delete()
        .eq("id", p.id)
        .select("id");

      if (result.error?.code === "23503") {
        const hidden = await db.from("products")
          .update({ active: false })
          .eq("id", p.id);

        if (hidden.error) throw hidden.error;

        say(
          "productMessage",
          "تم إخفاء المنتج للحفاظ على الطلبات القديمة."
        );

      } else if (result.error) {
        throw result.error;

      } else if (!result.data?.length) {
        throw new Error("لم يتم الحذف. تحقق من صلاحيات قاعدة البيانات.");

      } else {
        say("productMessage", "تم حذف المنتج.");
      }

      await loadProducts();
      await loadBanners();

    } catch (e) {
      say("productMessage", errorText(e), true);

    } finally {
      btn.disabled = false;
    }
  });  // حفظ تعديل المنتج
  $("editForm").addEventListener("submit", async (e) => {
    e.preventDefault();

    const btn = $("updateProductBtn");
    if (btn) btn.disabled = true;

    try {
      const row = {
        name: $("editName").value.trim(),
        price: Number($("editPrice").value),
        active: $("editActive").checked
      };

      if (!row.name || !Number.isFinite(row.price) || row.price < 0) {
        throw new Error("تحقق من الاسم والسعر.");
      }

      if (hasOldPrice) {
        row.old_price = readOldPrice("editOldPrice", "editPrice");
      }

      if (hasStock) {
        row.stock = $("editStock").value === ""
          ? null
          : Number($("editStock").value);

        if (
          row.stock !== null &&
          (!Number.isInteger(row.stock) || row.stock < 0)
        ) {
          throw new Error("الكمية يجب أن تكون عدداً صحيحاً غير سالب.");
        }
      }

      const image = await uploadImage(
        $("editImageFile").files[0]
      );

      if (image) row.image_url = image;

      let result = await db.from("products")
        .update(row)
        .eq("id", $("editId").value);

      if (result.error && ("old_price" in row || "stock" in row)) {
        const retry = { ...row };
        delete retry.old_price;
        delete retry.stock;

        result = await db.from("products")
          .update(retry)
          .eq("id", $("editId").value);
      }

      if (result.error) throw result.error;

      $("editDialog").close();
      say("productMessage", "تم تعديل المنتج بنجاح.");
      await loadProducts();

    } catch (e) {
      say("editMessage", errorText(e), true);

    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // تغيير خيارات نوع الإعلان
  $("bannerType")?.addEventListener("change", () => {
    const type = $("bannerType").value;

    $("bannerShowText").checked = type !== "image";
    $("bannerShowPrice").checked =
      ["offer", "product"].includes(type);
    $("bannerShowButton").checked =
      ["offer", "product"].includes(type);
  });

  // حفظ الإعلان
  $("bannerForm").addEventListener("submit", async (e) => {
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

      if (hasBannerExtras) {
        row.banner_type = $("bannerType").value;
        row.show_text = $("bannerShowText").checked;
        row.show_price = $("bannerShowPrice").checked;
        row.show_button = $("bannerShowButton").checked;
      }

      const image = await uploadImage(
        $("bannerImageFile").files[0]
      );

      const old = banners.find(
        (b) => String(b.id) === String(id)
      );

      if (image) row.image_url = image;

      if (
        !row.title &&
        !row.description &&
        !row.product_id &&
        !image &&
        !old?.image_url
      ) {
        throw new Error(
          "أضف عنواناً أو وصفاً أو صورة أو اربط الإعلان بمنتج."
        );
      }

      let result = id
        ? await db.from("store_banners").update(row).eq("id", id)
        : await db.from("store_banners").insert(row);

      if (result.error && hasBannerExtras) {
        const retry = { ...row };

        delete retry.banner_type;
        delete retry.show_text;
        delete retry.show_price;
        delete retry.show_button;

        result = id
          ? await db.from("store_banners").update(retry).eq("id", id)
          : await db.from("store_banners").insert(retry);

        if (!result.error) hasBannerExtras = false;
      }

      if (result.error) throw result.error;

      resetBanner();
      say("bannerMessage", "تم حفظ الإعلان بنجاح.");
      await loadBanners();

    } catch (e) {
      say("bannerMessage", errorText(e), true);

    } finally {
      btn.disabled = false;
    }
  });

  // تعديل وإظهار وإخفاء وحذف الإعلانات
  $("bannersTable").addEventListener("click", async (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;

    const d = btn.dataset;
    const id = d.be || d.bt || d.bd;

    const b = banners.find(
      (x) => String(x.id) === String(id)
    );

    if (!b) return;

    if (d.be) {
      $("bannerId").value = b.id;
      $("bannerTitle").value = b.title || "";
      $("bannerDescription").value = b.description || "";
      $("bannerProduct").value = b.product_id || "";

      if ($("bannerType")) {
        $("bannerType").value = b.banner_type || "general";
      }

      if ($("bannerShowText")) {
        $("bannerShowText").checked = b.show_text !== false;
      }

      if ($("bannerShowPrice")) {
        $("bannerShowPrice").checked = b.show_price === true;
      }

      if ($("bannerShowButton")) {
        $("bannerShowButton").checked = b.show_button === true;
      }

      $("bannerDuration").value = b.duration || 4;
      $("bannerSort").value = b.sort_order || 0;
      $("bannerActive").checked = !!b.active;
      $("bannerImageFile").value = "";

      $("saveBannerBtn").textContent = "حفظ التعديلات";
      $("cancelBannerEdit").hidden = false;

      $("bannerForm").scrollIntoView({
        behavior: "smooth"
      });

      return;
    }

    if (d.bd && !confirm("هل تريد حذف الإعلان؟")) {
      return;
    }

    btn.disabled = true;

    try {
      const result = d.bd
        ? await db.from("store_banners").delete().eq("id", id)
        : await db.from("store_banners")
            .update({ active: !b.active })
            .eq("id", id);

      if (result.error) throw result.error;

      say("bannerMessage", "تم تنفيذ العملية بنجاح.");
      await loadBanners();

    } catch (e) {
      say("bannerMessage", errorText(e), true);

    } finally {
      btn.disabled = false;
    }
  });

  $("cancelBannerEdit").addEventListener("click", resetBanner);

  $("refreshBanners").addEventListener("click", () => {
    loadBanners().catch((e) => {
      say("bannerMessage", errorText(e), true);
    });
  });

  // عرض تفاصيل الطلب
  $("ordersTable").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-order]");
    if (!btn) return;

    selectedOrder = orders.find(
      (o) => String(o.id) === String(btn.dataset.order)
    );

    if (!selectedOrder) return;

    const o = selectedOrder;

    $("orderTitle").textContent =
      "طلب " + (o.order_code || o.id);

    $("orderStatus").value = o.status || "طلب جديد";

    $("orderDetails").innerHTML = `
      <p><b>الزبون:</b> ${esc(o.customer_name)}</p>
      <p><b>الهاتف:</b> ${esc(o.customer_phone)}</p>
      <p><b>المنطقة:</b> ${esc(o.district)}</p>
      <p><b>العنوان:</b> ${esc(o.address)}</p>
      <p><b>ملاحظة:</b> ${esc(o.note || "لا توجد")}</p>
      <ul>
        ${(o.order_items || []).map((i) => `
          <li>
            ${esc(i.product_name)} —
            ${fmt(i.quantity)} × ${money(i.unit_price)}
          </li>
        `).join("")}
      </ul>
      <p><b>الإجمالي:</b> ${money(o.total)}</p>
    `;

    say("orderDetailMessage", "");
    $("orderDialog").showModal();
  });

  // تحديث حالة الطلب والتحقق من نتيجة التحديث
  $("saveOrderStatus").addEventListener("click", async () => {
    if (!selectedOrder) return;

    const btn = $("saveOrderStatus");
    btn.disabled = true;

    say("orderDetailMessage", "جارٍ حفظ الحالة...");

    try {
      const status = $("orderStatus").value;

      const { data, error } = await db.from("orders")
        .update({ status })
        .eq("id", selectedOrder.id)
        .select("id,status")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        throw new Error(
          "لم يتم تحديث الطلب. تحقق من صلاحيات تعديل الطلبات في Supabase."
        );
      }

      selectedOrder.status = data.status;

      say("orderDetailMessage", "تم تحديث حالة الطلب بنجاح.");

      await loadOrders();
      await loadStats();

    } catch (e) {
      say("orderDetailMessage", errorText(e), true);

    } finally {
      btn.disabled = false;
    }
  });

  $("closeOrderDialog").addEventListener("click", () => {
    $("orderDialog").close();
  });

  $("refreshProducts")?.addEventListener("click", () => {
    loadProducts().catch((e) => {
      say("productMessage", errorText(e), true);
    });
  });

  $("refreshOrders")?.addEventListener("click", () => {
    loadOrders().catch((e) => {
      say("orderMessage", errorText(e), true);
    });
  });

  // مراقبة حالة تسجيل الدخول
  db.auth.onAuthStateChange((_event, session) => {
    if (session?.user) {
      window.setTimeout(() => showSession(), 0);
    } else {
      setLoginView(false);
    }
  });

  // فحص الجلسة الحالية عند فتح الصفحة
  showSession();

})();
