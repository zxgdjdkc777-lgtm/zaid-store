(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const money = (n) =>
    new Intl.NumberFormat("ar-SY").format(Number(n || 0)) + " ل.س";
  const fmt = (n) => new Intl.NumberFormat("ar-SY").format(Number(n || 0));
  const esc = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        }[c])
    );
  const say = (id, text, isError = false) => {
    const el = $(id);
    if (!el) return;
    el.textContent = text || "";
    el.style.color = isError ? "#dc2626" : "#15803d";
  };

  const required = [
    "loginPanel",
    "dashboard",
    "loginBtn",
    "logoutBtn",
    "adminEmail",
    "adminPassword",
    "loginMessage",
    "productForm",
    "productsTable",
    "productMessage",
    "saveProductBtn",
    "pName",
    "pPrice",
    "pStock",
    "pImageFile",
    "pActive",
    "productCount",
    "ordersTable",
    "orderMessage",
    "bannerForm",
    "bannerId",
    "bannerTitle",
    "bannerDescription",
    "bannerProduct",
    "bannerImageFile",
    "bannerDuration",
    "bannerSort",
    "bannerActive",
    "saveBannerBtn",
    "bannerMessage",
    "bannersTable",
    "bannerCount",
    "refreshBanners",
    "cancelBannerEdit",
    "orderDialog",
    "orderTitle",
    "orderDetails",
    "orderStatus",
    "saveOrderStatus",
    "orderDetailMessage",
    "closeOrderDialog",
    "editDialog",
    "editForm",
    "editId",
    "editName",
    "editPrice",
    "editStock",
    "editImageFile",
    "editActive",
    "editMessage",
  ];

  for (const id of required) {
    if (!$(id)) {
      say(
        "loginMessage",
        "ملف admin.html غير متوافق. العنصر الناقص: " + id,
        true
      );
      return;
    }
  }

  if (
    !window.supabase ||
    !window.SUPABASE_URL ||
    !window.SUPABASE_PUBLISHABLE_KEY
  ) {
    say(
      "loginMessage",
      "إعداد الاتصال غير جاهز. تحقق من config.js وتحميل مكتبة Supabase.",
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
  let busy = false;
  let productHasOldPrice = true;
  let productHasStock = true;
  let bannerHasExtendedFields = true;

  function addOldPriceField(inputId, priceId) {
    if ($(inputId)) return;
    const anchor = $(priceId)?.closest("label");
    if (!anchor) return;
    anchor.insertAdjacentHTML(
      "afterend",
      `<label>السعر القديم قبل الخصم (اختياري)<input id="${inputId}" type="number" min="1" step="1"><small id="${inputId}Hint"></small></label>`
    );
    $(inputId).addEventListener("input", updateHint);
    $(priceId).addEventListener("input", updateHint);
    function updateHint() {
      const raw = $(inputId).value;
      const old = Number(raw);
      const price = Number($(priceId).value);
      const hint = $(inputId + "Hint");
      if (hint)
        hint.textContent =
          raw && old > price && price > 0
            ? "نسبة الخصم " + Math.round((1 - price / old) * 100) + "%"
            : "";
    }
  }
  addOldPriceField("pOldPrice", "pPrice");
  addOldPriceField("editOldPrice", "editPrice");

  if (!$("bannerType")) {
    $("bannerTitle")
      .closest("label")
      ?.insertAdjacentHTML(
        "beforebegin",
        `<label class="wide">نوع الإعلان<select id="bannerType"><option value="general">إعلان عام</option><option value="offer">عرض وتخفيض</option><option value="gift">هدية</option><option value="occasion">مناسبة</option><option value="product">منتج</option><option value="image">صورة فقط</option></select></label>`
      );
  }
  for (const [id, label, checked] of [
    ["bannerShowText", "إظهار الكتابة", true],
    ["bannerShowPrice", "إظهار السعر", false],
    ["bannerShowButton", "إظهار زر التسوق", false],
  ]) {
    if (!$(id))
      $("bannerActive")
        .closest("label")
        ?.insertAdjacentHTML(
          "beforebegin",
          `<label class="check-label"><input type="checkbox" id="${id}" ${ checked ? "checked" : "" }> ${label}</label>`
        );
  }
  $("bannerTitle").required = false;

  function setLoginView(isAdmin) {
    $("loginPanel").hidden = !!isAdmin;
    $("dashboard").hidden = !isAdmin;
    $("logoutBtn").hidden = !isAdmin;
  }

  async function getUser() {
    const { data, error } = await db.auth.getUser();
    if (error) throw error;
    return data.user || null;
  }

  async function checkAdmin(user) {
    if (!user) return false;
    const { data, error } = await db
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    if (error) throw error;
    return data?.role === "admin";
  }

  async function uploadImage(file) {
    if (!file) return null;
    if (!file.type || !file.type.startsWith("image/"))
      throw new Error("اختر ملف صورة صالحاً.");
    if (file.size > 5 * 1024 * 1024)
      throw new Error("حجم الصورة يجب ألا يتجاوز 5 ميغابايت.");
    const ext =
      (file.name.split(".").pop() || "jpg")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "") || "jpg";
    const unique =
      window.crypto && crypto.randomUUID
        ? crypto.randomUUID()
        : String(Date.now()) + Math.random().toString(16).slice(2);
    const path = Date.now() + "-" + unique + "." + ext;
    const { error } = await db.storage
      .from("product-images")
      .upload(path, file, { upsert: false, contentType: file.type });
    if (error) throw error;
    const result = db.storage.from("product-images").getPublicUrl(path);
    return result.data.publicUrl;
  }

  function oldPriceValue(inputId, priceId) {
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
    let result = await db
      .from("products")
      .select("id,name,price,old_price,image_url,stock,active,created_at")
      .order("created_at", { ascending: false });
    if (result.error) {
      // توافق مع قاعدة البيانات القديمة التي قد لا تحتوي old_price أو stock أو created_at.
      result = await db
        .from("products")
        .select("id,name,price,image_url,active")
        .order("id", { ascending: false });
      if (result.error) throw result.error;
      productHasOldPrice = false;
      productHasStock = false;
    } else {
      productHasOldPrice = true;
      productHasStock = true;
    }
    products = result.data || [];
    $("productCount").textContent = fmt(products.length);
    $("productsTable").innerHTML =
      products
        .map((p) => {
          const discounted = Number(p.old_price) > Number(p.price);
          return `<tr><td>${esc(p.name)}</td><td>${money(p.price)}${ discounted ? `<br><del>${money( p.old_price )}</del><br><b style="color:#15803d">خصم ${Math.round( (1 - Number(p.price) / Number(p.old_price)) * 100 )}%</b>` : "" }</td><td>${p.stock ?? "—"}</td><td>${ p.active ? "ظاهر" : "مخفي" }</td><td class="action-cell"><button type="button" class="small-btn" data-edit="${esc( p.id )}">تعديل</button> <button type="button" class="small-btn danger" data-delete="${esc( p.id )}">حذف</button></td></tr>`;
        })
        .join("") || '<tr><td colspan="5">لا توجد منتجات.</td></tr>';
    const select = $("bannerProduct");
    const previous = select.value;
    select.innerHTML =
      '<option value="">إعلان مستقل بدون منتج</option>' +
      products
        .map(
          (p) =>
            `<option value="${esc(p.id)}">${esc(p.name)} — ${money( p.price )}</option>`
        )
        .join("");
    select.value = previous;
    renderBanners();
    say("productMessage", "تم تحميل " + fmt(products.length) + " منتج.");
  }

  async function loadBanners() {
    const { data, error } = await db
      .from("store_banners")
      .select("*")
      .order("sort_order", { ascending: true });
    if (error) throw error;
    banners = data || [];
    bannerHasExtendedFields =
      banners.length === 0 || "banner_type" in banners[0];
    renderBanners();
  }

  function renderBanners() {
    $("bannerCount").textContent = fmt(banners.length);
    $("bannersTable").innerHTML =
      banners
        .map(
          (b) =>
            `<tr><td>${esc(b.title || "إعلان بدون عنوان")}</td><td>${esc( products.find((p) => String(p.id) === String(b.product_id)) ?.name || "إعلان مستقل" )}</td><td>${fmt(b.duration || 4)} ثانية</td><td>${fmt( b.sort_order || 0 )}</td><td>${ b.active ? "ظاهر" : "مخفي" }</td><td class="action-cell"><button type="button" class="small-btn" data-be="${esc( b.id )}">تعديل</button> <button type="button" class="small-btn" data-bt="${esc( b.id )}">${ b.active ? "إخفاء" : "إظهار" }</button> <button type="button" class="small-btn danger" data-bd="${esc( b.id )}">حذف</button></td></tr>`
        )
        .join("") || '<tr><td colspan="6">لا توجد إعلانات.</td></tr>';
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

  async function loadOrders() {
    say("orderMessage", "جارٍ تحميل الطلبات...");
    const { data, error } = await db
      .from("orders")
      .select(
        "id,order_code,customer_name,customer_phone,district,address,note,subtotal,total,status,created_at,order_items(id,product_name,unit_price,quantity)"
      )
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    orders = data || [];
    $("ordersTable").innerHTML =
      orders
        .map(
          (o) =>
            `<tr><td>${esc(o.order_code || o.id)}</td><td>${esc( o.customer_name || "—" )}</td><td>${esc(o.customer_phone || "—")}</td><td>${money( o.total )}</td><td>${esc( o.status || "طلب جديد" )}</td><td><button type="button" class="small-btn" data-order="${esc( o.id )}">عرض</button></td></tr>`
        )
        .join("") || '<tr><td colspan="6">لا توجد طلبات.</td></tr>';
    $("orderCount").textContent = fmt(orders.length);
    say("orderMessage", "تم تحميل " + fmt(orders.length) + " طلب.");
    await loadStats();
  }

  async function loadStats() {
    const statuses = [
      "طلب جديد",
      "قيد التجهيز",
      "تم الشحن",
      "تم التسليم",
      "ملغي",
    ];
    let counts = [];
    try {
      const all = await db.from("orders").select("id,status,total");
      if (all.error) throw all.error;
      const rows = all.data || [];
      counts = [
        rows.length,
        ...statuses.map((s) => rows.filter((o) => o.status === s).length),
      ];
      const sales = rows
        .filter((o) => o.status === "تم التسليم")
        .reduce((sum, o) => sum + Number(o.total || 0), 0);
      if (!$("statsPanel")) {
        const section = document.createElement("section");
        section.id = "statsPanel";
        section.className = "admin-panel";
        section.innerHTML = `<div class="admin-section-head"><h2>إحصائيات المتجر</h2><button class="outline-btn" type="button" id="refreshStats">تحديث</button></div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(115px,1fr));gap:10px"><article style="padding:14px;background:#f7f4fb;border-radius:12px"><small>إجمالي الطلبات</small><b id="stat0" style="display:block;font-size:24px"></b></article>${statuses .map( (s, i) => `<article style="padding:14px;background:#f7f4fb;border-radius:12px"><small>${s}</small><b id="stat${ i + 1 }" style="display:block;font-size:24px"></b></article>` ) .join( "" )}<article style="grid-column:1/-1;padding:14px;background:#effaf1;border-radius:12px">مبيعات الطلبات المسلّمة: <b id="statSales"></b></article></div><p id="statsMessage" class="muted"></p>`;
        document.querySelector(".admin-welcome")?.after(section);
        $("refreshStats").addEventListener("click", () =>
          loadStats().catch((e) => say("statsMessage", e.message, true))
        );
      }
      counts.forEach((v, i) => {
        if ($("stat" + i)) $("stat" + i).textContent = fmt(v);
      });
      if ($("statSales")) $("statSales").textContent = money(sales);
      say("statsMessage", "");
    } catch (error) {
      say("statsMessage", error.message, true);
    }
  }

  async function loadCustomerPoints() {
    // لا نفترض أسماء جداول أو أعمدة نقاط غير مؤكدة في قاعدة بياناتك.
    if (!$("pointsPanel")) {
      const section = document.createElement("section");
      section.id = "pointsPanel";
      section.className = "admin-panel";
      section.innerHTML = `<div class="admin-section-head"><h2>🎁 نقاط الزبائن</h2></div><p class="muted">واجهة النقاط جاهزة للإضافة، لكن تفعيلها يحتاج معرفة اسم جدول النقاط وأسماء أعمدته في Supabase حتى لا نكتب بيانات في جدول خاطئ.</p><p class="muted">أرسل صورة أو أسماء أعمدة جدول النقاط وسأربطها بلوحة الإدارة.</p>`;
      $("statsPanel")?.after(section);
    }
  }

  async function showSession() {
    try {
      const user = await getUser();
      const admin = await checkAdmin(user);
      setLoginView(admin);
      if (!admin) {
        if (user)
          say(
            "loginMessage",
            "تم تسجيل الدخول، لكن هذا الحساب ليس مديراً. تحقق أن profiles.role يساوي admin.",
            true
          );
        return;
      }
      say("loginMessage", "");
      await loadProducts();
      const results = await Promise.allSettled([loadOrders(), loadBanners()]);
      await loadCustomerPoints();
      const failed = results.find((r) => r.status === "rejected");
      if (failed)
        say(
          "loginMessage",
          "تم فتح لوحة الإدارة، لكن يوجد خطأ في تحميل بعض البيانات: " +
            failed.reason.message,
          true
        );
    } catch (error) {
      setLoginView(false);
      say(
        "loginMessage",
        error.message || "تعذر التحقق من صلاحية المدير.",
        true
      );
    }
  }

  $("loginBtn").addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    $("loginBtn").disabled = true;
    say("loginMessage", "جارٍ تسجيل الدخول...");
    try {
      const email = $("adminEmail").value.trim();
      const password = $("adminPassword").value;
      if (!email || !password)
        throw new Error("أدخل البريد الإلكتروني وكلمة المرور.");
      const { error } = await db.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await showSession();
    } catch (error) {
      say("loginMessage", error.message, true);
    } finally {
      busy = false;
      $("loginBtn").disabled = false;
    }
  });
  $("adminPassword").addEventListener("keydown", (e) => {
    if (e.key === "Enter") $("loginBtn").click();
  });
  $("logoutBtn").addEventListener("click", async () => {
    const { error } = await db.auth.signOut();
    if (error) {
      say("loginMessage", error.message, true);
      return;
    }
    setLoginView(false);
    say("loginMessage", "تم تسجيل الخروج.");
  });

  $("productForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("saveProductBtn");
    btn.disabled = true;
    say("productMessage", "جارٍ إضافة المنتج...");
    try {
      const name = $("pName").value.trim();
      const price = Number($("pPrice").value);
      if (!name || !Number.isFinite(price) || price < 0)
        throw new Error("تحقق من اسم المنتج والسعر.");
      const row = { name, price, active: $("pActive").checked };
      if (productHasOldPrice)
        row.old_price = oldPriceValue("pOldPrice", "pPrice");
      if (productHasStock)
        row.stock = $("pStock").value === "" ? null : Number($("pStock").value);
      const image = await uploadImage($("pImageFile").files[0]);
      if (image) row.image_url = image;
      let result = await db.from("products").insert(row);
      if (result.error && ("old_price" in row || "stock" in row)) {
        delete row.old_price;
        delete row.stock;
        result = await db.from("products").insert(row);
      }
      if (result.error) throw result.error;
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

  $("productsTable").addEventListener("click", async (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    const p = products.find(
      (x) => String(x.id) === String(btn.dataset.edit || btn.dataset.delete)
    );
    if (!p) return;
    if (btn.dataset.edit) {
      $("editId").value = p.id;
      $("editName").value = p.name || "";
      $("editPrice").value = p.price ?? "";
      $("editOldPrice").value = p.old_price ?? "";
      $("editStock").value = p.stock ?? "";
      $("editImageFile").value = "";
      $("editActive").checked = !!p.active;
      say("editMessage", "");
      $("editDialog").showModal();
      return;
    }
    if (
      !confirm(
        "حذف المنتج؟ إذا كان مرتبطاً بطلب سابق سيتم إخفاؤه بدلاً من حذفه."
      )
    )
      return;
    btn.disabled = true;
    try {
      const result = await db
        .from("products")
        .delete()
        .eq("id", p.id)
        .select("id");
      if (result.error?.code === "23503") {
        const hidden = await db
          .from("products")
          .update({ active: false })
          .eq("id", p.id);
        if (hidden.error) throw hidden.error;
        say("productMessage", "تم إخفاء المنتج للحفاظ على الطلبات السابقة.");
      } else if (result.error) throw result.error;
      else if (!result.data?.length)
        throw new Error("لم يتم الحذف. تحقق من صلاحيات قاعدة البيانات.");
      else say("productMessage", "تم حذف المنتج.");
      await loadProducts();
      await loadBanners();
    } catch (error) {
      say("productMessage", error.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  $("editForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("updateProductBtn");
    if (btn) btn.disabled = true;
    try {
      const row = {
        name: $("editName").value.trim(),
        price: Number($("editPrice").value),
        active: $("editActive").checked,
      };
      if (!row.name || !Number.isFinite(row.price) || row.price < 0)
        throw new Error("تحقق من الاسم والسعر.");
      if (productHasOldPrice)
        row.old_price = oldPriceValue("editOldPrice", "editPrice");
      if (productHasStock)
        row.stock =
          $("editStock").value === "" ? null : Number($("editStock").value);
      const image = await uploadImage($("editImageFile").files[0]);
      if (image) row.image_url = image;
      let result = await db
        .from("products")
        .update(row)
        .eq("id", $("editId").value);
      if (result.error && ("old_price" in row || "stock" in row)) {
        delete row.old_price;
        delete row.stock;
        result = await db
          .from("products")
          .update(row)
          .eq("id", $("editId").value);
      }
      if (result.error) throw result.error;
      $("editDialog").close();
      say("productMessage", "تم تعديل المنتج بنجاح.");
      await loadProducts();
    } catch (error) {
      say("editMessage", error.message, true);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  $("bannerType").addEventListener("change", () => {
    const type = $("bannerType").val
