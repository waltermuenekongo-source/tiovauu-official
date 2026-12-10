const $ = id => document.getElementById(id);
let config = null, selectedService = null, selectedPrice = null;
const money = n => new Intl.NumberFormat("pt-PT").format(n) + " Kz";

async function loadConfig() {
  const r = await fetch("/api/public/config");
  if (!r.ok) throw new Error("Não foi possível carregar os serviços.");
  config = await r.json();
  $("services").innerHTML = "";
  config.services.forEach(service => {
    const card = document.createElement("article");
    card.className = "service";
    const title = document.createElement("h3"); title.textContent = service.name;
    const desc = document.createElement("p"); desc.textContent = service.description || "";
    const prices = document.createElement("div"); prices.className = "price-options";
    service.prices.forEach(price => {
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "price-option"; btn.textContent = money(price);
      btn.addEventListener("click", () => {
        selectedService = service; selectedPrice = price;
        document.querySelectorAll(".price-option").forEach(x => x.classList.remove("selected"));
        btn.classList.add("selected");
        $("total").textContent = money(price);
      });
      prices.appendChild(btn);
    });
    card.append(title, desc, prices); $("services").appendChild(card);
  });
  if (config.phone) {
    const tel = config.phone.replace(/[^\d+]/g, "");
    $("callLink").href = "tel:" + tel;
    $("waLink").href = "https://wa.me/" + tel.replace(/\D/g, "");
  }
}
$("bookingForm").addEventListener("submit", async e => {
  e.preventDefault();
  const feedback = $("feedback");
  if (!selectedService || !selectedPrice) {
    feedback.className = "feedback error"; feedback.textContent = "Escolhe um serviço e um preço."; return;
  }
  const btn = $("submitBtn"); btn.disabled = true; btn.textContent = "A enviar...";
  feedback.textContent = "";
  const payload = {
    name: $("name").value.trim(), phone: $("phone").value.trim(),
    location: $("location").value.trim(), serviceId: selectedService.id,
    price: selectedPrice, preferredDate: $("date").value,
    preferredTime: $("time").value, notes: $("notes").value.trim()
  };
  try {
    const r = await fetch("/api/bookings", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(payload) });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || "Erro ao enviar.");
    feedback.className = "feedback success";
    feedback.textContent = `Pedido #${data.id} recebido com sucesso! A barbearia entrará em contacto para confirmar.`;
    $("bookingForm").reset(); selectedService = null; selectedPrice = null;
    document.querySelectorAll(".price-option").forEach(x => x.classList.remove("selected"));
    $("total").textContent = "Escolhe um serviço e preço";
  } catch (err) {
    feedback.className = "feedback error"; feedback.textContent = err.message;
  } finally { btn.disabled = false; btn.textContent = "Enviar pedido de marcação"; }
});
loadConfig().catch(e => { $("services").textContent = e.message; });
