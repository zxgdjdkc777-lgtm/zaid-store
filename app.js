const { createClient } = supabase;
const db = createClient(window.SUPABASE_URL, window.SUPABASE_PUBLISHABLE_KEY);

const $ = (id) => document.getElementById(id);
let products = [];
let cart = [];
let currentUser = null;
let authMode = "login";
const money = (n) => new Intl.NumberFormat("ar-SY").format(Number(n || 0)) + " ل.س";
const escapeHtml = (s="") => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function productCard(p) {
  const img = p.image_url ? `<img src="${escapeHtml(p.image_url)}" alt="${escapeHtml(p.name)}" loading="lazy">` : `<div class="product-placeholder">Z</div>`;
  return `<article class="product-card">${img}<div class="product-info"><h3>${escapeHtml(p.name)}</h3><p>${escapeHtml(p.description || "منتج مميز من متجر زيد")}</p><strong>${money(p.price)}</strong><button class="add-btn" data-add="${p.id}">＋ أضف إلى السلة</button></div></article>`;
}
async function loadProducts() {
  $("productStatus").textContent = "جارٍ تحميل المنتجات…";
  const { data, error } = await db.from("products").select("id,name,price,image_url,stock,active").eq("active", true).order("created_at", { ascending: false });
  if (error) {
    $("productStatus").textContent = "تعذّر تحميل المنتجات";
    $("emptyState").hidden = false;
    $("emptyState").textContent = "حدث خطأ في تحميل المنتجات: " + error.message;
    return;
  }
  products = data || [];
  $("productStatus").textContent = `${products.length} منتج`;
  $("productsGrid").innerHTML = products.map(productCard).join("");
  $("emptyState").hidden = products.length > 0;
}
function renderCart() {
  $("cartCount").textContent = cart.reduce((n,x)=>n+x.qty,0);
  $("cartItems").innerHTML = cart.length ? cart.map(x => `<div class="cart-row"><div><b>${escapeHtml(x.name)}</b><small>${money(x.price)} × ${x.qty}</small></div><div class="qty"><button data-qty="${x.id}" data-delta="-1">−</button><b>${x.qty}</b><button data-qty="${x.id}" data-delta="1">+</button></div></div>`).join("") : `<p class="muted">السلة فارغة حاليًا.</p>`;
  $("cartTotal").textContent = money(cart.reduce((n,x)=>n+x.price*x.qty,0));
}
function openCart(){ $("cartDrawer").classList.add("open"); $("backdrop").classList.add("show"); }
function closeDrawers(){ $("cartDrawer").classList.remove("open"); $("backdrop").classList.remove("show"); }
function openAuth(){ $("authMessage").textContent=""; $("authDialog").showModal(); }
function setAuthMode(mode) {
  authMode = mode;
  $("authTitle").textContent = mode === "login" ? "تسجيل الدخول" : "إنشاء حساب";
  $("authSubmit").textContent = mode === "login" ? "دخول" : "إنشاء الحساب";
  $("nameField").hidden = mode === "login";
  $("toggleAuth").textContent = mode === "login" ? "ليس لديك حساب؟ أنشئ حسابًا" : "لديك حساب؟ سجّل الدخول";
}
async function refreshUser() {
  const { data } = await db.auth.getUser();
  currentUser = data.user;
  $("accountBtn").textContent = currentUser ? "✓" : "♙";
  const adminLink = $("adminLink");
  if (adminLink) {
    adminLink.hidden = true;
    if (currentUser) {
      const { data: profile } = await db.from("profiles").select("role").eq("id", currentUser.id).maybeSingle();
      adminLink.hidden = profile?.role !== "admin";
    }
  }
}
$("productsGrid").addEventListener("click", e => {
  const btn = e.target.closest("[data-add]");
  if (!btn) return;
  const p = products.find(x => String(x.id) === btn.dataset.add);
  if (!p) return;
  const item = cart.find(x => String(x.id) === String(p.id));
  item ? item.qty++ : cart.push({id:p.id,name:p.name,price:Number(p.price),qty:1});
  renderCart(); btn.textContent = "تمت الإضافة ✓"; setTimeout(()=>btn.textContent="＋ أضف إلى السلة",900);
});
$("cartItems").addEventListener("click", e => {
  const b = e.target.closest("[data-qty]"); if (!b) return;
  const item = cart.find(x=>String(x.id)===b.dataset.qty); if (!item) return;
  item.qty += Number(b.dataset.delta); if (item.qty <= 0) cart = cart.filter(x=>x!==item);
  renderCart();
});
$("cartBtn").addEventListener("click",openCart);
$("backdrop").addEventListener("click",closeDrawers);
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",closeDrawers));
$("accountBtn").addEventListener("click", async()=>{await refreshUser(); openAuth();});
$("toggleAuth").addEventListener("click",()=>setAuthMode(authMode==="login"?"signup":"login"));
$("authSubmit").addEventListener("click", async()=>{
  const email=$("email").value.trim(), password=$("password").value;
  $("authMessage").textContent="جارٍ التنفيذ…";
  let result;
  if(authMode==="login") result=await db.auth.signInWithPassword({email,password});
  else result=await db.auth.signUp({email,password,options:{data:{full_name:$("fullName").value.trim()}}});
  $("authMessage").textContent=result.error ? result.error.message : (authMode==="signup" ? "تم إنشاء الحساب. إذا كان تأكيد البريد مفعّلًا، افتح رسالة التأكيد ثم سجّل الدخول." : "تم تسجيل الدخول بنجاح.");
  if(!result.error){ await refreshUser(); if(authMode==="login") setTimeout(()=>$("authDialog").close(),700); }
});
$("checkoutBtn").addEventListener("click", async()=>{
  if(!cart.length) return;
  await refreshUser();
  closeDrawers();
  if(!currentUser){ openAuth(); $("authMessage").textContent="سجّل الدخول أولًا لإتمام الطلب."; return; }
  $("checkoutMessage").textContent="";
  $("checkoutDialog").showModal();
});
$("placeOrderBtn").addEventListener("click", async()=>{
  await refreshUser();
  if(!currentUser){ $("checkoutMessage").textContent="يرجى تسجيل الدخول أولًا."; return; }
  const customerName=$("customerName").value.trim(), customerPhone=$("customerPhone").value.trim(), district=$("district").value.trim(), address=$("address").value.trim();
  if(!customerName||!customerPhone||!district||!address){$("checkoutMessage").textContent="يرجى تعبئة الحقول المطلوبة.";return;}
  $("checkoutMessage").textContent="جارٍ إرسال الطلب…";
  const subtotal=cart.reduce((n,x)=>n+x.price*x.qty,0);
  const orderCode="ZS-"+Date.now().toString().slice(-8);
  const {data:order,error}=await db.from("orders").insert({order_code:orderCode,customer_id:currentUser.id,customer_name:customerName,customer_phone:customerPhone,district,address,note:$("note").value.trim()||null,subtotal,delivery_fee:0,total:subtotal,status:"طلب جديد",payment_method:"cash_on_delivery"}).select("id").single();
  if(error){$("checkoutMessage").textContent="لم يتم حفظ الطلب: "+error.message;return;}
  const rows=cart.map(x=>({order_id:order.id,product_id:x.id,product_name:x.name,unit_price:x.price,quantity:x.qty}));
  const {error:itemError}=await db.from("order_items").insert(rows);
  if(itemError){$("checkoutMessage").textContent="تم إنشاء الطلب لكن تعذّر حفظ تفاصيله: "+itemError.message;return;}
  $("checkoutMessage").textContent=`تم استلام طلبك بنجاح. رقم الطلب: ${orderCode}`;
  cart=[];renderCart();setTimeout(()=>$("checkoutDialog").close(),2200);
});
$("year").textContent=new Date().getFullYear();
setAuthMode("login"); renderCart(); refreshUser(); loadProducts();