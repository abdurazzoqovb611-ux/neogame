const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 10000;
const BOT_TOKEN = process.env.BOT_TOKEN || "";
const ADMIN_ID = String(process.env.ADMIN_ID || "").trim();
const REWARD_COINS = Number(process.env.REWARD_COINS || 50);

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// Xotirada saqlanadigan ma'lumotlar
const users = new Map(); // userId -> { id, coins, claimedChannels: [] }
const rooms = new Map(); // code -> { code, players: [] }

// Admin paneldan o'zgartiriladigan kanal sozlamasi
let channelConfig = {
  username: process.env.DEFAULT_CHANNEL ? normalizeChannel(process.env.DEFAULT_CHANNEL) : "@neogame_uz",
  url: process.env.DEFAULT_CHANNEL
    ? `https://t.me/${normalizeChannel(process.env.DEFAULT_CHANNEL).replace(/^@/, "")}`
    : "https://t.me/neogame_uz"
};

function normalizeChannel(input) {
  const raw = String(input || "").trim();
  if (!raw) return "";
  if (raw.startsWith("https://t.me/")) {
    const slug = raw.replace("https://t.me/", "").split("/")[0].split("?")[0].replace(/^@/, "");
    return slug ? "@" + slug : "";
  }
  if (/^-?\d+$/.test(raw)) {
    return raw;
  }
  return raw.startsWith("@") ? raw : "@" + raw;
}

function buildChannelUrl(normalized) {
  if (!normalized) return "";
  if (normalized.startsWith("@")) {
    return `https://t.me/${normalized.slice(1)}`;
  }
  return `https://t.me/${normalized}`;
}

function getOrCreateUser(rawId) {
  const id = String(rawId || "").trim() || "guest_" + Math.random().toString(36).slice(2, 8);
  if (!users.has(id)) {
    users.set(id, {
      id,
      coins: 100,
      claimedChannels: []
    });
  }
  return users.get(id);
}

function generateRoomCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

// Joriy kanal sozlamasini olish
app.get("/api/channel-info", (req, res) => {
  res.json({
    ok: true,
    channel: channelConfig.username,
    url: channelConfig.url
  });
});

// Admin panel orqali kanal username'ini yangilash
app.post("/api/admin/set-channel", (req, res) => {
  const { adminId, channel } = req.body || {};
  if (!ADMIN_ID || String(adminId || "").trim() !== ADMIN_ID) {
    return res.status(403).json({ ok: false, message: "Admin huquqi yo‘q." });
  }

  const normalized = normalizeChannel(channel);
  if (!normalized) {
    return res.json({ ok: false, message: "Kanal username’ini kiriting (masalan: @neogame_uz)." });
  }

  channelConfig = {
    username: normalized,
    url: buildChannelUrl(normalized)
  };

  io.emit("channel_updated", {
    channel: channelConfig.username,
    url: channelConfig.url
  });

  return res.json({
    ok: true,
    channel: channelConfig.username,
    url: channelConfig.url,
    message: `Kanal yangilandi: ${channelConfig.username}`
  });
});

// Kanalga obunani Telegram Bot API orqali tekshirish va coin berish
app.post("/api/claim-channel-coin", async (req, res) => {
  try {
    const { userId } = req.body || {};
    const cleanUserId = String(userId || "").trim();
    const chatId = channelConfig.username;

    if (!BOT_TOKEN) {
      return res.json({
        ok: false,
        message: "Serverda BOT_TOKEN sozlanmagan. Render Environment bo‘limini tekshiring."
      });
    }

    if (!/^\d+$/.test(cleanUserId)) {
      return res.json({
        ok: false,
        message: "Haqiqiy Telegram raqamli ID topilmadi. Ilovani Telegram bot ichidan oching."
      });
    }

    if (!chatId) {
      return res.json({
        ok: false,
        message: "Admin panelda kanal username hali sozlanmagan."
      });
    }

    const user = getOrCreateUser(cleanUserId);

    if (user.claimedChannels.includes(chatId)) {
      return res.json({
        ok: false,
        coins: user.coins,
        message: `Siz ${chatId} kanali uchun tekin coinni allaqachon olgansiz.`
      });
    }

    const tgEndpoint = `https://api.telegram.org/bot${BOT_TOKEN}/getChatMember?chat_id=${encodeURIComponent(chatId)}&user_id=${encodeURIComponent(cleanUserId)}`;
    const tgResponse = await fetch(tgEndpoint);
    const tgData = await tgResponse.json();

    if (!tgData || !tgData.ok || !tgData.result) {
      return res.json({
        ok: false,
        coins: user.coins,
        message: `Kanal (${chatId}) tekshirib bo‘lmadi. Kanal ochiq ekanini yoki bot kanalda adminligini tekshiring.`
      });
    }

    const status = tgData.result.status;
    const isMember = ["member", "administrator", "creator"].includes(status);

    if (!isMember) {
      return res.json({
        ok: false,
        coins: user.coins,
        message: `Siz hali ${chatId} kanaliga obuna bo‘lmagansiz. Avval obuna bo‘lib, keyin qayta bosing.`
      });
    }

    user.claimedChannels.push(chatId);
    user.coins += REWARD_COINS;

    return res.json({
      ok: true,
      reward: REWARD_COINS,
      coins: user.coins,
      message: `Obuna tasdiqlandi! +${REWARD_COINS} coin hisobingizga qo‘shildi.`
    });
  } catch (error) {
    console.error("getChatMember xatosi:", error);
    return res.status(500).json({
      ok: false,
      message: "Obunani tekshirishda server xatosi yuz berdi."
    });
  }
});

// Admin uchun coin berish endpointi
app.post("/api/admin/give-coins", (req, res) => {
  const { adminId, targetUserId, amount } = req.body || {};
  if (!ADMIN_ID || String(adminId || "").trim() !== ADMIN_ID) {
    return res.status(403).json({ ok: false, message: "Admin huquqi yo‘q." });
  }

  const target = getOrCreateUser(targetUserId);
  const addAmount = Number(amount || 0);
  if (!Number.isFinite(addAmount) || addAmount === 0) {
    return res.json({ ok: false, message: "Coin miqdorini to‘g‘ri kiriting." });
  }

  target.coins += addAmount;
  return res.json({
    ok: true,
    targetUserId: target.id,
    coins: target.coins,
    message: `${target.id} foydalanuvchiga ${addAmount} coin o‘tkazildi.`
  });
});

// Socket.io ulanishlari
io.on("connection", (socket) => {
  const requestedId = socket.handshake.query?.userId;
  const user = getOrCreateUser(requestedId);
  const isAdmin = Boolean(ADMIN_ID && user.id === ADMIN_ID);

  socket.emit("init_state", {
    userId: user.id,
    coins: user.coins,
    isAdmin,
    channel: channelConfig.username,
    channelUrl: channelConfig.url
  });

  socket.on("create_room", () => {
    const code = generateRoomCode();
    rooms.set(code, { code, players: [socket.id] });
    socket.join(code);
    socket.emit("room_created", { code });
  });

  socket.on("join_room", (rawCode) => {
    const code = String(rawCode || "").trim();
    const room = rooms.get(code);
    if (!room) {
      socket.emit("room_error", { message: "Bunday 6 xonali kod topilmadi." });
      return;
    }
    if (!room.players.includes(socket.id)) {
      room.players.push(socket.id);
    }
    socket.join(code);
    io.to(code).emit("room_joined", { code, playersCount: room.players.length });
  });

  socket.on("disconnect", () => {
    for (const [code, room] of rooms.entries()) {
      room.players = room.players.filter((id) => id !== socket.id);
      if (room.players.length === 0) {
        rooms.delete(code);
      }
    }
  });
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

server.listen(PORT, () => {
  console.log(`NeoGame server ishga tushdi: http://localhost:${PORT}`);
});
