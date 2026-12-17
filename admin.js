(() => {
  "use strict";

  // Zaid Store - Admin dashboard
  // Requires: Supabase JS v2, config.js, and the matching admin.html.
  const $ = (id) => document.getElementById(id);
  const money = (n) =>
    new Intl.NumberFormat("ar-SY").format(Number(n || 0)) + " ل.س";
  const fmt = (n) => new Intl.NumberFormat("ar-SY").format(Number(n || 0));
  const esc = (v) =>
    String(v ?? "").replace(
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
  const say = (id, text, error = false) => {
    const el = $(id);
    if (!el) return;
    el.textContent = text || "";
    el.style.color = error ? "#dc2626" : "#15803d";
  };
  const errorText = (e) => e?.message || String(e || "حدث خطأ غير معروف.");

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
        "ملف admin.html غير متوافق؛ العنصر الناقص: " + id,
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
      "إعداد Supabase غير جاهز. تحقق من config.js وتحميل مكتبة Supabase.",
      true
    );
    return;
  }

  let db;
  try {
    db = window.supabase.createClient(
      window.SUPABASE_URL,
      window.SUPABASE_PUBLISHABLE_KEY
    );
  } catch (e) {
    say("loginMessage", "تعذر تهيئة Supabase: " + errorText(e), true);
    return;
  }
  setInitialLoginView();
  say(
    "loginMessage",
    "تم تحميل لوحة الإدارة. أدخل بيانات المدير ثم اضغط دخول."
  );
  function setInitialLoginView() {
    $("loginPanel").hidden = false;
    $("dashboard").hidden = true;
    $("logoutBtn").hidden = true;
  }
  let products = [],
    orders = [],
    banners = [],
    selectedOrder = null;
  let busy = false,
    hasOldPrice = true,
    hasStock = true,
    hasBannerExtras = true;

  function addOptionalFields() {
    const addOld = (inputId, priceId) => {
      if ($(inputId)) return;
      const anchor = $(priceId)?.closest("label");
      if (!anchor) return;
      anchor.insertAdjacentHTML(
        "afterend",
        `<label>السعر القديم قبل الخصم (اختياري)<input id="${inputId}" type="number" min="1" step="1"><small id="${inputId}Hint"></small></label>`
      );
      const update = () => {
        const raw = $(inputId).value,
          old = Number(raw),
          price = Number($(priceId).value);
        $(inputId + "Hint").textContent =
          raw && old > price && price > 0
            ? "نسبة الخصم " + Math.round((1 - price / old) * 100) + "%"
            : "";
      };
      $(inputId).addEventListener("input", update);
      $(priceId).addEventListener("input", update);
    };
    addOld("pOldPrice", "pPrice");
    addOld("editOldPrice", "editPrice");

    if (!$("bannerType")) {
      const anchor = $("bannerTitle")?.closest("label");
      anchor?.insertAdjacentHTML(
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
          ?.closest("label")
          ?.insertAdjacentHTML(
            "beforebegin",
            `<label class="check-label"><input type="checkbox" id="${id}" ${ checked ? "checked" : "" }> ${label}</label>`
          );
    }
    if ($("bannerTitle")) $("bannerTitle").required = false;
  }
  addOptionalFields();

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
      throw new Error("يرجى اختيار ملف صورة صحيح.");
    if (file.size > 5 * 1024 * 1024)
      throw new Error("حجم الصورة يجب ألا يتجاوز 5 ميغابايت.");
    const ext =
      (file.name.split(".").pop() || "jpg")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "") || "jpg";
    const unique = window.crypto?.randomUUID
      ? window.crypto.randomUUID()
      : String(Date.now()) + Math.random().toString(16).slice(2);
    const path = Date.now() + "-" + unique + "." + ext;
    const { error } = await db.storage
      .from("product-images")
      .upload(path, file, { upsert: false, contentType: file.type });
    if (error) throw error;
    return db.storage.from("product-images").getPublicUrl(path).data.publicUrl;
  }
  function readOldPrice(inputId, priceId) {
    const raw = $(inputId)?.value?.trim() || "";
    if (!raw) return null;
    const old = Number(raw),
      price = Number($(priceId).value);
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
      result = await db
        .from("products")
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
    $("productsTable").innerHTML =
      products
        .map((p) => {
          const discounted = Number(p.old_price) > Number(p.price);
          return `<tr><td>${esc(p.name)}</td><td>${money(p.price)}${ discounted ? `<br><del>${money( p.old_price )}</del><br><b style="color:#15803d">خصم ${Math.round( (1 - Number(p.price) / Number(p.old_price)) * 100 )}%</b>` : "" }</td><td>${p.stock ?? "—"}</td><td>${ p.active ? "ظاهر" : "مخفي" }</td><td class="action-cell"><button type="button" class="small-btn" data-edit="${esc( p.id )}">تعديل</button> <button type="button" class="small-btn danger" data-delete="${esc( p.id )}">حذف</button></td></tr>`;
        })
        .join("") || '<tr><td colspan="5">لا توجد منتجات.</td></tr>';
    const select = $("bannerProduct"),
      previous = select.value;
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
    hasBannerExtras = !banners.length || "banner_type" in banners[0];
    renderBanners();
  }
  function renderBanners() {
    $("bannerCount").textContent = fmt(banners.length);
    $("bannersTable").innerHTML =
      banners
        .map((b) => {
          const product = products.find(
            (p) => String(p.id) === String(b.product_id)
          );
          return `<tr><td>${esc(b.title || "إعلان بدون عنوان")}</td><td>${esc( product?.name || "إعلان مستقل" )}</td><td>${fmt(b.duration || 4)} ثانية</td><td>${fmt( b.sort_order || 0 )}</td><td>${ b.active ? "ظاهر" : "مخفي" }</td><td class="action-cell"><button type="button" class="small-btn" data-be="${esc( b.id )}">تعديل</button> <button type="button" class="small-btn" data-bt="${esc( b.id )}">${ b.active ? "إخفاء" : "إظهار" }</button> <button type="button" class="small-btn danger" data-bd="${esc( b.id )}">حذف</button></td></tr>`;
        })
        .join("") || '<tr><td colspan="6">لا توجد إعلانات.</td></tr>';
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
  }

  async function loadOrders() {
    say("orderMessage", "جارٍ تحميل الطلبات...");
    let result = await db
      .from("orders")
      .select(
        "id,order_code,customer_name,customer_phone,district,address,note,subtotal,total,status,created_at,order_items(id,product_name,unit_price,quantity)"
      )
      .order("created_at", { ascending: false })
      .limit(100);
    if (result.error) {
      result = await db
        .from("orders")
        .select(
          "id,order_code,customer_name,customer_phone,district,address,note,subtotal,total,status,created_at"
        )
        .order("created_at", { ascending: false })
        .limit(100);
      if (result.error) throw result.error;
    }
    orders = result.data || [];
    $("ordersTable").innerHTML =
      orders
        .map(
          (o) =>
            `<tr><td>${esc(o.order_code || o.id)}</td><td>${esc( o.customer_name || "—" )}</td><td>${esc(o.customer_phone || "—")}</td><td>${money( o.total )}</td><td>${esc( o.status || "طلب جديد" )}</td><td><button type="button" class="small-btn" data-order="${esc( o.id )}">عرض</button></td></tr>`
        )
        .join("") || '<tr><td colspan="6">لا توجد طلبات.</td></tr>';
    if ($("orderCount")) $("orderCount").textContent = fmt(orders.length);
    say("orderMessage", "تم تحميل " + fmt(orders.length) + " طلب.");
  } $("ordersTable").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-order]");
  if (!btn) return;

  const order = orders.find(
    (o) => String(o.id) === String(btn.dataset.order)
  );

  if (!order) return;

  selectedOrder = order;


$("orderTitle").textContent =
  "الطلب رقم " + (order.order_code || order.id);

const details = $("orderDetails");
details.replaceChildren();

function addDetail(label, value) {
  const p = document.createElement("p");
  p.textContent = label + ": " + (value ?? "-");
  details.appendChild(p);
}

addDetail("اسم الزبون", order.customer_name);
addDetail("الهاتف", order.customer_phone);
addDetail("المنطقة", order.district);
addDetail("العنوان", order.address);

const heading = document.createElement("h3");
heading.textContent = "الأصناف المطلوبة";
details.appendChild(heading);

const list = document.createElement("ul");
const items = order.order_items || [];

if (items.length) {
  items.forEach(item => {
    const li = document.createElement("li");

    const name = document.createElement("b");
    name.textContent = item.product_name || "منتج";

    const quantity = document.createElement("p");
    quantity.textContent = "الكمية: " + fmt(item.quantity);

    const price = document.createElement("p");
    price.textContent = "سعر القطعة: " + money(item.unit_price);

    const total = document.createElement("p");
    total.textContent = "المجموع: " +
      money(Number(item.quantity || 0) * Number(item.unit_price || 0));

    li.append(name, quantity, price, total);
    list.appendChild(li);
  });
} else {
  const li = document.createElement("li");
  li.textContent = "لا توجد أصناف مسجلة لهذا الطلب";
  list.appendChild(li);
}

details.appendChild(list);

addDetail("المجموع الكلي", money(order.total));
addDetail("ملاحظات", order.note || "لا يوجد");


  $("orderStatus").value = order.status || "طلب جديد";
  $("orderDetailMessage").textContent = "";
  $("orderDialog").showModal();
});
  async function loadStats() {
    if (!$("statsPanel")) {
      const section = document.createElement("section");
      section.id = "statsPanel";
      section.className = "admin-panel";
      section.innerHTML = `<div class="admin-section-head"><h2>إحصائيات المتجر</h2><button type="button" class="outline-btn" id="refreshStats">تحديث</button></div><p>إجمالي الطلبات: <b id="statTotal">—</b></p><p>الطلبات المسلّمة: <b id="statDelivered">—</b></p><p>قيمة الطلبات المسلّمة: <b id="statSales">—</b></p><p id="statsMessage" class="muted"></p>`;
      document.querySelector(".admin-welcome")?.after(section);
      $("refreshStats").addEventListener("click", () => loadStats());
    }
    try {
      const { data, error } = await db.from("orders").select("id,status,total");
      if (error) throw error;
      const rows = data || [],
        delivered = rows.filter((o) => o.status === "تم التسليم");
      $("statTotal").textContent = fmt(rows.length);
      $("statDelivered").textContent = fmt(delivered.length);
      $("statSales").textContent = money(
        delivered.reduce((sum, o) => sum + Number(o.total || 0), 0)
      );
      say("statsMessage", "");
    } catch (e) {
      say("statsMessage", errorText(e), true);
    }
  }

  // إدارة نقاط الزبائن والسحب الشهري
  let pointsWallets = [],
    pointsDraws = [],
    pointsCustomerNames = new Map();
  function ensurePointsPanel() {
    if ($("pointsPanel")) return;
    const section = document.createElement("section");
    section.id = "pointsPanel";
    section.className = "admin-panel";
    section.innerHTML = ` <div class="admin-section-head"> <div><span class="eyebrow">مكافآت الزبائن</span><h2>إدارة نقاط الزبائن</h2></div> <button type="button" class="outline-btn" id="refreshPoints">تحديث</button> </div> <p class="muted">كل 1,000 ل.س من الطلبات المسلّمة = نقطة واحدة، وكل 5 نقاط = فرصة سحب. النقاط المتبقية تنتقل للشهر القادم.</p> <div class="admin-stats"> <article><small>عدد المحافظ</small><b id="pointsCustomers">—</b></article> <article><small>مجموع النقاط المتاحة</small><b id="pointsAvailable">—</b></article> <article><small>مجموع النقاط المكتسبة</small><b id="pointsLifetime">—</b></article> </div> <label class="wide">بحث برقم حساب الزبون<input id="pointsSearch" type="search" placeholder="ابحث بمعرّف حساب الزبون"></label> <div class="table-wrap"><table><thead><tr><th>حساب الزبون</th><th>النقاط المتاحة</th><th>إجمالي المكتسب</th><th>المتبقي</th><th>التفاصيل</th></tr></thead><tbody id="pointsWalletTable"><tr><td colspan="5">جارٍ التحميل...</td></tr></tbody></table></div> <div id="pointsLedgerBox" hidden> <h3>سجل نقاط الزبون</h3><p class="muted" id="pointsLedgerCustomer"></p> <div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>رقم الطلب</th><th>قيمة الطلب</th><th>النقاط المكتسبة</th></tr></thead><tbody id="pointsLedgerTable"></tbody></table></div> </div> <hr> <div class="admin-section-head"><div><span class="eyebrow">السحب الشهري</span><h2>إدارة السحوبات</h2></div></div> <p class="muted">جهّز سحب الشهر أولاً، ثم نفّذ السحب لاختيار فائز عشوائي حسب عدد الفرص.</p> <div class="product-form"> <label>شهر السحب<input id="pointsDrawMonth" type="month" required></label> <button type="button" class="gold-btn" id="preparePointsDraw">تجهيز سحب الشهر</button> </div> <p class="form-message" id="pointsMessage"></p> <div class="table-wrap"><table><thead><tr><th>الشهر</th><th>الجائزة</th><th>الحالة</th><th>الفائز</th><th>إجراء</th></tr></thead><tbody id="pointsDrawTable"><tr><td colspan="5">جارٍ التحميل...</td></tr></tbody></table></div> <div id="pointsDrawEntriesBox" hidden><h3>مشاركات السحب</h3><div class="table-wrap"><table><thead><tr><th>حساب الزبون</th><th>عدد الفرص</th><th>النقاط المستخدمة</th></tr></thead><tbody id="pointsDrawEntriesTable"></tbody></table></div></div>`;
    const anchor = $("statsPanel") || document.querySelector(".admin-welcome");
    if (anchor) anchor.after(section);
    else $("dashboard")?.prepend(section);
    const now = new Date();
    $("pointsDrawMonth").value = `${now.getFullYear()}-${String( now.getMonth() + 1 ).padStart(2, "0")}`;
    $("refreshPoints").addEventListener("click", () => loadPointsAdmin());
    $("pointsSearch").addEventListener("input", renderPointsWallets);
    $("pointsWalletTable").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-points-customer]");
      if (btn)
        loadPointsLedger(btn.dataset.pointsCustomer).catch((err) =>
          say("pointsMessage", errorText(err), true)
        );
    });
    $("pointsDrawTable").addEventListener("click", async (e) => {
      const btn = e.target.closest("button[data-draw-id]");
      if (!btn) return;
      if (btn.dataset.action === "entries") {
        try {
          await loadPointsDrawEntries(btn.dataset.drawId);
        } catch (err) {
          say("pointsMessage", errorText(err), true);
        }
      } else if (btn.dataset.action === "complete") {
        if (
          !confirm(
            "تأكيد تنفيذ السحب؟ سيتم اختيار فائز عشوائياً وخصم النقاط المستخدمة حسب نظام السحب."
          )
        )
          return;
        btn.disabled = true;
        try {
          const { data, error } = await db.rpc("complete_zaid_monthly_draw", {
            p_draw_id: btn.dataset.drawId,
          });
          if (error) throw error;
          say(
            "pointsMessage",
            "تم السحب بنجاح. معرّف الفائز: " + String(data || "—")
          );
          await loadPointsAdmin();
        } catch (err) {
          say("pointsMessage", errorText(err), true);
        } finally {
          btn.disabled = false;
        }
      }
    });
    $("preparePointsDraw").addEventListener("click", async () => {
      const month = $("pointsDrawMonth").value;
      if (!/^\d{4}-\d{2}$/.test(month)) {
        say("pointsMessage", "اختر شهر السحب أولاً.", true);
        return;
      }
      if (!confirm("تجهيز سحب شهر " + month + "؟")) return;
      const btn = $("preparePointsDraw");
      btn.disabled = true;
      try {
        const { data, error } = await db.rpc("prepare_zaid_monthly_draw", {
          p_draw_month: month + "-01",
        });
        if (error) throw error;
        say(
          "pointsMessage",
          "تم تجهيز السحب. رقم السحب: " + String(data || "—")
        );
        await loadPointsAdmin();
      } catch (err) {
        say("pointsMessage", errorText(err), true);
      } finally {
        btn.disabled = false;
      }
    });
  }
  function renderPointsWallets() {
    if (!$("pointsWalletTable")) return;
    const q = ($("pointsSearch")?.value || "").trim().toLowerCase();
    const rows = pointsWallets.filter(
      (w) => !q || String(w.customer_id).toLowerCase().includes(q)
    );
    $("pointsWalletTable").innerHTML =
      rows
        function renderPointsWallets() {
  if (!$("pointsWalletTable")) return;

  const q = ($("pointsSearch")?.value || "")
    .trim()
    .toLowerCase();

  const rows = pointsWallets.filter(
    (w) =>
      !q ||
      String(w.customer_id).toLowerCase().includes(q) ||
      String(
        pointsCustomerNames.get(String(w.customer_id)) || ""
      ).toLowerCase().includes(q)
  );

  $("pointsWalletTable").innerHTML =
    rows.map((w) => {
      const customerName =
        pointsCustomerNames.get(String(w.customer_id)) ||
        "الاسم غير مسجل";

      return `
        <tr>
          <td>
            <strong>${esc(customerName)}</strong>
            <br>
            <small dir="ltr">${esc(w.customer_id)}</small>
          </td>
          <td>${fmt(w.available_points)}</td>
          <td>${fmt(w.lifetime_points)}</td>
          <td>${fmt(w.spending_remainder)}</td>
          <td>
            <button type="button"
              class="small-btn"
              data-points-customer="${esc(w.customer_id)}">
              عرض السجل
            </button>
          </td>
        </tr>
      `;
    }).join("") ||
    '<tr><td colspan="5">لا توجد محافظ نقاط.</td></tr>';
        }
  async function loadPointsLedger(customerId) {
    const { data, error } = await db
      .from("zaid_points_ledger")
      .select("id,customer_id,order_id,subtotal,points_earned,created_at")
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    $("pointsLedgerBox").hidden = false;
    $("pointsLedgerCustomer").textContent = "حساب الزبون: " + customerId;
    $("pointsLedgerTable").innerHTML =
      (data || [])
        .map(
          (x) =>
            `<tr><td>${ x.created_at ? new Date(x.created_at).toLocaleString("ar-SY") : "—" }</td><td dir="ltr">${esc(x.order_id)}</td><td>${money( x.subtotal )}</td><td>${fmt(x.points_earned)}</td></tr>`
        )
        .join("") ||
      '<tr><td colspan="4">لا يوجد سجل نقاط لهذا الزبون.</td></tr>';
    $("pointsLedgerBox").scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  }
  async function loadPointsDrawEntries(drawId) {
  const { data, error } = await db
    .from("zaid_monthly_draw_entries")
    .select("id,draw_id,customer_id,points_used,tickets,created_at")
    .eq("draw_id", drawId)
    .order("tickets", { ascending: false });

  if (error) throw error;

  const ids = [...new Set((data || [])
    .map(x => x.customer_id)
    .filter(Boolean))];

  let profiles = [];

  if (ids.length) {
    const { data: p, error: pe } = await db
      .from("profiles")
      .select("id,full_name")
      .in("id", ids);

    if (pe) throw pe;
    profiles = p || [];
  }

  const names = new Map(
    profiles.map(p => [p.id, p.full_name])
  );

  $("pointsDrawEntriesBox").hidden = false;

  $("pointsDrawEntriesTable").innerHTML =
    (data || []).map(x => `
      <tr>
        <td>${esc(names.get(x.customer_id) || "غير معروف")}</td>
        <td>${fmt(x.tickets)}</td>
        <td>${fmt(x.points_used)}</td>
      </tr>
    `).join("") ||
    '<tr><td colspan="3">لا توجد مشاركات في هذا السحب.</td></tr>';

  $("pointsDrawEntriesBox").scrollIntoView({
    behavior: "smooth",
    block: "nearest"
  });
    }

async function loadPointsAdmin() {
  ensurePointsPanel();
  say("pointsMessage", "جارٍ تحميل بيانات النقاط...");
  try {

  const [walletResult, drawResult] = await Promise.all([
    db.from("zaid_points_wallets")
      .select("customer_id,available_points,lifetime_points,spending_remainder,updated_at")
      .order("available_points", { ascending: false }),

    db.from("zaid_monthly_draws")
      .select("id,draw_month,prize,status,winner_customer_id,created_at,drawn_at")
      .order("draw_month", { ascending: false })
      .limit(24)
  ]);

  if (walletResult.error)
    throw new Error("تعذر قراءة محافظ النقاط: " + walletResult.error.message);

  if (drawResult.error)
    throw new Error("تعذر قراءة السحوبات: " + drawResult.error.message);

  pointsWallets = walletResult.data || [];
  pointsDraws = drawResult.data || [];
    const customerIds = [
  ...new Set(pointsWallets.map(w => w.customer_id).filter(Boolean))
];

pointsCustomerNames = new Map();

if (customerIds.length) {
  const { data: profiles, error: profilesError } = await db
    .from("profiles")
    .select("id,full_name")
    .in("id", customerIds);

  if (profilesError) throw profilesError;

  pointsCustomerNames = new Map(
    (profiles || []).map(p => [p.id, p.full_name])
  );
}

  $("pointsCustomers").textContent = fmt(pointsWallets.length);

  $("pointsAvailable").textContent = fmt(
    pointsWallets.reduce((n, w) => n + Number(w.available_points || 0), 0)
  );

  $("pointsLifetime").textContent = fmt(
    pointsWallets.reduce((n, w) => n + Number(w.lifetime_points || 0), 0)
  );

  renderPointsWallets();

  $("pointsDrawTable").innerHTML = pointsDraws.map(d => `
    <tr>
      <td>${d.draw_month ? esc(String(d.draw_month).slice(0,7)) : "—"}</td>
      <td>${esc(d.prize || "—")}</td>
      <td>${d.status === "completed" ? "مكتمل" : d.status === "open" ? "جاهز" : esc(d.status || "—")}</td>
      <td dir="ltr">${esc(d.winner_customer_id || "—")}</td>
      <td>
        <button type="button" class="small-btn"
          data-action="entries" data-draw-id="${esc(d.id)}">المشاركات</button>
        ${d.status === "open" ? `
          <button type="button" class="small-btn"
            data-action="complete" data-draw-id="${esc(d.id)}">تنفيذ السحب</button>
        ` : ""}
      </td>
    </tr>
  `).join("") || '<tr><td colspan="5">لا توجد سحوبات مسجلة.</td></tr>';

say("pointsMessage", "تم تحميل المحافظ والسحوبات بنجاح.");
    } catch (err) {
  console.error("Points error:", err);
  say("pointsMessage", "خطأ تحميل النقاط: " + err.message, true);
  
}
}
async function showSession() {
  try {
    const user = await getUser();
    const admin = await checkAdmin(user);

    setLoginView(admin);

    if (!admin) {
      if (user)
        say("loginMessage",
          "تم تسجيل الدخول، لكن الحساب ليس مديراً. تحقق أن profiles.role يساوي admin.",
          true
        );
      return;
    }

    say("loginMessage", "");

    await loadProducts();

    const results = await Promise.allSettled([
      loadOrders(),
      loadBanners(),
      loadStats(),
      loadPointsAdmin()
    ]);

    const failed = results.find(r => r.status === "rejected");

    if (failed)
      say("loginMessage",
        "فُتحت لوحة الإدارة، لكن تعذر تحميل بعض البيانات: " +
        errorText(failed.reason),
        true
      );

  } catch (e) {
    setLoginView(false);
    say("loginMessage", errorText(e), true);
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

    const { data, error } = await db.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;
    if (!data?.user)
      throw new Error("لم يرجع Supabase بيانات المستخدم.");

    await showSession();

  } catch (e) {
    setLoginView(false);
    say("loginMessage", errorText(e), true);

  } finally {
    busy = false;
    $("loginBtn").disabled = false;
  }
});

$("adminPassword").addEventListener("keydown", e => {
  if (e.key === "Enter") $("loginBtn").click();
});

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

db.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_OUT" || !session?.user) {
    setLoginView(false);
    say("loginMessage", "تم تسجيل الخروج.");

  } else if (event === "INITIAL_SESSION") {
    window.setTimeout(() => showSession(), 0);
  }
});

  $("saveOrderStatus").addEventListener("click", async () => {
    
    if (!selectedOrder) {
      say("orderDetailMessage", "لم يتم تحديد طلب.", true);
      return;
    }

    const btn = $("saveOrderStatus");
    const newStatus = $("orderStatus").value;

    btn.disabled = true;
    say("orderDetailMessage", "جارٍ حفظ حالة الطلب...");

    try {
      const { data, error } = await db
        .from("orders")
        .update({ status: newStatus })
        .eq("id", selectedOrder.id)
        .select("id,status")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        throw new Error("لم يتم تحديث الطلب. تحقق من صلاحيات التعديل في Supabase.");
      }

      selectedOrder.status = data.status;

      const existing = orders.find(
        o => String(o.id) === String(data.id)
      );
      if (existing) existing.status = data.status;

      say("orderDetailMessage", "تم حفظ حالة الطلب بنجاح.");

      await loadOrders();
      await loadStats();

    } catch (e) {
      say("orderDetailMessage", errorText(e), true);
    } finally {
      btn.disabled = false;
    }
  });

showSession();

})();
                      
