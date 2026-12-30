# NeoGame — Haqiqiy Multiplayer va Telegram Stars (Full ZIP)

Bu arxiv ichida:
- `server.js` — Node.js + Express + Socket.io backend serveri (2 ta telefon real-time ulanadi, 6 xonali kod umumiy serverda saqlanadi, Telegram Stars `XTR` to‘lovi ishlaydi).
- `public/index.html` — Dizayni va boshqa hamma qismi o‘zgartirilmagan frontend fayli, endi haqiqiy `/socket.io/socket.io.js` ga ulanadi.
- `package.json` — Kerakli kutubxonalar.
- `.env.example` — Muhit o‘zgaruvchilari namunasi (`BOT_TOKEN` ni hech qachon kod ichiga yozmang).

## Ishga tushirish

1. ZIP arxivni oching va terminalda papkaga kiring:
   ```bash
   npm install
   ```
2. `.env.example` faylidan nusxa olib, o‘zingizning `BOT_TOKEN` va `ADMIN_ID` qiymatlaringizni kiriting (yoki hosting panelidagi **Environment Variables** bo‘limiga qo‘shing):
   - `BOT_TOKEN` — @BotFather dan olingan token
   - `BOT_USERNAME` — bot username (@ belgisisiz)
   - `ADMIN_ID` — o‘zingizning Telegram ID raqamingiz
   - `PORT` — server porti (standart: `3000`)
3. Serverni ishga tushiring:
   ```bash
   npm start
   ```
4. Telegram BotFather’da Mini App havolasi sifatida ushbu serverning HTTPS manzilini qo‘ying (masalan, `https://sizning-serveringiz.com`).
