require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Pool } = require("pg");
const nodemailer = require("nodemailer");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const isProd = process.env.NODE_ENV === "production";

if (!process.env.DATABASE_URL) throw new Error("Falta configurar DATABASE_URL.");
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET deve ter pelo menos 32 caracteres.");
}
if (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 12) {
  throw new Error("Define ADMIN_PASSWORD com pelo menos 12 caracteres.");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: false } : undefined
});

const DEFAULT_SERVICES = [
  { id: "infantil", name: "Corte infantil", description: "Para crianças", prices: [500, 1000, 1500] },
  { id: "adolescente", name: "Corte adolescente", description: "Corte para adolescentes", prices: [700, 1000, 1500, 2000] },
  { id: "adulto", name: "Corte adulto", description: "Cortes clássicos e modernos", prices: [1000, 2000, 3000, 4000, 5000] },
  { id: "barba", name: "Barba", description: "Desenho e aparar", prices: [500, 1000, 1500, 2000] },
  { id: "zero", name: "Zero grau", description: "Corte rente", prices: [700, 1000, 1500, 2000] }
];

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS bookings (
      id BIGSERIAL PRIMARY KEY,
      customer_name VARCHAR(120) NOT NULL,
      service_id VARCHAR(60) NOT NULL,
      service_name VARCHAR(120) NOT NULL,
      price INTEGER NOT NULL CHECK (price > 0),
      location TEXT NOT NULL,
      phone VARCHAR(40) NOT NULL,
      preferred_date DATE,
      preferred_time VARCHAR(10),
      notes TEXT,
      status VARCHAR(20) NOT NULL DEFAULT 'novo'
        CHECK (status IN ('novo','confirmado','concluido','rejeitado')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS bookings_created_at_idx ON bookings(created_at DESC);
    CREATE INDEX IF NOT EXISTS bookings_status_idx ON bookings(status);
    CREATE TABLE IF NOT EXISTS app_settings (
      key VARCHAR(80) PRIMARY KEY,
      value JSONB NOT NULL
    );
  `);
  await pool.query(
    `INSERT INTO app_settings(key,value) VALUES('services',$1::jsonb)
     ON CONFLICT(key) DO NOTHING`,
    [JSON.stringify(DEFAULT_SERVICES)]
  );
}
app.set("trust proxy", 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: isProd ? [] : null
    }
  }
}));
app.use(express.json({ limit: "20kb" }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });
const bookingLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 12, standardHeaders: true, legacyHeaders: false });

function adminOnly(req, res, next) {
  const token = req.cookies.tiovauu_admin;
  if (!token) return res.status(401).json({ error: "Sessão terminada. Inicia sessão novamente." });
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (payload.role !== "admin") throw new Error("invalid role");
    next();
  } catch {
    res.clearCookie("tiovauu_admin");
    return res.status(401).json({ error: "Acesso não autorizado." });
  }
}

app.get("/api/public/config", async (req, res) => {
  try {
    const result = await pool.query("SELECT value FROM app_settings WHERE key='services'");
    res.json({
      brand: "TIOVAUU_OFFICIAL",
      services: result.rows[0]?.value || DEFAULT_SERVICES,
      phone: process.env.ADMIN_PHONE || "",
      email: process.env.ADMIN_EMAIL || ""
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Não foi possível carregar os serviços." });
  }
});

app.post("/api/bookings", bookingLimiter, async (req, res) => {
  const b = req.body || {};
  const name = String(b.name || "").trim().slice(0, 120);
  const serviceId = String(b.serviceId || "").trim().slice(0, 60);
  const phone = String(b.phone || "").trim().slice(0, 40);
  const location = String(b.location || "").trim().slice(0, 500);
  const notes = String(b.notes || "").trim().slice(0, 1000);
  const preferredDate = b.preferredDate ? String(b.preferredDate).slice(0, 10) : null;
  const preferredTime = b.preferredTime ? String(b.preferredTime).slice(0, 5) : null;
  const price = Number(b.price);
  const digits = phone.replace(/\D/g, "");

  if (name.length < 2 || !serviceId || location.length < 3 || digits.length < 9 || !Number.isInteger(price) || price <= 0) {
    return res.status(400).json({ error: "Verifica o nome, serviço, preço, localização e telefone." });
  }
  if (preferredDate && !/^\d{4}-\d{2}-\d{2}$/.test(preferredDate)) {
    return res.status(400).json({ error: "Data inválida." });
  }
  try {
    const setting = await pool.query("SELECT value FROM app_settings WHERE key='services'");
    const services = setting.rows[0]?.value || DEFAULT_SERVICES;
    const service = services.find(s => s.id === serviceId);
    if (!service || !service.prices.includes(price)) return res.status(400).json({ error: "Serviço ou preço inválido." });

    const result = await pool.query(
      `INSERT INTO bookings(customer_name,service_id,service_name,price,location,phone,preferred_date,preferred_time,notes)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING id, created_at`,
      [name, service.id, service.name, price, location, phone, preferredDate || null, preferredTime || null, notes]
    );
    const booking = result.rows[0];

    // Email é opcional. A gravação na base de dados não depende do email.
    if (process.env.SMTP_HOST && process.env.ADMIN_EMAIL) {
      try {
        const transporter = nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT || 587),
          secure: Number(process.env.SMTP_PORT) === 465,
          auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
        });
        await transporter.sendMail({
          from: process.env.SMTP_FROM || process.env.SMTP_USER,
          to: process.env.ADMIN_EMAIL,
          subject: `Novo pedido TIOVAUU_OFFICIAL #${booking.id}`,
          text: `Novo pedido #${booking.id}\nCliente: ${name}\nServiço: ${service.name}\nPreço: ${price} Kz\nTelefone: ${phone}\nLocal: ${location}`
        });
      } catch (mailErr) { console.error("Falha no email de notificação:", mailErr.message); }
    }
    res.status(201).json({ ok: true, id: booking.id, message: "Pedido recebido! Aguarda a confirmação da barbearia." });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Não foi possível registar o pedido. Tenta novamente." });
  }
});

app.post("/api/admin/login", loginLimiter, async (req, res) => {
  const password = String(req.body?.password || "");
  const valid = await bcrypt.compare(password, await bcrypt.hash(process.env.ADMIN_PASSWORD, 10));
  if (!valid) return res.status(401).json({ error: "Palavra-passe incorreta." });
  const token = jwt.sign({ role: "admin" }, process.env.JWT_SECRET, { expiresIn: "8h" });
  res.cookie("tiovauu_admin", token, {
    httpOnly: true, secure: isProd, sameSite: "strict", maxAge: 8 * 60 * 60 * 1000, path: "/"
  });
  res.json({ ok: true });
});

app.post("/api/admin/logout", adminOnly, (req, res) => {
  res.clearCookie("tiovauu_admin", { httpOnly: true, secure: isProd, sameSite: "strict", path: "/" });
  res.json({ ok: true });
});

app.get("/api/admin/me", adminOnly, (req, res) => res.json({ ok: true }));

app.get("/api/admin/bookings", adminOnly, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id,customer_name,service_name,price,location,phone,preferred_date,preferred_time,notes,status,created_at
       FROM bookings ORDER BY created_at DESC LIMIT 300`
    );
    const counts = await pool.query(
      `SELECT COUNT(*)::int AS total,
       COUNT(*) FILTER(WHERE status='novo')::int AS novos,
       COUNT(*) FILTER(WHERE status='confirmado')::int AS confirmados,
       COUNT(*) FILTER(WHERE status='concluido')::int AS concluidos
       FROM bookings`
    );
    res.json({ bookings: result.rows, counts: counts.rows[0] });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Erro ao consultar pedidos." });
  }
});

app.patch("/api/admin/bookings/:id", adminOnly, async (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status || "");
  if (!Number.isSafeInteger(id) || id < 1 || !["novo","confirmado","concluido","rejeitado"].includes(status)) {
    return res.status(400).json({ error: "Pedido ou estado inválido." });
  }
  try {
    const result = await pool.query(
      `UPDATE bookings SET status=$1,updated_at=NOW() WHERE id=$2 RETURNING id,status`,
      [status, id]
    );
    if (!result.rowCount) return res.status(404).json({ error: "Pedido não encontrado." });
    res.json({ ok: true, booking: result.rows[0] });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Não foi possível atualizar o pedido." });
  }
});

app.get("/admin", (req, res) => res.sendFile(path.join(__dirname, "public", "admin.html")));
app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

initDb().then(() => {
  app.listen(PORT, () => console.log(`TIOVAUU_OFFICIAL ativo na porta ${PORT}`));
}).catch(err => {
  console.error("Erro ao iniciar a base de dados:", err);
  process.exit(1);
});
