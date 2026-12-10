const { createClient } = supabase;
const db = createClient(window.SUPABASE_URL, window.SUPABASE_PUBLISHABLE_KEY);
const $ = id => document.getElementById(id);
const money = n => new Intl.NumberFormat('ar-SY').format(Number(n || 0)) + ' ل.س';
const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let products=[], orders=[], banners=[], selectedOrder=null;
// Support both the old and updated admin.html.
if (!$('bannerType')) {
  $('bannerTitle').closest('label').insertAdjacentHTML('beforebegin', `<label class="wide">نوع الإعلان<select id="bannerType"><option value="general">إعلان عام</option><option value="offer">عرض وتخفيض</option><option value="gift">هدية</option><option value="occasion">مناسبة وتهنئة</option><option value="product">منتج</option><option value="image">صورة فقط</option></select></label>`);
}
for (const [id,label,checked] of [['bannerShowText','إظهار الكتابة',true],['bannerShowPrice','إظهار السعر',false],['bannerShowButton','إظهار زر التسوق',false]]) {
  if (!$(id)) $('bannerActive').closest('label').insertAdjacentHTML('beforebegin',`<label class="check-label"><input type="checkbox" id="${id}" ${checked?'checked':''}> ${label}</label>`);
}
$('bannerTitle').required=false;
$('bannerType').addEventListener('change',()=>{const t=$('bannerType').value;$('bannerShowText').checked=t!=='image';$('bannerShowPrice').checked=['offer','product'].includes(t);$('bannerShowButton').checked=['offer','product'].includes(t);});
async function isAdmin(){const {data:{user}}=await db.auth.getUser();if(!user)return false;const {data,error}=await db.from('profiles').select('role').eq('id',user.id).maybeSingle();if(error)throw error;return data?.role==='admin';}
async function showSession(){try{const ok=await isAdmin();$('loginPanel').hidden=ok;$('dashboard').hidden=!ok;$('logoutBtn').hidden=!ok;if(ok){await loadProducts();await Promise.all([loadOrders(),loadBanners()]);}else{const {data:{user}}=await db.auth.getUser();if(user)$('loginMessage').textContent='هذا الحساب ليس لديه صلاحية مدير.';}}catch(e){$('dashboard').hidden=true;$('loginMessage').textContent=e.message;}}
async function uploadProductImage(file){if(!file)return null;if(!file.type.startsWith('image/'))throw new Error('يرجى اختيار صورة.');if(file.size>5*1024*1024)throw new Error('حجم الصورة يجب ألا يتجاوز 5 ميغابايت.');const ext=(file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg';const path=`${Date.now()}-${crypto.randomUUID()}.${ext}`;const {error}=await db.storage.from('product-images').upload(path,file,{upsert:false,contentType:file.type});if(error)throw error;return db.storage.from('product-images').getPublicUrl(path).data.publicUrl;}
async function loadProducts(){const {data,error}=await db.from('products').select('id,name,price,old_price,image_url,stock,active,created_at').order('created_at',{ascending:false});if(error){$('productMessage').textContent=error.message;return;}products=data||[];$('productCount').textContent=products.length;$('productsTable').innerHTML=products.map(p=>`<tr><td>${esc(p.name)}</td><td>${money(p.price)}${Number(p.old_price)>Number(p.price)?`<br><del>${money(p.old_price)}</del> <b style="color:#15803d">خصم ${Math.round(100*(1-Number(p.price)/Number(p.old_price)))}%</b>`:""}</td><td>${p.stock??'—'}</td><td>${p.active?'ظاهر':'مخفي'}</td><td class="action-cell"><button class="small-btn" data-edit="${p.id}">تعديل</button><button class="small-btn danger" data-delete="${p.id}">حذف</button></td></tr>`).join('')||'<tr><td colspan="5">لا توجد منتجات بعد.</td></tr>';const s=$('bannerProduct'),v=s.value;s.innerHTML='<option value="">إعلان مستقل بدون منتج</option>'+products.map(p=>`<option value="${p.id}">${esc(p.name)} — ${money(p.price)}${p.active?'':' (مخفي)'}</option>`).join('');s.value=v;renderBanners();}
async function loadBanners(){const {data,error}=await db.from('store_banners').select('*').order('sort_order').order('created_at');if(error){$('bannerMessage').textContent=error.message;return;}banners=data||[];renderBanners();}
function renderBanners(){$('bannerCount').textContent=banners.length;$('bannersTable').innerHTML=banners.map(b=>`<tr><td>${esc(b.title||'إعلان بدون عنوان')}</td><td>${esc(products.find(p=>p.id===b.product_id)?.name||'إعلان مستقل')}</td><td>${esc(b.duration)} ثانية</td><td>${esc(b.sort_order)}</td><td>${b.active?'ظاهر':'مخفي'}</td><td class="action-cell"><button class="small-btn" data-banner-edit="${b.id}">تعديل</button><button class="small-btn" data-banner-toggle="${b.id}">${b.active?'إخفاء':'إظهار'}</button><button class="small-btn danger" data-banner-delete="${b.id}">حذف</button></td></tr>`).join('')||'<tr><td colspan="6">لا توجد إعلانات بعد.</td></tr>';}
function resetBannerForm(){$('bannerForm').reset();$('bannerId').value='';$('bannerDuration').value=4;$('bannerSort').value=0;$('bannerActive').checked=true;$('bannerType').value='general';$('bannerShowText').checked=true;$('bannerShowPrice').checked=false;$('bannerShowButton').checked=false;$('saveBannerBtn').textContent='حفظ الإعلان';$('cancelBannerEdit').hidden=true;}
$('bannerForm').addEventListener('submit',async e=>{e.preventDefault();$('saveBannerBtn').disabled=true;$('bannerMessage').textContent='جارٍ الحفظ…';try{const id=$('bannerId').value,file=$('bannerImageFile').files[0];const row={title:$('bannerTitle').value.trim()||null,description:$('bannerDescription').value.trim(),product_id:$('bannerProduct').value||null,banner_type:$('bannerType').value,show_text:$('bannerShowText').checked,show_price:$('bannerShowPrice').checked,show_button:$('bannerShowButton').checked,duration:Number($('bannerDuration').value),sort_order:Number($('bannerSort').value),active:$('bannerActive').checked};if(!Number.isInteger(row.duration)||row.duration<2||row.duration>30)throw new Error('مدة العرض بين 2 و30 ثانية.');if(!Number.isInteger(row.sort_order)||row.sort_order<0)throw new Error('ترتيب غير صالح.');if(file)row.image_url=await uploadProductImage(file);const old=banners.find(b=>b.id===id);if(!row.title&&!row.description&&!row.product_id&&!row.image_url&&!old?.image_url)throw new Error('أضف نصاً أو صورة أو منتجاً.');const result=await (id?db.from('store_banners').update(row).eq('id',id):db.from('store_banners').insert(row)).select('id').single();if(result.error)throw result.error;resetBannerForm();$('bannerMessage').textContent='تم حفظ الإعلان بنجاح.';await loadBanners();}catch(e){$('bannerMessage').textContent='تعذّر حفظ الإعلان: '+e.message;}finally{$('saveBannerBtn').disabled=false;}});
$('bannersTable').addEventListener('click',async e=>{const btn=e.target.closest('button');if(!btn)return;const d=btn.dataset,b=banners.find(x=>x.id===(d.bannerEdit||d.bannerToggle||d.bannerDelete));if(!b)return;if(d.bannerEdit){$('bannerId').value=b.id;$('bannerTitle').value=b.title||'';$('bannerDescription').value=b.description||'';$('bannerProduct').value=b.product_id||'';$('bannerType').value=b.banner_type||'general';$('bannerShowText').checked=b.show_text!==false;$('bannerShowPrice').checked=b.show_price!==false;$('bannerShowButton').checked=b.show_button!==false;$('bannerDuration').value=b.duration;$('bannerSort').value=b.sort_order;$('bannerActive').checked=b.active;$('bannerImageFile').value='';$('saveBannerBtn').textContent='حفظ التعديلات';$('cancelBannerEdit').hidden=false;$('bannerForm').scrollIntoView({behavior:'smooth'});return;}if(d.bannerDelete&&!confirm('هل تريد حذف الإعلان؟'))return;btn.disabled=true;try{const {error}=await (d.bannerDelete?db.from('store_banners').delete():db.from('store_banners').update({active:!b.active})).eq('id',b.id).select('id').single();if(error)throw error;if(d.bannerDelete&&$('bannerId').value===b.id)resetBannerForm();$('bannerMessage').textContent='تم تنفيذ العملية.';await loadBanners();}catch(e){$('bannerMessage').textContent=e.message;}finally{btn.disabled=false;}});
$('cancelBannerEdit').addEventListener('click',()=>{resetBannerForm();$('bannerMessage').textContent='';});$('refreshBanners').addEventListener('click',loadBanners);
// Store statistics: read-only, independent of the latest 100 orders.
const statLabels = ['إجمالي الطلبات','طلب جديد','قيد التجهيز','تم الشحن','تم التسليم','ملغي'];
const statColors = ['#6941c6','#2563eb','#b45309','#087e91','#15803d','#dc2626'];
const statsPanel = document.createElement('section');
statsPanel.className = 'admin-panel';
statsPanel.innerHTML = `<div class="admin-section-head"><div><span class="eyebrow">Zaid Store</span><h2>إحصائيات المتجر</h2></div><button type="button" class="outline-btn" id="refreshStats">تحديث</button></div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:12px">${statLabels.map((label,i)=>`<article style="background:#fff;border:1px solid #e5e0ed;border-radius:14px;padding:14px;color:#30243e"><small>${label}</small><strong id="stat${i}" style="display:block;font-size:26px;color:${statColors[i]}">—</strong></article>`).join('')}<article style="grid-column:1/-1;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:14px;padding:16px;color:#166534"><small>إجمالي قيمة الطلبات المسلّمة</small><strong id="statSales" style="display:block;font-size:26px">—</strong></article></div><p id="statsMessage" class="muted" aria-live="polite"></p>`;
document.querySelector('.admin-welcome').after(statsPanel);
let statsRun = 0;
async function loadStats(){
  const run = ++statsRun;
  $('statsMessage').textContent='جارٍ تحديث الإحصائيات…';
  try {
    if (!await isAdmin()) throw new Error('لا توجد صلاحية مدير.');
    const counts = await Promise.all(statLabels.map((label,i)=>{
      let q=db.from('orders').select('id',{count:'exact',head:true});
      return i ? q.eq('status',label) : q;
    }));
    for(const result of counts) if(result.error) throw result.error;
    let sales=0, lastId=null;
    while(true){
      let q=db.from('orders').select('id,total').eq('status','تم التسليم').order('id').limit(500);
      if(lastId!==null) q=q.gt('id',lastId);
      const {data,error}=await q;
      if(error) throw error;
      if(run!==statsRun || $('dashboard').hidden) return;
      if(!data?.length) break;
      for(const row of data) sales+=Number(row.total||0);
      lastId=data[data.length-1].id;
    }
    if(run!==statsRun || $('dashboard').hidden) return;
    counts.forEach((result,i)=>$('stat'+i).textContent=new Intl.NumberFormat('ar-SY').format(result.count??0));
    $('orderCount').textContent=counts[0].count??0;
    $('statSales').textContent=money(sales);
    $('statsMessage').textContent='جميع الطلبات • آخر تحديث: '+new Date().toLocaleTimeString('ar-SY');
  }catch(e){
    if(run!==statsRun) return;
    statLabels.forEach((_,i)=>$('stat'+i).textContent='—');
    $('statSales').textContent='—';
    $('statsMessage').textContent='تعذّر تحميل الإحصائيات: '+e.message;
  }
}
$('refreshStats').addEventListener('click',loadStats);

async function loadOrders(){const {data,error}=await db.from('orders').select('id,order_code,customer_name,customer_phone,district,address,note,subtotal,total,status,created_at,order_items(id,product_name,unit_price,quantity)').order('created_at',{ascending:false}).limit(100);if(error){$('orderMessage').textContent=error.message;return;}orders=data||[];$('ordersTable').innerHTML=orders.map(o=>`<tr><td>${esc(o.order_code)}</td><td>${esc(o.customer_name)}</td><td>${esc(o.customer_phone)}</td><td>${money(o.total)}</td><td>${esc(o.status)}</td><td><button class="small-btn" data-order="${o.id}">عرض</button></td></tr>`).join('')||'<tr><td colspan="6">لا توجد طلبات بعد.</td></tr>';await loadStats();}
$('loginBtn').addEventListener('click',async()=>{$('loginMessage').textContent='جارٍ تسجيل الدخول…';const {error}=await db.auth.signInWithPassword({email:$('adminEmail').value.trim(),password:$('adminPassword').value});if(error){$('loginMessage').textContent=error.message;return;}await showSession();});
$('logoutBtn').addEventListener('click',async()=>{const {error}=await db.auth.signOut();if(error){alert(error.message);return;}$('dashboard').hidden=true;$('loginPanel').hidden=false;$('logoutBtn').hidden=true;});

function readOldPrice(oldId, priceId){
  const raw=$(oldId).value.trim();
  if(raw==='') return null;
  const old=Number(raw), price=Number($(priceId).value);
  if(!Number.isFinite(old)||old<=price||old<=0) throw new Error('السعر القديم يجب أن يكون أكبر من السعر الحالي.');
  return old;
}
for(const [priceId,oldId] of [['pPrice','pOldPrice'],['editPrice','editOldPrice']]){
  if(!$(oldId)) $(priceId).closest('label').insertAdjacentHTML('afterend',`<label>السعر القديم قبل الخصم (اختياري)<input id="${oldId}" type="number" min="1" step="1"><small id="${oldId}Hint"></small></label>`);
  const update=()=>{const old=Number($(oldId).value),price=Number($(priceId).value);$(oldId+'Hint').textContent=$(oldId).value&&$(priceId).value&&old>price&&price>=0?'خصم '+Math.round(100*(1-price/old))+'%': '';};
  $(priceId).addEventListener('input',update);$(oldId).addEventListener('input',update);
  $(priceId).closest('form').addEventListener('reset',()=>setTimeout(update,0));
}

$('productForm').addEventListener('submit',async e=>{e.preventDefault();$('saveProductBtn').disabled=true;$('productMessage').textContent='جارٍ إضافة المنتج…';try{const row={name:$('pName').value.trim(),price:Number($('pPrice').value),old_price:readOldPrice('pOldPrice','pPrice'),stock:$('pStock').value===''?null:Number($('pStock').value),image_url:await uploadProductImage($('pImageFile').files[0]),active:$('pActive').checked};const {error}=await db.from('products').insert(row);if(error)throw error;$('productMessage').textContent='تمت إضافة المنتج بنجاح.';$('productForm').reset();$('pActive').checked=true;$('pStock').value=0;await loadProducts();}catch(e){$('productMessage').textContent=e.message;}finally{$('saveProductBtn').disabled=false;}});
$('productsTable').addEventListener('click',async e=>{const btn=e.target.closest('button');if(!btn)return;const p=products.find(x=>x.id===(btn.dataset.edit||btn.dataset.delete));if(!p)return;if(btn.dataset.edit){$('editId').value=p.id;$('editName').value=p.name;$('editPrice').value=p.price;$('editOldPrice').value=p.old_price??'';$('editOldPrice').dispatchEvent(new Event('input'));$('editStock').value=p.stock??'';$('editImageFile').value='';$('editActive').checked=p.active;$('editMessage').textContent='';$('editDialog').showModal();return;}if(!confirm(`هل تريد إزالة المنتج "${p.name}"؟ سيتم إخفاؤه إذا كان مرتبطاً بطلبات سابقة.`))return;btn.disabled=true;try{const {data,error}=await db.from('products').delete().eq('id',p.id).select('id');if(error?.code==='23503'){const {data:updated,error:hideError}=await db.from('products').update({active:false}).eq('id',p.id).select('id,active');if(hideError)throw hideError;if(!updated?.length||updated[0].active!==false)throw new Error('تحقق من الصلاحيات.');$('productMessage').textContent='تم إخفاء المنتج مع الحفاظ على الطلبات السابقة.';}else if(error)throw error;else if(!data?.length)throw new Error('لم يتم الحذف.');else $('productMessage').textContent='تم حذف المنتج.';await loadProducts();await loadBanners();}catch(e){$('productMessage').textContent=e.message;}finally{btn.disabled=false;}});
$('editForm').addEventListener('submit',async e=>{e.preventDefault();if(e.submitter?.value==='cancel'){$('editDialog').close();return;}try{const changes={name:$('editName').value.trim(),price:Number($('editPrice').value),old_price:readOldPrice('editOldPrice','editPrice'),stock:$('editStock').value===''?null:Number($('editStock').value),active:$('editActive').checked};const file=$('editImageFile').files[0];if(file)changes.image_url=await uploadProductImage(file);const {error}=await db.from('products').update(changes).eq('id',$('editId').value).select('id').single();if(error)throw error;$('editDialog').close();await loadProducts();}catch(e){$('editMessage').textContent=e.message;}});
$('ordersTable').addEventListener('click',e=>{const b=e.target.closest('[data-order]');if(!b)return;selectedOrder=orders.find(o=>o.id===b.dataset.order);if(!selectedOrder)return;const o=selectedOrder;$('orderTitle').textContent='طلب '+o.order_code;$('orderStatus').value=o.status;$('orderDetails').innerHTML=`<p><b>الزبون:</b> ${esc(o.customer_name)}</p><p><b>الهاتف:</b> ${esc(o.customer_phone)}</p><p><b>المنطقة:</b> ${esc(o.district)}</p><p><b>العنوان:</b> ${esc(o.address)}</p><p><b>ملاحظة:</b> ${esc(o.note||'لا توجد')}</p><ul>${(o.order_items||[]).map(i=>`<li>${esc(i.product_name)} — ${i.quantity} × ${money(i.unit_price)}</li>`).join('')}</ul><p><b>الإجمالي:</b> ${money(o.total)}</p>`;$('orderDetailMessage').textContent='';$('orderDialog').showModal();});
$('saveOrderStatus').addEventListener('click',async()=>{if(!selectedOrder)return;const {error}=await db.from('orders').update({status:$('orderStatus').value}).eq('id',selectedOrder.id).select('id').single();$('orderDetailMessage').textContent=error?error.message:'تم تحديث حالة الطلب.';if(!error)await loadOrders();});
$('closeOrderDialog').addEventListener('click',()=>$('orderDialog').close());$('refreshProducts').addEventListener('click',loadProducts);$('refreshOrders').addEventListener('click',loadOrders);db.auth.onAuthStateChange(()=>setTimeout(showSession,0));showSession();
                                                  
