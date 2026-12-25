import {initializeApp} from 'firebase/app';
import {getAuth, setPersistence, inMemoryPersistence, RecaptchaVerifier, signInWithPhoneNumber, signOut} from 'firebase/auth';
const $=id=>document.getElementById(id);
const config=window.KAKATIYA_CONFIG;
const apiBase=config.apiBase.replace(/\/$/,'');
const auth=getAuth(initializeApp(config.firebase,'kakatiya-public'));
const persistence=setPersistence(auth,inMemoryPersistence);
let products=[], cart=new Map(), user=null, profile=null, confirmation=null, verifier=null, quote=null, busy=false, requests=0, orderPage=1, purchasePage=1;
const rupees=p=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(p||0)/100);
const when=d=>new Date(d).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
const e=(tag,text,cls)=>{const el=document.createElement(tag);if(text!=null)el.textContent=String(text);if(cls)el.className=cls;return el;};
const button=(text,fn,cls='btn outline')=>{const b=e('button',text,cls);b.type='button';b.addEventListener('click',fn);return b;};
const status=(id,message,isError=false)=>{const x=$(id);x.textContent=message;x.classList.toggle('error',isError);};
const show=(id,yes)=>$(id).hidden=!yes;
async function request(path,{method='GET',body,secure=false,pdf=false}={}){
  const headers={};
  if(secure){if(!user)throw new Error('Verify your mobile number first.');headers.Authorization='Bearer '+await user.getIdToken();}
  if(body!==undefined)headers['Content-Type']='application/json';
  let res;
  try{res=await fetch(apiBase+'/website'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});}
  catch{throw new Error('Unable to connect to the shop. Check your network and try again.');}
  if(!res.ok){
    const data=await res.json().catch(()=>({}));
    if(secure&&res.status===401){await logOut(false);}
    throw new Error(data.error||'Request failed. Please try again.');
  }
  return pdf?res.blob():res.json();
}
function mode(){return $('mode').value;}
function price(opt){return mode()==='credit'?opt.creditPricePaise:opt.cashPricePaise;}
function invalidateQuote(){quote=null;show('quote',false);$('review').disabled=busy||cart.size===0;}
// Category photography is illustrative, never a specific product label or claim.
function categoryKind(product){
  const c=String(product.category||'').toLowerCase();
  if(/aerat|equipment|machin/.test(c))return 'equipment';
  if(/mineral/.test(c))return 'minerals';
  if(/medicine|medic|health|probiotic|chemical|supplement|sanit|disinfect|treat/.test(c))return 'medicine';
  if(/feed/.test(c))return 'feed';
  return '';
}
const categoryImages={feed:'0',minerals:'1',medicine:'2',equipment:'3'};
const hasSaving=p=>Number.isFinite(Number(p.mrpPaise))&&Number(p.mrpPaise)>Number(price(p))&&Number(price(p))>0;
let quickKind='',catalogState='loading',noticeTimer;
function renderCatalog(){
  const keyword=$('search').value.trim().toLowerCase(), category=$('category').value, brand=$('brand-filter').value, savings=$('offer-filter').value==='savings';
  const filtered=products.filter(p=>(!quickKind||categoryKind(p)===quickKind)&&(!category||p.category===category)&&(!brand||p.brand===brand)&&(!savings||hasSaving(p))&&(!keyword||[p.name,p.brand,p.category].join(' ').toLowerCase().includes(keyword)));
  const kindLabels={feed:'Feed',minerals:'Minerals',medicine:'Health & medicines',equipment:'Equipment'};
  $('filter-summary').textContent=[quickKind?'Category: '+kindLabels[quickKind]:'',mode()==='credit'?'Approved credit prices':'Pay-at-pickup prices',savings?'Below MRP':''].filter(Boolean).join(' · ');
  const groups=new Map();
  for(const p of filtered){if(!groups.has(p.productId))groups.set(p.productId,[]);groups.get(p.productId).push(p);}
  const container=$('catalog');container.replaceChildren();
  if(!groups.size){
    const empty=e('div',null,'catalog-empty');
    if(catalogState==='loading'){empty.append(e('h3','Loading shop stock…'));}
    else if(catalogState==='error'){empty.append(e('h3','Live stock is temporarily unavailable'),e('p','Please refresh or contact the shop to confirm products and prices.'));}
    else if(products.length){empty.append(e('h3',savings?'No matching below-MRP products':'No matching products'),e('p','Try a different category or clear the filters.'));}
    else{empty.append(e('h3','Contact us for current availability'),e('p','There are no approved in-stock products listed online right now.'));}
    if(catalogState!=='loading'){
      const link=e('a','Enquire on WhatsApp','btn outline');link.href='https://wa.me/918328164665?text=Hello%2C%20please%20share%20current%20product%20availability.';empty.append(link);
    }
    container.append(empty);return;
  }
  for(const variants of groups.values()){
    const p=variants[0], card=e('article',null,'product'),content=e('div',null,'product-content');
    const image=categoryImages[categoryKind(p)];
    if(image!==undefined){
      const media=e('div',null,'product-media'),photo=e('img');
      photo.src='/assets/category-'+image+'.webp';photo.alt='Illustrative '+p.category+' category image';photo.loading='lazy';photo.width=520;photo.height=520;
      media.append(photo,e('small','Category illustration'));card.append(media);
    }
    content.append(e('span',p.category||'Other','category'),e('h3',p.name),e('div',[p.brand,[p.packageType,p.packSize,p.unit].filter(v=>v!=null&&v!=='').join(' ')].filter(Boolean).join(' · '),'brandline'));
    for(const [i,v] of variants.entries()){
      const row=e('div',null,'variant'), detail=e('div');
      detail.append(e('strong',rupees(price(v))));
      detail.append(e('small',(variants.length>1?'Stock option '+(i+1)+' · ':'')+'per '+v.packageType+' · MRP '+rupees(v.mrpPaise)));
      if(hasSaving(v))detail.append(e('small',rupees(Number(v.mrpPaise)-Number(price(v)))+' below MRP','saving'));
      const b=button('Add to cart',()=>add(v),'btn primary');
      b.disabled=(cart.get(v.batchId)?.quantity||0)>=v.maxPackages || (cart.size>=20&&!cart.has(v.batchId));
      row.append(detail,b);content.append(row);
    }card.append(content);container.append(card);
  }
}
function clearFilters(){
  quickKind='';$('search').value='';$('category').value='';$('brand-filter').value='';$('offer-filter').value='';renderCatalog();
}
async function loadCatalog(){
  catalogState='loading';status('catalog-status','Refreshing available products…');$('refresh').disabled=true;if(!products.length)renderCatalog();
  try {
    const d=await request('/catalog');products=Array.isArray(d.products)?d.products:[];catalogState='ready';
    const c=$('category'),previous=c.value;c.replaceChildren(new Option('All categories',''));
    [...new Set(products.map(p=>p.category).filter(Boolean))].sort().forEach(cat=>c.add(new Option(cat,cat)));
    if([...c.options].some(o=>o.value===previous))c.value=previous;
    const brands=$('brand-filter'),priorBrand=brands.value;brands.replaceChildren(new Option('All brands',''));
    [...new Set(products.map(p=>p.brand).filter(Boolean))].sort().forEach(brand=>brands.add(new Option(brand,brand)));
    if([...brands.options].some(o=>o.value===priorBrand))brands.value=priorBrand;
    // Keep quantities; a disappeared option must be removed or checked again, never silently repriced.
    for(const [k,item] of cart){const opt=products.find(p=>p.batchId===k);if(opt)cart.set(k,{...item,opt});}
    invalidateQuote();renderCatalog();renderCart();
    status('catalog-status',products.length?new Set(products.map(p=>p.productId)).size+' products available · updated '+when(d.asOf):'No approved in-stock products at the moment. Contact the shop.');
  }catch(err){products=[];catalogState='error';renderCatalog();status('catalog-status',err.message,true);}
  finally{$('refresh').disabled=false;}
}
function add(opt){
  if(cart.size>=20&&!cart.has(opt.batchId)){status('order-status','An order can contain up to 20 stock options.',true);return;}
  const existing=cart.get(opt.batchId);
  cart.set(opt.batchId,{opt,quantity:Math.min(opt.maxPackages,(existing?.quantity||0)+1)});
  invalidateQuote();renderCart();renderCatalog();status('order-status',opt.name+' added.');
  clearTimeout(noticeTimer);$('cart-notice').textContent=opt.name+' added to your cart.';show('cart-notice',true);noticeTimer=setTimeout(()=>show('cart-notice',false),3000);
}
function renderCart(){
  const list=$('cart-list');list.replaceChildren();
  let total=0,count=0;
  for(const [id,item] of cart){
    const {opt,quantity}=item;count+=quantity;total+=price(opt)*quantity;
    const row=e('div',null,'cart-row'), detail=e('div');detail.append(e('strong',opt.name),e('p',quantity+' '+opt.packageType+' · '+rupees(price(opt))+' each'));
    const qty=e('input');qty.type='number';qty.min='1';qty.max=String(opt.maxPackages);qty.step='1';qty.value=String(quantity);qty.setAttribute('aria-label','Packages of '+opt.name);
    qty.addEventListener('change',()=>{const n=Number(qty.value);if(Number.isInteger(n)&&n>=1&&n<=opt.maxPackages){item.quantity=n;invalidateQuote();renderCart();renderCatalog();}else{qty.value=String(item.quantity);status('order-status','Choose a whole package quantity within available stock.',true);}});
    const remove=button('×',()=>{cart.delete(id);invalidateQuote();renderCart();renderCatalog();},'remove');remove.setAttribute('aria-label','Remove '+opt.name);
    row.append(detail,qty,remove);list.append(row);
  }
  if(!cart.size)list.append(e('p','Your cart is empty. Browse products to add items.'));
  $('cart-count').textContent=String(count);$('cart-estimate').textContent=rupees(total);$('review').disabled=busy||!cart.size;
}
function payload(){return {items:[...cart.values()].map(({opt,quantity})=>({productId:opt.productId,batchId:opt.batchId,quantity})).sort((a,b)=>a.batchId.localeCompare(b.batchId)),billingMode:mode(),cultureId:$('culture').value||undefined};}
function setBusy(value){busy=value;$('review').disabled=value||!cart.size;}
async function review(){
  if(busy||!cart.size)return;
  if(!profile){status('order-status','Verify your registered mobile number first.',true);location.hash='account';return;}
  setBusy(true);invalidateQuote();status('order-status','Checking live stock and prices…');
  const body=payload(), snapshot=JSON.stringify(body);
  try {
    const q=await request('/quote',{method:'POST',secure:true,body});
    if(snapshot!==JSON.stringify(payload()))throw new Error('Cart changed. Review again.');
    quote={...q,snapshot};
    const area=$('quote');area.replaceChildren();
    const title=e('h3','Final order estimate');area.append(title);
    for(const l of q.lines){const row=e('div',null,'quote-line');row.append(e('span',l.productName+' × '+l.quantity+' '+l.unit),e('strong',rupees(l.totalPaise)));area.append(row);}
    area.append(e('p','GST included: '+rupees(q.gstPaise),'muted'),e('p',rupees(q.totalPaise),'quote-total'),
      e('p','Shop confirms availability. Final invoice uses approved prices at pickup; any changes require your consent. No amount is collected now.','muted'));
    area.append(button('Place order',placeOrder,'btn primary full'));show('quote',true);
    status('order-status','Review the estimate, then place your order.');
  }catch(err){status('order-status',err.message,true);}
  finally{setBusy(false);}
}
function getRequestKey(snapshot) {
  // Recover a retry after a lost response; no phone, OTP or token is stored.
  try{
    const raw=sessionStorage.getItem('kakatiya-order-retry'),old=raw&&JSON.parse(raw);
    if(old?.snapshot===snapshot&&old?.key)return old.key;
    const key=crypto.randomUUID();sessionStorage.setItem('kakatiya-order-retry',JSON.stringify({snapshot,key}));return key;
  }catch{return crypto.randomUUID();}
}
async function placeOrder(){
  if(busy||!quote||!profile)return;
  if(quote.snapshot!==JSON.stringify(payload())){invalidateQuote();status('order-status','Cart changed. Review again.',true);return;}
  if(!window.confirm('Place this pickup order for '+rupees(quote.totalPaise)+'?'))return;
  setBusy(true);const area=$('quote');for(const b of area.querySelectorAll('button'))b.disabled=true;
  status('order-status','Submitting order…');
  try{
    const order=await request('/orders',{method:'POST',secure:true,body:{...payload(),fingerprint:quote.fingerprint,requestKey:getRequestKey(quote.snapshot)}});
    try{sessionStorage.removeItem('kakatiya-order-retry');}catch{}
    cart.clear();orderPage=1;invalidateQuote();renderCart();renderCatalog();status('order-status','Order '+order.orderNumber+' received. Track it in My account.');
    void loadHistory();
  }catch(err){status('order-status',err.message,true);}
  finally{setBusy(false);for(const b of area.querySelectorAll('button'))b.disabled=false;}
}
function firebaseError(err){
  const c=err?.code||'';
  if(c==='auth/invalid-verification-code')return 'Incorrect verification code. Try again.';
  if(c==='auth/too-many-requests'||c==='auth/quota-exceeded')return 'SMS requests are temporarily limited. Please wait.';
  if(c==='auth/unauthorized-domain')return 'This domain needs Firebase authorization. Contact the shop.';
  if(c==='auth/invalid-app-credential'||c==='auth/captcha-check-failed')return 'Security check failed. Reload the page and try again later.';
  return err?.message||'Verification failed.';
}
async function sendOtp(){
  const phone=$('phone').value.trim();
  if(!/^[6-9]\d{9}$/.test(phone)){status('auth-status','Enter a valid 10-digit Indian mobile number.',true);return;}
  $('send-otp').disabled=true;
  try{
    await persistence;confirmation=null;verifier?.clear();$('recaptcha').replaceChildren();
    verifier=new RecaptchaVerifier(auth,'recaptcha',{size:'normal'});
    await verifier.render();status('auth-status','Complete the security check to receive an SMS.');
    confirmation=await signInWithPhoneNumber(auth,'+91'+phone,verifier);
    show('otp-panel',true);status('auth-status','SMS sent. Enter your verification code.');
  }catch(err){status('auth-status',firebaseError(err),true);try{verifier?.clear();}catch{}verifier=null;$('recaptcha').replaceChildren();}
  finally{$('send-otp').disabled=false;}
}
async function verifyOtp(){
  if(!confirmation||!/^\d{6}$/.test($('otp').value.trim())){status('auth-status','Enter the six-digit SMS code.',true);return;}
  $('verify-otp').disabled=true;
  try{
    const credential=await confirmation.confirm($('otp').value.trim());user=credential.user;
    try{profile=await request('/me',{secure:true});}catch(err){await logOut(false);throw err;}
    $('phone').value='';$('otp').value='';confirmation=null;try{verifier?.clear();}catch{}verifier=null;
    $('member-name').textContent='Welcome, '+profile.name;$('member-code').textContent=profile.farmerCode||'Registered customer';$('outstanding').textContent='Current shop ledger outstanding: '+rupees(profile.outstandingPaise);orderPage=1;purchasePage=1;
    $('mode').options[1].disabled=!profile.creditApproved;
    $('culture').replaceChildren(new Option('Select active culture',''));
    for(const c of profile.cultures||[])$('culture').add(new Option(c.label+(c.pondLabel?' · '+c.pondLabel:''),c.id));
    show('login-panel',false);show('member',true);status('auth-status','');void loadHistory();
  }catch(err){status('auth-status',firebaseError(err),true);}
  finally{$('verify-otp').disabled=false;}
}
async function logOut(clear=true){
  // Invalidate any pending account history render before clearing customer context.
  requests++;user=null;profile=null;await signOut(auth).catch(()=>{});
  show('member',false);show('login-panel',true);show('otp-panel',false);
  $('my-orders').replaceChildren();$('my-purchases').replaceChildren();$('orders-pagination').replaceChildren();$('purchases-pagination').replaceChildren();$('outstanding').textContent='';$('member-name').textContent='';$('member-code').textContent='';
  $('mode').value='cash';$('mode').options[1].disabled=true;$('culture').replaceChildren(new Option('Select active culture',''));show('culture-row',false);
  confirmation=null;try{verifier?.clear();}catch{}verifier=null;invalidateQuote();renderCart();renderCatalog();
  if(clear)status('auth-status','Signed out.');
}
async function downloadInvoice(id,number){
  try{
    const blob=await request('/purchases/'+encodeURIComponent(id)+'/pdf',{secure:true,pdf:true});
    const url=URL.createObjectURL(blob),a=e('a');a.href=url;a.download=(number||'invoice')+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch(err){status('history-status',err.message,true);}
}
function pager(id,data,go){
  const a=$(id);a.replaceChildren();
  const prev=button('Previous',()=>go(data.page-1)),next=button('Next',()=>go(data.page+1));
  prev.disabled=data.page<=1;next.disabled=data.page*data.pageSize>=data.total;
  a.append(prev,e('span','Page '+data.page+' · '+data.total+' records','muted'),next);
}
async function loadHistory(){
  if(!profile)return;
  const seq=++requests;status('history-status','Loading your orders and purchases…');
  try{
    const [od,pd]=await Promise.all([request('/orders?page='+orderPage,{secure:true}),request('/purchases?page='+purchasePage,{secure:true}),request('/me',{secure:true}).then(v=>{if(seq===requests&&profile){$('outstanding').textContent='Current shop ledger outstanding: '+rupees(v.outstandingPaise);}})]);
    const orders=od.items,purchases=pd.items;
    if(seq!==requests||!profile)return;
    const ol=$('my-orders'),pl=$('my-purchases');ol.replaceChildren();pl.replaceChildren();
    if(!orders.length)ol.append(e('p','No website orders yet.'));
    for(const o of orders){
      const item=e('article',null,'history-item'),head=e('div',null,'line');
      head.append(e('strong',o.orderNumber),e('strong',o.status));item.append(head,e('p',when(o.createdAt)+' · '+(o.billingMode==='credit'?'Credit requested':'Pay at pickup')));
      for(const l of o.quoteLines||[])item.append(e('p',l.productName+' × '+l.quantity+' '+l.unit+' · '+rupees(l.totalPaise)));
      item.append(e('p','Order estimate: '+rupees(o.quotedTotalPaise)));
      const track=e('div',null,'track');for(const state of ['Pending','Confirmed','Ready','Completed'])track.append(e('span',state,o.history?.some(h=>h.status===state)?'done':''));item.append(track);
      if(o.cancellationReason)item.append(e('p','Reason: '+o.cancellationReason));
      if(o.invoiceNumber){item.append(e('p','Invoice '+o.invoiceNumber+' · '+rupees(o.invoiceTotalPaise)));if(o.status==='Completed')item.append(button('Invoice PDF',()=>downloadInvoice(o.invoiceId,o.invoiceNumber)));}
      ol.append(item);
    }
    if(!purchases.length)pl.append(e('p','No shop invoices yet.'));
    for(const p of purchases){
      const item=e('article',null,'history-item'),head=e('div',null,'line');head.append(e('strong',p.invoiceNumber||'Invoice'),e('strong',rupees(p.totalPaise)));item.append(head,e('p',when(p.createdAt)+' · '+p.status),e('p','Paid '+rupees(p.paidPaise)+' · Invoice credit '+rupees(p.creditPaise)));
      if(p.status!=='cancelled')item.append(button('Download invoice PDF',()=>downloadInvoice(p.id,p.invoiceNumber)));
      pl.append(item);
    }pager('orders-pagination',od,p=>{orderPage=p;void loadHistory();});pager('purchases-pagination',pd,p=>{purchasePage=p;void loadHistory();});status('history-status','');
  }catch(err){if(seq===requests)status('history-status',err.message,true);}
}
$('refresh').addEventListener('click',loadCatalog);$('search').addEventListener('input',renderCatalog);
$('category').addEventListener('change',()=>{quickKind='';renderCatalog();});
$('brand-filter').addEventListener('change',renderCatalog);$('offer-filter').addEventListener('change',renderCatalog);
$('clear-filters').addEventListener('click',clearFilters);$('all-products').addEventListener('click',clearFilters);
for(const link of document.querySelectorAll('[data-shop-category]'))link.addEventListener('click',()=>{
  clearFilters();const kind=link.dataset.shopCategory;
  const exact=[...$('category').options].filter(o=>o.value&&categoryKind({category:o.value})===kind);
  if(exact.length===1)$('category').value=exact[0].value;
  else quickKind=kind;
  renderCatalog();
});
$('view-savings').addEventListener('click',()=>{clearFilters();$('offer-filter').value='savings';renderCatalog();});
const navToggle=$('nav-toggle'),mainNav=$('main-nav');
function closeNav(){mainNav.classList.remove('open');navToggle.setAttribute('aria-expanded','false');navToggle.setAttribute('aria-label','Open navigation');}
navToggle.addEventListener('click',()=>{if(mainNav.classList.contains('open'))closeNav();else{mainNav.classList.add('open');navToggle.setAttribute('aria-expanded','true');navToggle.setAttribute('aria-label','Close navigation');}});
for(const link of mainNav.querySelectorAll('a'))link.addEventListener('click',closeNav);
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeNav();});

$('mode').addEventListener('change',()=>{invalidateQuote();show('culture-row',mode()==='credit');if(mode()!=='credit')$('culture').value='';renderCart();renderCatalog();});
$('culture').addEventListener('change',invalidateQuote);$('review').addEventListener('click',review);
$('send-otp').addEventListener('click',sendOtp);$('verify-otp').addEventListener('click',verifyOtp);$('sign-out').addEventListener('click',()=>logOut());$('refresh-orders').addEventListener('click',loadHistory);
renderCart();void loadCatalog();
