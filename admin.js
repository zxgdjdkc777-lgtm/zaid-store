const { createClient } = supabase;
const db = createClient(window.SUPABASE_URL, window.SUPABASE_PUBLISHABLE_KEY);
const $ = id => document.getElementById(id);
const money = n => new Intl.NumberFormat("ar-SY").format(Number(n || 0)) + " ل.س";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let products = [];
let orders = [];
let banners = [];
let selectedOrder = null;

async function isAdmin() {
  const { data: { user } } = await db.auth.getUser();
  if (!user) return false;

  const { data, error } = await db.from("profiles")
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

    if (ok) {
      await loadProducts();
      await Promise.all([
        loadOrders(),
        loadBanners()
      ]);
    } else {
      const { data: { user } } = await db.auth.getUser();

      if (user) {
        $("loginMessage").textContent =
          "هذا الحساب ليس لديه صلاحية مدير.";
      }
    }
  } catch (e) {
    $("loginMessage").textContent =
      "تعذّر التحقق من صلاحية المدير: " + e.message;
  }
}

async function uploadProductImage(file) {
  if (!file) return null;

  if (!file.type.startsWith("image/")) {
    throw new Error("يرجى اختيار ملف صورة.");
  }

  if (file.size > 5 * 1024 * 1024) {
    throw new Error("حجم الصورة يجب ألا يتجاوز 5 ميغابايت.");
  }

  const ext = (file.name.split(".").pop() || "jpg")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "") || "jpg";

  const path = `${Date.now()}-${crypto.randomUUID()}.${ext}`;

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

async function loadProducts() {
  const { data, error } = await db.from("products")
    .select("id,name,price,image_url,stock,active,created_at")
    .order("created_at", { ascending: false });

  if (error) {
    $("productMessage").textContent = error.message;
    return;
  }

  products = data || [];

  $("productCount").textContent = products.length;

  $("productsTable").innerHTML = products.map(p => `<tr>
    <td>${esc(p.name)}</td>
    <td>${money(p.price)}</td>
    <td>${p.stock ?? "—"}</td>
    <td>${p.active ? "ظاهر" : "مخفي"}</td>
    <td class="action-cell">
      <button class="small-btn" data-edit="${p.id}">تعديل</button>
      <button class="small-btn danger" data-delete="${p.id}">حذف</button>
    </td>
  </tr>`).join("") || `<tr><td colspan="5">لا توجد منتجات بعد.</td></tr>`;

  fillBannerProducts();
  renderBanners();
}

function fillBannerProducts() {
  const select = $("bannerProduct");
  const current = select.value;

  select.innerHTML =
    `<option value="">إعلان مستقل بدون منتج</option>` +
    products.map(p =>
      `<option value="${p.id}">${esc(p.name)} — ${money(p.price)}${p.active ? "" : " (مخفي)"}</option>`
    ).join("");

  select.value = current;
}

async function loadBanners() {
  const { data, error } = await db.from("store_banners")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    $("bannerMessage").textContent =
      "تعذّر تحميل الإعلانات: " + error.message;
    return;
  }

  banners = data || [];
  renderBanners();
}

function renderBanners() {
  $("bannerCount").textContent = banners.length;

  $("bannersTable").innerHTML = banners.map(b => {
    const p = products.find(x => x.id === b.product_id);

    return `<tr>
      <td>${esc(b.title)}</td>
      <td>${esc(p?.name || "إعلان مستقل")}</td>
      <td>${esc(b.duration)} ثانية</td>
      <td>${esc(b.sort_order)}</td>
      <td>${b.active ? "ظاهر" : "مخفي"}</td>
      <td class="action-cell">
        <button class="small-btn" data-banner-edit="${b.id}">تعديل</button>
        <button class="small-btn" data-banner-toggle="${b.id}">${b.active ? "إخفاء" : "إظهار"}</button>
        <button class="small-btn danger" data-banner-delete="${b.id}">حذف</button>
      </td>
    </tr>`;
  }).join("") || `<tr><td colspan="6">لا توجد إعلانات بعد.</td></tr>`;
}

function resetBannerForm() {
  $("bannerForm").reset();
  $("bannerId").value = "";
  $("bannerDuration").value = 4;
  $("bannerSort").value = 0;
  $("bannerActive").checked = true;
  $("saveBannerBtn").textContent = "حفظ الإعلان";
  $("cancelBannerEdit").hidden = true;
}

$("bannerForm").addEventListener("submit", async e => {
  e.preventDefault();

  $("bannerMessage").textContent = "جارٍ حفظ الإعلان…";
  $("saveBannerBtn").disabled = true;

  try {
    const id = $("bannerId").value;
    const productId = $("bannerProduct").value || null;
    const file = $("bannerImageFile").files[0];

    const row = {
      title: $("bannerTitle").value.trim(),
      description: $("bannerDescription").value.trim(),
      product_id: productId,
      duration: Number($("bannerDuration").value),
      sort_order: Number($("bannerSort").value),
      active: $("bannerActive").checked
    };

    if (!row.title) {
      throw new Error("اكتب عنوان الإعلان.");
    }

    if (!Number.isInteger(row.duration) ||
        row.duration < 2 ||
        row.duration > 30) {
      throw new Error("مدة العرض يجب أن تكون بين 2 و30 ثانية.");
    }

    if (!Number.isInteger(row.sort_order) ||
        row.sort_order < 0) {
      throw new Error("ترتيب الإعلان غير صالح.");
    }

    if (file) {
      row.image_url = await uploadProductImage(file);
    }

    let result;

    if (id) {
      result = await db.from("store_banners")
        .update(row)
        .eq("id", id)
        .select("id")
        .single();
    } else {
      result = await db.from("store_banners")
        .insert(row)
        .select("id")
        .single();
    }

    if (result.error) throw result.error;

    resetBannerForm();

    $("bannerMessage").textContent =
      "تم حفظ الإعلان بنجاح.";

    await loadBanners();

  } catch (error) {
    $("bannerMessage").textContent =
      "تعذّر حفظ الإعلان: " + error.message;
  } finally {
    $("saveBannerBtn").disabled = false;
  }
});

$("bannersTable").addEventListener("click", async e => {
  const edit = e.target.closest("[data-banner-edit]");
  const toggle = e.target.closest("[data-banner-toggle]");
  const del = e.target.closest("[data-banner-delete]");

  if (edit) {
    const b = banners.find(x => x.id === edit.dataset.bannerEdit);
    if (!b) return;

    $("bannerId").value = b.id;
    $("bannerTitle").value = b.title;
    $("bannerDescription").value = b.description || "";
    $("bannerProduct").value = b.product_id || "";
    $("bannerDuration").value = b.duration;
    $("bannerSort").value = b.sort_order;
    $("bannerActive").checked = b.active;
    $("bannerImageFile").value = "";

    $("saveBannerBtn").textContent = "حفظ التعديلات";
    $("cancelBannerEdit").hidden = false;
    $("bannerMessage").textContent = "";

    $("bannerForm").scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }

  if (toggle) {
    const b = banners.find(x => x.id === toggle.dataset.bannerToggle);
    if (!b) return;

    toggle.disabled = true;

    try {
      const { error } = await db.from("store_banners")
        .update({ active: !b.active })
        .eq("id", b.id)
        .select("id")
        .single();

      if (error) throw error;

      $("bannerMessage").textContent =
        b.active ? "تم إخفاء الإعلان." : "تم إظهار الإعلان.";

      await loadBanners();
    } catch (error) {
      $("bannerMessage").textContent = error.message;
    } finally {
      toggle.disabled = false;
    }
  }

  if (del) {
    const b = banners.find(x => x.id === del.dataset.bannerDelete);
    if (!b) return;

    if (!confirm(`هل تريد حذف الإعلان "${b.title}"؟`)) return;

    del.disabled = true;

    try {
      const { error } = await db.from("store_banners")
        .delete()
        .eq("id", b.id)
        .select("id")
        .single();

      if (error) throw error;

      if ($("bannerId").value === b.id) {
        resetBannerForm();
      }

      $("bannerMessage").textContent = "تم حذف الإعلان.";
      await loadBanners();

    } catch (error) {
      $("bannerMessage").textContent =
        "تعذّر حذف الإعلان: " + error.message;
    } finally {
      del.disabled = false;
    }
  }
});

$("cancelBannerEdit").addEventListener("click", () => {
  resetBannerForm();
  $("bannerMessage").textContent = "";
});

$("refreshBanners").addEventListener("click", loadBanners);

async function loadOrders() {
  const { data, error } = await db.from("orders")
    .select("id,order_code,customer_name,customer_phone,district,address,note,subtotal,total,status,created_at,order_items(id,product_name,unit_price,quantity)")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    $("orderMessage").textContent = error.message;
    return;
  }

  orders = data || [];
  $("orderCount").textContent = orders.length;

  $("ordersTable").innerHTML = orders.map(o => `<tr>
    <td>${esc(o.order_code)}</td>
    <td>${esc(o.customer_name)}</td>
    <td>${esc(o.customer_phone)}</td>
    <td>${money(o.total)}</td>
    <td>${esc(o.status)}</td>
    <td><button class="small-btn" data-order="${o.id}">عرض</button></td>
  </tr>`).join("") || `<tr><td colspan="6">لا توجد طلبات بعد.</td></tr>`;
}

$("loginBtn").addEventListener("click", async () => {
  $("loginMessage").textContent = "جارٍ تسجيل الدخول…";

  const { error } = await db.auth.signInWithPassword({
    email: $("adminEmail").value.trim(),
    password: $("adminPassword").value
  });

  if (error) {
    $("loginMessage").textContent = error.message;
    return;
  }

  await showSession();
});

$("logoutBtn").addEventListener("click", async () => {
  await db.auth.signOut();
  $("dashboard").hidden = true;
  $("loginPanel").hidden = false;
  $("logoutBtn").hidden = true;
});

$("productForm").addEventListener("submit", async e => {
  e.preventDefault();

  $("productMessage").textContent = "جارٍ إضافة المنتج…";

  try {
    const imageUrl = await uploadProductImage($("pImageFile").files[0]);

    const row = {
      name: $("pName").value.trim(),
      price: Number($("pPrice").value),
      stock: $("pStock").value === "" ? null : Number($("pStock").value),
      image_url: imageUrl,
      active: $("pActive").checked
    };

    const { error } = await db.from("products").insert(row);

    $("productMessage").textContent = error
      ? "لم تتم الإضافة: " + error.message
      : "تمت إضافة المنتج بنجاح.";

    if (!error) {
      $("productForm").reset();
      $("pActive").checked = true;
      $("pStock").value = 0;
      await loadProducts();
    }
  } catch (error) {
    $("productMessage").textContent =
      "تعذرت إضافة المنتج: " + error.message;
  }
});

$("productsTable").addEventListener("click", async e => {
  const edit = e.target.closest("[data-edit]");
  const del = e.target.closest("[data-delete]");

  if (edit) {
    const p = products.find(x => x.id === edit.dataset.edit);
    if (!p) return;

    $("editId").value = p.id;
    $("editName").value = p.name;
    $("editPrice").value = p.price;
    $("editStock").value = p.stock ?? "";
    $("editImageFile").value = "";
    $("editActive").checked = p.active;
    $("editMessage").textContent = "";
    $("editDialog").showModal();
  }

  if (del) {
    const p = products.find(x => x.id === del.dataset.delete);
    if (!p) return;

    if (!confirm(`هل تريد إزالة المنتج "${p.name}" من المتجر؟ سيتم إخفاؤه إذا كان مرتبطًا بطلبات سابقة.`)) return;

    del.disabled = true;

    try {
      const { data, error } = await db.from("products")
        .delete()
        .eq("id", p.id)
        .select("id");

      if (error && error.code === "23503") {
        const { data: updated, error: hideError } = await db
          .from("products")
          .update({ active: false })
          .eq("id", p.id)
          .select("id,active");

        if (hideError) throw hideError;

        if (!updated?.length || updated[0].active !== false) {
          throw new Error("لم يتم إخفاء المنتج. تحقق من الصلاحيات.");
        }

        $("productMessage").textContent =
          "تم إخفاء المنتج مع الحفاظ على الطلبات السابقة.";

      } else if (error) {
        throw error;

      } else if (!data?.length) {
        throw new Error("لم يتم حذف المنتج. تحقق من الصلاحيات.");

      } else {
        $("productMessage").textContent =
          "تم حذف المنتج نهائيًا.";
      }

      await loadProducts();
      await loadBanners();

    } catch (error) {
      $("productMessage").textContent =
        "تعذّر إزالة المنتج: " + error.message;
    } finally {
      del.disabled = false;
    }
  }
});

$("editForm").addEventListener("submit", async e => {
  e.preventDefault();

  try {
    const id = $("editId").value;

    const changes = {
      name: $("editName").value.trim(),
      price: Number($("editPrice").value),
      stock: $("editStock").value === "" ? null : Number($("editStock").value),
      active: $("editActive").checked
    };

    const file = $("editImageFile").files[0];

    if (file) {
      changes.image_url = await uploadProductImage(file);
    }

    const { error } = await db.from("products")
      .update(changes)
      .eq("id", id)
      .select("id")
      .single();

    $("editMessage").textContent = error
      ? error.message
      : "تم حفظ التعديلات.";

    if (!error) {
      $("editDialog").close();
      await loadProducts();
    }

  } catch (error) {
    $("editMessage").textContent = error.message;
  }
});

$("ordersTable").addEventListener("click", e => {
  const b = e.target.closest("[data-order]");
  if (!b) return;

  selectedOrder = orders.find(o => o.id === b.dataset.order);
  if (!selectedOrder) return;

  $("orderTitle").textContent = "طلب " + selectedOrder.order_code;
  $("orderStatus").value = selectedOrder.status;

  const lines = (selectedOrder.order_items || []).map(i =>
    `<li>${esc(i.product_name)} — ${i.quantity} × ${money(i.unit_price)}</li>`
  ).join("");

  $("orderDetails").innerHTML = `
    <p><b>الزبون:</b> ${esc(selectedOrder.customer_name)}</p>
    <p><b>الهاتف:</b> ${esc(selectedOrder.customer_phone)}</p>
    <p><b>المنطقة:</b> ${esc(selectedOrder.district)}</p>
    <p><b>العنوان:</b> ${esc(selectedOrder.address)}</p>
    <p><b>ملاحظة:</b> ${esc(selectedOrder.note || "لا توجد")}</p>
    <ul>${lines}</ul>
    <p><b>الإجمالي:</b> ${money(selectedOrder.total)}</p>
  `;

  $("orderDetailMessage").textContent = "";
  $("orderDialog").showModal();
});

$("saveOrderStatus").addEventListener("click", async () => {
  if (!selectedOrder) return;

  const { error } = await db.from("orders")
    .update({ status: $("orderStatus").value })
    .eq("id", selectedOrder.id)
    .select("id")
    .single();

  $("orderDetailMessage").textContent = error
    ? error.message
    : "تم تحديث حالة الطلب.";

  if (!error) await loadOrders();
});

$("closeOrderDialog").addEventListener("click", () => {
  $("orderDialog").close();
});

$("refreshProducts").addEventListener("click", loadProducts);
$("refreshOrders").addEventListener("click", loadOrders);

db.auth.onAuthStateChange(() => setTimeout(showSession, 0));

showSession();
