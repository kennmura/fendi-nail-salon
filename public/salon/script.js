(() => { const root = document.querySelector(".fendi-home"); if (!root || root.dataset.ready === "true") return; root.dataset.ready = "true";

const menu = document.querySelector('.menu');
const nav = document.querySelector('.links');
menu.addEventListener('click',()=>{const open=menu.getAttribute('aria-expanded')!=='true';menu.setAttribute('aria-expanded',String(open));nav.classList.toggle('open',open);menu.textContent=open?'Close':'Menu';});
nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{menu.setAttribute('aria-expanded','false');nav.classList.remove('open');menu.textContent='Menu';}));
document.querySelectorAll('.filter').forEach(btn=>btn.addEventListener('click',()=>{document.querySelectorAll('.filter').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));let count=0;document.querySelectorAll('.service').forEach(s=>{s.hidden=btn.dataset.filter!=='all'&&s.dataset.category!==btn.dataset.filter;if(!s.hidden)count++;});document.querySelector('#service-status').textContent=`Showing ${count} services`;}));
const dialog=document.querySelector('.lightbox'), photos=[...document.querySelectorAll('[data-photo]')];let index=0,opener;
function showPhoto(i){index=(i+photos.length)%photos.length;const photo=photos[index];dialog.querySelector('img').src=photo.dataset.full;dialog.querySelector('img').alt=photo.querySelector('img').alt;dialog.querySelector('.lightbox-caption').textContent=`${index+1} / ${photos.length} · ${photo.dataset.caption}`;}
photos.forEach((p,i)=>p.addEventListener('click',()=>{opener=p;showPhoto(i);dialog.showModal();}));
dialog.querySelector('[data-close]').addEventListener('click',()=>dialog.close());dialog.querySelector('[data-prev]').addEventListener('click',()=>showPhoto(index-1));dialog.querySelector('[data-next]').addEventListener('click',()=>showPhoto(index+1));
dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
dialog.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'){e.preventDefault();showPhoto(index-1);}if(e.key==='ArrowRight'){e.preventDefault();showPhoto(index+1);}});dialog.addEventListener('close',()=>opener?.focus());

})();
