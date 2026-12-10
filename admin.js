const $ = id => document.getElementById(id);
const money = n => new Intl.NumberFormat("pt-PT").format(n) + " Kz";
const escapeHtml = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let poller = null;

async function api(url, options={}) {
  const r = await fetch(url, { ...options, headers: { "Content-Type":"application/json", ...(options.headers||{}) } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Ocorreu um erro.");
  return data;
}
function showDashboard() {
  $("loginPanel").classList.add("hidden"); $("dashboard").classList.remove("hidden"); $("logout").classList.remove("hidden");
  loadBookings(); clearInterval(poller); poller = setInterval(loadBookings, 10000);
}
async function checkSession() {
  try { await api("/api/admin/me"); showDashboard(); }
  catch { $("loginPanel").classList.remove("hidden"); $("dashboard").classList.add("hidden"); }
}
$("loginForm").addEventListener("submit", async e => {
  e.preventDefault(); $("loginError").textContent = "";
  try { await api("/api/admin/login", {method:"POST",body:JSON.stringify({password:$("password").value})}); $("password").value=""; showDashboard(); }
  catch(err) { $("loginError").textContent = err.message; }
});
$("logout").addEventListener("click", async () => {
  try { await api("/api/admin/logout",{method:"POST",body:"{}"}); } catch {}
  clearInterval(poller); $("dashboard").classList.add("hidden"); $("logout").classList.add("hidden"); $("loginPanel").classList.remove("hidden");
});
$("refresh").addEventListener("click", loadBookings);

async function loadBookings() {
  try {
    const data = await api("/api/admin/bookings");
    $("countTotal").textContent = data.counts.total;
    $("countNew").textContent = data.counts.novos;
    $("countConfirmed").textContent = data.counts.confirmados;
    $("countDone").textContent = data.counts.concluidos;
    const list = $("bookingList");
    if (!data.bookings.length) { list.innerHTML = "<div class='panel'>Ainda não existem pedidos.</div>"; return; }
    list.innerHTML = data.bookings.map(b => {
      const phoneDigits = String(b.phone).replace(/\D/g,"");
      const date = b.preferred_date ? new Date(b.preferred_date).toLocaleDateString("pt-PT",{timeZone:"UTC"}) : "A combinar";
      const created = new Date(b.created_at).toLocaleString("pt-PT");
      return `<article class="booking">
        <div class="booking-top"><div><h3>#${b.id} · ${escapeHtml(b.customer_name)}</h3><p>${escapeHtml(b.service_name)} · <strong>${money(b.price)}</strong></p></div><span class="status ${b.status}">${b.status.toUpperCase()}</span></div>
        <p><strong>Telefone:</strong> ${escapeHtml(b.phone)}</p><p><strong>Local:</strong> ${escapeHtml(b.location)}</p>
        <p><strong>Preferência:</strong> ${date} · ${escapeHtml(b.preferred_time || "Hora a combinar")}</p>
        ${b.notes ? `<p><strong>Observações:</strong> ${escapeHtml(b.notes)}</p>` : ""}
        <p class="small">Recebido: ${created}</p>
        <div class="actions"><a class="button secondary" href="tel:${escapeHtml(b.phone)}">Ligar</a><a class="button whatsapp" target="_blank" rel="noopener" href="https://wa.me/${phoneDigits}">WhatsApp</a>
        <select aria-label="Estado do pedido" data-id="${b.id}" class="status-select">
          ${["novo","confirmado","concluido","rejeitado"].map(s=>`<option value="${s}" ${b.status===s?"selected":""}>${s[0].toUpperCase()+s.slice(1)}</option>`).join("")}
        </select></div></article>`;
    }).join("");
    list.querySelectorAll(".status-select").forEach(sel => sel.addEventListener("change", async () => {
      try { await api(`/api/admin/bookings/${sel.dataset.id}`,{method:"PATCH",body:JSON.stringify({status:sel.value})}); await loadBookings(); }
      catch(err) { alert(err.message); }
    }));
  } catch(err) {
    if (err.message.includes("Sessão") || err.message.includes("autorizado")) { clearInterval(poller); $("dashboard").classList.add("hidden"); $("loginPanel").classList.remove("hidden"); }
    else $("bookingList").textContent = err.message;
  }
}
checkSession();
