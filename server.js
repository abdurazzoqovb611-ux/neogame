const tgEndpoint = https://api.telegram.org/bot${BOT_TOKEN}/getChatMember?chat_id=${encodeURIComponent(chatId)}&user_id=${encodeURIComponent(cleanUserId)};
    const tgResponse = await fetch(tgEndpoint);
    const tgData = await tgResponse.json();

    if (!tgData  !tgData.ok  !tgData.result) {
      return res.json({
        ok: false,
        coins: user.coins,
        message: Kanal (${chatId}) tekshirib bo‘lmadi. Kanal ochiq ekanini yoki bot kanalda adminligini tekshiring.
      });
    }

    const status = tgData.result.status;
    const isMember = ["member", "administrator", "creator"].includes(status);

    if (!isMember) {
      return res.json({
        ok: false,
        coins: user.coins,
        message: Siz hali ${chatId} kanaliga obuna bo‘lmagansiz. Avval obuna bo‘lib, keyin qayta bosing.
      });
    }

    user.claimedChannels.push(chatId);
    user.coins += REWARD_COINS;

    return res.json({
      ok: true,
      reward: REWARD_COINS,
      coins: user.coins,
      message: Obuna tasdiqlandi! +${REWARD_COINS} coin hisobingizga qo‘shildi.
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
  if (!ADMIN_ID  String(adminId  "").trim() !== ADMIN_ID) {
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
    message: ${target.id} foydalanuvchiga ${addAmount} coin o‘tkazildi.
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
  console.log(NeoGame server ishga tushdi: http://localhost:${PORT});
});
