const { createClient } = supabase;
const db = createClient(window.SUPABASE_URL, window.SUPABASE_PUBLISHABLE_KEY);
const $ = id => document.getElementById(id);
const money = n => new Intl.NumberFormat("ar-IQ").format(Number(n || 0)) + " د.ع";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let products = [], orders = [], selectedOrder = null;

async function isAdmin() {
  const { data: { user } } = await db.auth.getUser();
  if (!user) return false;
  const { data, error } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (error) throw error;
  return data?.role === "admin";
}
async function showSession() {
  try {
    const ok = await isAdmin();
    $("loginPanel").hidden = ok;
    $("dashboard").hidden = !ok;
    $("logoutBtn").hidden = !ok;
    if (ok) { await Promise.all([loadProducts(), loadOrders()]); }
    else {
      const { data: { user } } = await db.auth.getUser();
      if (user) $("loginMessage").textContent = "هذا الحساب ليس لديه صلاحية مدير. اطلب تفعيل دور admin من إعدادات قاعدة البيانات.";
    }
  } catch (e) {
    $("loginMessage").textContent = "تعذّر التحقق من صلاحية المدير: " + e.message;
  }
}
async function loadProducts() {
  const { data, error } = await db.from("products").select("id,name,price,image_url,stock,active,created_at").order("created_at", {ascending:false});
  if (error) { $("productMessage").textContent = error.message; return; }
  products = data || [];
  $("productCount").textContent = products.length;
  $("productsTable").innerHTML = products.map(p => `<tr>
    <td>${esc(p.name)}</td><td>${money(p.price)}</td><td>${p.stock ?? "—"}</td>
    <td>${p.active ? "ظاهر" : "مخفي"}</td>
    <td class="action-cell"><button class="small-btn" data-edit="${p.id}">تعديل</button><button class="small-btn danger" data-delete="${p.id}">حذف</button></td>
  </tr>`).join("") || `<tr><td colspan="5">لا توجد منتجات بعد.</td></tr>`;
}
async function loadOrders() {
  const { data, error } = await db.from("orders").select("id,order_code,customer_name,customer_phone,district,address,note,subtotal,total,status,created_at,order_items(id,product_name,unit_price,quantity)").order("created_at", {ascending:false}).limit(100);
  if (error) { $("orderMessage").textContent = error.message; return; }
  orders = data || [];
  $("orderCount").textContent = orders.length;
  $("ordersTable").innerHTML = orders.map(o => `<tr>
    <td>${esc(o.order_code)}</td><td>${esc(o.customer_name)}</td><td>${esc(o.customer_phone)}</td>
    <td>${money(o.total)}</td><td>${esc(o.status)}</td><td><button class="small-btn" data-order="${o.id}">عرض</button></td>
  </tr>`).join("") || `<tr><td colspan="6">لا توجد طلبات بعد.</td></tr>`;
}
$("loginBtn").addEventListener("click", async () => {
  $("loginMessage").textContent = "جارٍ تسجيل الدخول…";
  const { error } = await db.auth.signInWithPassword({email:$("adminEmail").value.trim(),password:$("adminPassword").value});
  if (error) { $("loginMessage").textContent = error.message; return; }
  await showSession();
});
$("logoutBtn").addEventListener("click", async () => { await db.auth.signOut(); $("dashboard").hidden = true; $("loginPanel").hidden = false; $("logoutBtn").hidden = true; });
$("productForm").addEventListener("submit", async e => {
  e.preventDefault(); $("productMessage").textContent = "جارٍ إضافة المنتج…";
  const row = {name:$("pName").value.trim(),price:Number($("pPrice").value),stock:$("pStock").value === "" ? null : Number($("pStock").value),image_url:$("pImage").value.trim() || null,active:$("pActive").checked};
  const { error } = await db.from("products").insert(row);
  $("productMessage").textContent = error ? "لم تتم الإضافة: " + error.message : "تمت إضافة المنتج بنجاح.";
  if (!error) { $("productForm").reset(); $("pActive").checked = true; $("pStock").value = 0; await loadProducts(); }
});
$("productsTable").addEventListener("click", async e => {
  const edit = e.target.closest("[data-edit]"), del = e.target.closest("[data-delete]");
  if (edit) {
    const p = products.find(x => x.id === edit.dataset.edit); if (!p) return;
    $("editId").value=p.id; $("editName").value=p.name; $("editPrice").value=p.price;
    $("editStock").value=p.stock ?? ""; $("editImage").value=p.image_url || ""; $("editActive").checked=p.active;
    $("editMessage").textContent=""; $("editDialog").showModal();
  }
  if (del) {
    const p = products.find(x => x.id === del.dataset.delete); if (!p || !confirm(`هل تريد حذف المنتج "${p.name}"؟`)) return;
    const { error } = await db.from("products").delete().eq("id",p.id);
    $("productMessage").textContent = error ? "تعذّر الحذف: "+error.message : "تم حذف المنتج.";
    await loadProducts();
  }
});
$("editForm").addEventListener("submit", async e => {
  e.preventDefault();
  const id=$("editId").value, changes={name:$("editName").value.trim(),price:Number($("editPrice").value),stock:$("editStock").value===""?null:Number($("editStock").value),image_url:$("editImage").value.trim()||null,active:$("editActive").checked};
  const { error } = await db.from("products").update(changes).eq("id",id);
  $("editMessage").textContent = error ? error.message : "تم حفظ التعديلات.";
  if (!error) { $("editDialog").close(); await loadProducts(); }
});
$("ordersTable").addEventListener("click", e => {
  const b=e.target.closest("[data-order]"); if(!b) return;
  selectedOrder=orders.find(o=>o.id===b.dataset.order); if(!selectedOrder) return;
  $("orderTitle").textContent="طلب "+selectedOrder.order_code;
  $("orderStatus").value=selectedOrder.status;
  const lines=(selectedOrder.order_items||[]).map(i=>`<li>${esc(i.product_name)} — ${i.quantity} × ${money(i.unit_price)}</li>`).join("");
  $("orderDetails").innerHTML=`<p><b>الزبون:</b> ${esc(selectedOrder.customer_name)}</p><p><b>الهاتف:</b> ${esc(selectedOrder.customer_phone)}</p><p><b>المنطقة:</b> ${esc(selectedOrder.district)}</p><p><b>العنوان:</b> ${esc(selectedOrder.address)}</p><p><b>ملاحظة:</b> ${esc(selectedOrder.note||"لا توجد")}</p><ul>${lines}</ul><p><b>الإجمالي:</b> ${money(selectedOrder.total)}</p>`;
  $("orderDetailMessage").textContent=""; $("orderDialog").showModal();
});
$("saveOrderStatus").addEventListener("click", async()=>{
  if(!selectedOrder) return;
  const {error}=await db.from("orders").update({status:$("orderStatus").value}).eq("id",selectedOrder.id);
  $("orderDetailMessage").textContent=error ? error.message : "تم تحديث حالة الطلب.";
  if(!error) await loadOrders();
});
$("closeOrderDialog").addEventListener("click",()=> $("orderDialog").close());
$("refreshProducts").addEventListener("click",loadProducts);
$("refreshOrders").addEventListener("click",loadOrders);
db.auth.onAuthStateChange(() => setTimeout(showSession,0));
showSession();