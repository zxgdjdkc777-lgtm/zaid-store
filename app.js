const { createClient } = supabase;
const db = createClient(window.SUPABASE_URL, window.SUPABASE_PUBLISHABLE_KEY);
const $ = id => document.getElementById(id);
let products = [], cart = [], currentUser = null, authMode = 'login';
const money = n => new Intl.NumberFormat('ar-SY').format(Number(n || 0)) + ' ل.س';
const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').trim();
// البحث والخصومات
const search = document.createElement('input');
search.type='search'; search.id='productSearch'; search.placeholder='ابحث عن منتج...'; search.setAttribute('aria-label','البحث عن منتج');
search.style.cssText='width:100%;padding:14px;margin:12px 0 20px;border:1px solid #ded5ed;border-radius:12px;font:inherit;background:white;color:#24183c';
$('productsGrid').before(search);
function productCard(p){
 const discount=p.old_price!=null && Number(p.old_price)>Number(p.price) && Number(p.old_price)>0;
 const img=p.image_url?`<img src="${escapeHtml(p.image_url)}" alt="${escapeHtml(p.name)}" loading="lazy">`:'<div class="product-placeholder">Z</div>';
 return `<article class="product-card" data-product-card="${escapeHtml(p.id)}">${img}<div class="product-info"><h3>${escapeHtml(p.name)}</h3><p>منتج مميز من متجر زيد</p>${discount?`<div><del style="color:#777">${money(p.old_price)}</del> <span style="color:#167343;font-weight:bold">خصم ${Math.round(100*(1-Number(p.price)/Number(p.old_price)))}%</span></div>`:''}<strong>${money(p.price)}</strong><button class="add-btn" data-add="${escapeHtml(p.id)}">＋ أضف إلى السلة</button></div></article>`;
}
function renderProducts(){
 const q=norm(search.value); const list=products.filter(p=>norm(p.name).includes(q));
 $('productsGrid').innerHTML=list.map(productCard).join(''); $('productStatus').textContent=`${list.length} منتج`;
 $('emptyState').hidden=!!list.length; $('emptyState').textContent=q?'لا توجد نتائج مطابقة للبحث.':'لا توجد منتجات معروضة حاليًا.';
}
search.addEventListener('input',renderProducts);
async function loadProducts(){
 $('productStatus').textContent='جارٍ تحميل المنتجات…';
 const {data,error}=await db.from('products').select('id,name,price,old_price,image_url,stock,active').eq('active',true).order('created_at',{ascending:false});
 if(error){$('productStatus').textContent='تعذّر تحميل المنتجات';$('emptyState').hidden=false;$('emptyState').textContent=error.message;return;}
 products=data||[];renderProducts();
}
// السلة
function renderCart(){
 $('cartCount').textContent=cart.reduce((n,x)=>n+x.qty,0);
 $('cartItems').innerHTML=cart.length?cart.map(x=>`<div class="cart-row"><div><b>${escapeHtml(x.name)}</b><small>${money(x.price)} × ${x.qty}</small></div><div class="qty"><button data-qty="${escapeHtml(x.id)}" data-delta="-1">−</button><b>${x.qty}</b><button data-qty="${escapeHtml(x.id)}" data-delta="1">+</button></div></div>`).join(''):'<p class="muted">السلة فارغة حاليًا.</p>';
 $('cartTotal').textContent=money(cart.reduce((n,x)=>n+x.price*x.qty,0));
}
function openCart(){$('cartDrawer').classList.add('open');$('backdrop').classList.add('show');}
function closeDrawers(){$('cartDrawer').classList.remove('open');$('backdrop').classList.remove('show');}
$('productsGrid').addEventListener('click',e=>{const b=e.target.closest('[data-add]');if(!b)return;const p=products.find(x=>String(x.id)===b.dataset.add);if(!p)return;const item=cart.find(x=>x.id===p.id);if(item)item.qty++;else cart.push({id:p.id,name:p.name,price:Number(p.price),qty:1});renderCart();b.textContent='تمت الإضافة ✓';setTimeout(()=>b.textContent='＋ أضف إلى السلة',900);});
$('cartItems').addEventListener('click',e=>{const b=e.target.closest('[data-qty]');if(!b)return;const item=cart.find(x=>String(x.id)===b.dataset.qty);if(!item)return;item.qty+=Number(b.dataset.delta);if(item.qty<=0)cart=cart.filter(x=>x!==item);renderCart();});
$('cartBtn').addEventListener('click',openCart);$('backdrop').addEventListener('click',closeDrawers);document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeDrawers));
// الحساب وطلباتي
function openAuth(){$('authMessage').textContent='';if(!$('authDialog').open)$('authDialog').showModal();}
function setAuthMode(mode){authMode=mode;$('authTitle').textContent=mode==='login'?'تسجيل الدخول':'إنشاء حساب';$('authSubmit').textContent=mode==='login'?'دخول':'إنشاء الحساب';$('nameField').hidden=mode==='login';$('toggleAuth').textContent=mode==='login'?'ليس لديك حساب؟ أنشئ حسابًا':'لديك حساب؟ سجّل الدخول';}
const accountDialog=document.createElement('dialog');accountDialog.id='myOrdersDialog';accountDialog.innerHTML=`<div class="dialog-card" style="max-height:85vh;overflow:auto"><button type="button" class="close-btn dialog-close" id="closeMyOrders">×</button><span class="eyebrow">حسابي</span><h2>طلباتي</h2><p id="accountEmail" class="muted"></p><button type="button" class="gold-btn" id="refreshMyOrders">تحديث الطلبات</button><div id="myOrdersList" aria-live="polite"></div><button type="button" class="text-btn" id="customerLogout">تسجيل الخروج</button></div>`;document.body.append(accountDialog);
let ordersRequest=0;
async function refreshUser(){const {data}=await db.auth.getUser();currentUser=data?.user||null;$('accountBtn').textContent=currentUser?'طلباتي':'♙';$('accountBtn').setAttribute('aria-label',currentUser?'طلباتي':'الحساب');const link=$('adminLink');if(link){link.hidden=true;if(currentUser){const id=currentUser.id;const {data:profile}=await db.from('profiles').select('role').eq('id',id).maybeSingle();if(currentUser?.id===id)link.hidden=profile?.role!=='admin';}}}
async function loadMyOrders(){const request=++ordersRequest;const list=$('myOrdersList');list.textContent='جارٍ تحميل الطلبات…';await refreshUser();if(request!==ordersRequest)return;if(!currentUser){list.textContent='سجّل الدخول أولاً.';return;}const id=currentUser.id;$('accountEmail').textContent=currentUser.email||'';const {data,error}=await db.from('orders').select('id,order_code,total,status,created_at,order_items(product_name,quantity,unit_price)').eq('customer_id',id).order('created_at',{ascending:false}).limit(100);if(request!==ordersRequest||currentUser?.id!==id)return;if(error){list.textContent='تعذّر تحميل الطلبات: '+error.message;return;}list.innerHTML=(data||[]).map(o=>`<article style="border:1px solid #ded5ed;border-radius:12px;padding:12px;margin:12px 0"><b>${escapeHtml(o.order_code)}</b><p>الحالة: <strong>${escapeHtml(o.status)}</strong></p><small>${escapeHtml(new Date(o.created_at).toLocaleString('ar-SY'))}</small><ul>${(o.order_items||[]).map(i=>`<li>${escapeHtml(i.product_name)} × ${escapeHtml(i.quantity)} — ${money(i.unit_price)}</li>`).join('')}</ul><b>المجموع: ${money(o.total)}</b></article>`).join('')||'<p>لا توجد طلبات حتى الآن.</p>';}
$('closeMyOrders').onclick=()=>accountDialog.close();$('refreshMyOrders').onclick=loadMyOrders;
$('customerLogout').onclick=async()=>{const {error}=await db.auth.signOut();if(error){$('myOrdersList').textContent=error.message;return;}ordersRequest++;$('myOrdersList').textContent='';$('accountEmail').textContent='';accountDialog.close();await refreshUser();};
$('accountBtn').addEventListener('click',async()=>{await refreshUser();if(!currentUser){openAuth();return;}if(!accountDialog.open)accountDialog.showModal();await loadMyOrders();});
$('toggleAuth').addEventListener('click',()=>setAuthMode(authMode==='login'?'signup':'login'));
$('authSubmit').addEventListener('click',async()=>{const email=$('email').value.trim(),password=$('password').value;const btn=$('authSubmit');btn.disabled=true;$('authMessage').textContent='جارٍ التنفيذ…';try{const result=authMode==='login'?await db.auth.signInWithPassword({email,password}):await db.auth.signUp({email,password,options:{data:{full_name:$('fullName').value.trim()}}});$('authMessage').textContent=result.error?result.error.message:authMode==='signup'?'تم إنشاء الحساب. تحقق من بريدك إذا كان التأكيد مطلوبًا.':'تم تسجيل الدخول بنجاح.';if(!result.error){await refreshUser();if(authMode==='login')$('authDialog').close();}}finally{btn.disabled=false;}});
// إتمام الطلب
$('checkoutBtn').addEventListener('click',async()=>{if(!cart.length)return;await refreshUser();closeDrawers();if(!currentUser){openAuth();$('authMessage').textContent='سجّل الدخول أولًا لإتمام الطلب.';return;}$('checkoutMessage').textContent='';$('checkoutDialog').showModal();});
$('placeOrderBtn').addEventListener('click',async()=>{const btn=$('placeOrderBtn');if(btn.disabled||!cart.length)return;btn.disabled=true;try{await refreshUser();if(!currentUser)throw new Error('يرجى تسجيل الدخول أولًا.');const customerName=$('customerName').value.trim(),customerPhone=$('customerPhone').value.trim(),district=$('district').value.trim(),address=$('address').value.trim();if(!customerName||!customerPhone||!district||!address)throw new Error('يرجى تعبئة الحقول المطلوبة.');$('checkoutMessage').textContent='جارٍ إرسال الطلب…';const subtotal=cart.reduce((n,x)=>n+x.price*x.qty,0);const orderCode='ZS-'+Date.now().toString().slice(-8);const {data:order,error}=await db.from('orders').insert({order_code:orderCode,customer_id:currentUser.id,customer_name:customerName,customer_phone:customerPhone,district,address,note:$('note').value.trim()||null,subtotal,delivery_fee:0,total:subtotal,status:'طلب جديد',payment_method:'cash_on_delivery'}).select('id').single();if(error)throw error;const {error:itemError}=await db.from('order_items').insert(cart.map(x=>({order_id:order.id,product_id:x.id,product_name:x.name,unit_price:x.price,quantity:x.qty})));if(itemError){$('checkoutMessage').textContent='تم إنشاء الطلب '+orderCode+' لكن تعذّر حفظ تفاصيله. تواصل مع المتجر قبل إعادة الطلب.';return;}$('checkoutMessage').textContent='تم استلام طلبك بنجاح. رقم الطلب: '+orderCode;cart=[];renderCart();setTimeout(()=>$('checkoutDialog').close(),2200);}catch(error){$('checkoutMessage').textContent=error.message;}finally{btn.disabled=false;}});
$('year').textContent=new Date().getFullYear();setAuthMode('login');renderCart();refreshUser();loadProducts();
db.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'){currentUser=null;ordersRequest++;$('myOrdersList').textContent='';$('accountEmail').textContent='';if(accountDialog.open)accountDialog.close();}setTimeout(refreshUser,0);});
// الإعلانات تُدار من index.html الحالي، دون تشغيل مؤقت ثانٍ.
/* ==============================
   نقاط زيد - واجهة الزبون
============================== */

(function initZaidPoints() {
  const cartButton = $('cartBtn');
  if (!cartButton || $('zaidPointsBtn')) return;

  // زر نقاطي بجانب السلة
  const pointsBtn = document.createElement('button');
  pointsBtn.id = 'zaidPointsBtn';
  pointsBtn.type = 'button';
  pointsBtn.innerHTML = '🎁 نقاطي';
  pointsBtn.style.cssText = `
    margin-inline-start:8px;
    padding:10px 12px;
    border:1px solid #d6a64b;
    border-radius:12px;
    background:#fff8e9;
    color:#765019;
    font:inherit;
    font-weight:800;
    cursor:pointer;
  `;
  cartButton.insertAdjacentElement('afterend', pointsBtn);

  // نافذة نقاط الزبون
  const dialog = document.createElement('dialog');
  dialog.id = 'zaidPointsDialog';
  dialog.style.cssText = `
    width:min(420px,92%);
    border:0;
    border-radius:20px;
    padding:0;
    color:#241735;
    max-height:85vh;
  `;

  dialog.innerHTML = `
    <div style="padding:22px;font-family:Cairo,sans-serif">
      <button id="closeZaidPoints"
        style="float:left;border:0;background:none;font-size:25px;cursor:pointer">×</button>

      <h2 style="margin-top:5px">🎁 نقاط متجر زيد</h2>
      <p id="zaidPointsMessage" style="color:#777">
        جارٍ تحميل نقاطك...
      </p>

      <div style="background:#f5efff;border-radius:16px;padding:22px;text-align:center;margin:15px 0">
        <small>نقاطك المتاحة</small>
        <div id="zaidAvailablePoints"
          style="font-size:38px;font-weight:900;color:#8054cc">—</div>
        <small>نقطة</small>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div style="background:#f7f7f7;padding:13px;border-radius:12px">
          <small>فرص السحب</small>
          <strong id="zaidTickets"
            style="display:block;font-size:23px">—</strong>
        </div>
        <div style="background:#f7f7f7;padding:13px;border-radius:12px">
          <small>مجموع نقاطك المكتسبة</small>
          <strong id="zaidLifetimePoints"
            style="display:block;font-size:23px">—</strong>
        </div>
      </div>

      <p id="zaidPointsRemainder"
        style="color:#777;font-size:13px;margin-top:15px"></p>

      <div style="background:#fff8e9;padding:13px;border-radius:12px;margin-top:15px">
        كل 5,000 ليرة من قيمة المنتجات في الطلبات المسلّمة = نقطة واحدة.<br>🏆 كل 5 نقاط تمنحك فرصة في السحب الشهري على موبايل بقيمة 20,000 ليرة. فائز واحد بكل سحب.
      </div>
    </div>
  `;

  document.body.appendChild(dialog);

  const fmt = n => new Intl.NumberFormat('ar-SY').format(Number(n || 0));

  async function loadZaidPoints() {
    const message = $('zaidPointsMessage');
    message.textContent = 'جارٍ تحميل نقاطك...';

    try {
      await refreshUser();

      if (!currentUser) {
        $('zaidAvailablePoints').textContent = '—';
        $('zaidTickets').textContent = '—';
        $('zaidLifetimePoints').textContent = '—';
        message.textContent = 'سجّل الدخول حتى تشوف نقاطك.';
        $('zaidPointsRemainder').textContent = '';
        return;
      }

      const { data, error } = await db
        .from('zaid_points_wallets')
        .select('available_points,lifetime_points,spending_remainder')
        .eq('customer_id', currentUser.id)
        .maybeSingle();

      if (error) throw error;

      const wallet = data || {
        available_points: 0,
        lifetime_points: 0,
        spending_remainder: 0
      };

      const available = Number(wallet.available_points || 0);

      $('zaidAvailablePoints').textContent = fmt(available);
      $('zaidTickets').textContent = fmt(Math.floor(available / 5));
      $('zaidLifetimePoints').textContent =
        fmt(wallet.lifetime_points);

      $('zaidPointsRemainder').textContent =
        'مبلغ مشترياتك المُرحّل للنقطة التالية: ' +
        money(wallet.spending_remainder);

      message.textContent = 'هذه نقاط حسابك في متجر زيد ❤️';

    } catch (error) {
      message.textContent = 'تعذّر تحميل النقاط: ' + error.message;
    }
  }

  pointsBtn.addEventListener('click', async () => {
    if (!currentUser) {
      openAuth();
      $('authMessage').textContent =
        'سجّل الدخول حتى تشوف نقاطك.';
      return;
    }

    if (!dialog.open) dialog.showModal();
    await loadZaidPoints();
  });

  $('closeZaidPoints').addEventListener('click', () => dialog.close());

  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });

  // تحديث بيانات الزبون بعد تسجيل الدخول
  db.auth.onAuthStateChange(event => {
    if (event === 'SIGNED_IN' && dialog.open) {
      setTimeout(loadZaidPoints, 0);
    }
  });

})();
