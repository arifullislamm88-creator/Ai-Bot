require('dotenv').config();
const { Telegraf, Markup } = require('telegraf');
const axios = require('axios');
const express = require('express');

const BOT_TOKEN = process.env.BOT_TOKEN || '9020211161:AAFOMx750xijxV7vj2ugc1Dnvo0rFY_P13U';
const ADMIN_CHAT_ID = process.env.ADMIN_CHAT_ID || '8602658417';
const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY || 'sk_qbELtGLdwO2UGZWFKbVkYTOHU2ccUEyG';
const FAL_API_KEY = process.env.FAL_API_KEY || 'acdbbf0624cd4f8fbd642693f7983610';
const BKASH_NUMBER = process.env.BKASH_NUMBER || '01774844033';
const NAGAD_NUMBER = process.env.NAGAD_NUMBER || '01774844033';
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || 'secret1234';

const bot = new Telegraf(BOT_TOKEN);
const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const userCredits = {};
const usedTrxIds = new Set();
const pendingDeposits = {};

const PACKAGES = {
  pack_50: { taka: 50, credits: 500, label: '৫০ টাকা = ৫০০ ক্রেডিট' },
  pack_100: { taka: 100, credits: 1200, label: '১০০ টাকা = ১,২০০ ক্রেডিট' },
  pack_250: { taka: 250, credits: 3500, label: '২৫০ টাকা = ৩,৫০০ ক্রেডিট' }
};

function getMainMenu() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback('🎙️ ভয়েস বানান', 'guide_voice'),
      Markup.button.callback('🎨 ছবি বানান', 'guide_image')
    ],
    [
      Markup.button.callback('💳 ব্যালেন্স দেখুন', 'check_balance'),
      Markup.button.callback('➕ ক্রেডিট কিনুন', 'buy_credits')
    ]
  ]);
}

bot.start((ctx) => {
  const userId = ctx.from.id;
  if (!userCredits[userId]) userCredits[userId] = 50;
  ctx.reply(
    `স্বাগতম *${ctx.from.first_name}*! 🤖\nআপনার ব্যালেন্স: *${userCredits[userId]} ক্রেডিট*\n\nনিচের বাটন থেকে অপশন বেছে নিন:`,
    { parse_mode: 'Markdown', ...getMainMenu() }
  );
});

bot.action('check_balance', (ctx) => {
  ctx.answerCbQuery();
  ctx.reply(`💳 বর্তমান ব্যালেন্স: *${userCredits[ctx.from.id] || 0} ক্রেডিট*`, { parse_mode: 'Markdown', ...getMainMenu() });
});

bot.action('guide_voice', (ctx) => {
  ctx.answerCbQuery();
  ctx.reply('🎙️ ভয়েস বানাতে লিখুন:\n`/voice আপনার টেক্সট`\n\nউদাহরণ:\n`/voice কেমন আছেন সবাই?`', { parse_mode: 'Markdown' });
});

bot.action('guide_image', (ctx) => {
  ctx.answerCbQuery();
  ctx.reply('🎨 ছবি বানাতে লিখুন:\n`/image ছবির বর্ণনা (ইংরেজিতে)`\n\nউদাহরণ:\n`/image A beautiful village in Bangladesh, 4k`', { parse_mode: 'Markdown' });
});

bot.action('buy_credits', (ctx) => {
  ctx.answerCbQuery();
  ctx.reply('🛒 প্যাকেজ সিলেক্ট করুন:', Markup.inlineKeyboard([
    [Markup.button.callback(PACKAGES.pack_50.label, 'select_pack_50')],
    [Markup.button.callback(PACKAGES.pack_100.label, 'select_pack_100')],
    [Markup.button.callback(PACKAGES.pack_250.label, 'select_pack_250')]
  ]));
});

bot.action(/select_(pack_\d+)/, (ctx) => {
  const pack = PACKAGES[ctx.match[1]];
  ctx.answerCbQuery();
  ctx.reply(
    `📦 প্যাকেজ: *${pack.label}*\n\nপার্সোনাল নম্বরে *${pack.taka} টাকা* Send Money করুন:\n` +
    `🟣 bKash: \`${BKASH_NUMBER}\`\n` +
    `🟠 Nagad: \`${NAGAD_NUMBER}\`\n\n` +
    `টাকা পাঠানোর পর লিখুন:\n\`/deposit আপনার_TrxID\``,
    { parse_mode: 'Markdown' }
  );
});

bot.command('deposit', async (ctx) => {
  const userId = ctx.from.id;
  const trxId = ctx.message.text.replace('/deposit', '').trim().toUpperCase();
  if (!trxId) return ctx.reply('⚠️ সঠিক TrxID দিন। উদাহরণ: `/deposit BGH78K9L2P`', { parse_mode: 'Markdown' });
  if (usedTrxIds.has(trxId)) return ctx.reply('❌ এই TrxID আগেই ব্যবহার হয়েছে!');

  const record = pendingDeposits[trxId];
  if (!record) return ctx.reply(`⏳ *${trxId}* এখনো সার্ভারে আসেনি। ৩০ সেকেন্ড পর আবার চেষ্টা করুন।`, { parse_mode: 'Markdown' });

  let credits = record.amount * 10;
  if (record.amount >= 250) credits = 3500;
  else if (record.amount >= 100) credits = 1200;

  userCredits[userId] = (userCredits[userId] || 0) + credits;
  usedTrxIds.add(trxId);
  delete pendingDeposits[trxId];

  await ctx.reply(`🎉 পেমেন্ট সফল! যোগ হয়েছে *${credits} ক্রেডিট*।\nবর্তমান ব্যালেন্স: *${userCredits[userId]}*`, { parse_mode: 'Markdown', ...getMainMenu() });

  if (ADMIN_CHAT_ID) {
    await bot.telegram.sendMessage(ADMIN_CHAT_ID, `🔔 নতুন সেল: ${record.amount} Tk (${record.method})\nTrxID: \`${trxId}\``, { parse_mode: 'Markdown' });
  }
});

bot.command('voice', async (ctx) => {
  const userId = ctx.from.id;
  const text = ctx.message.text.replace('/voice', '').trim();
  if (!text) return ctx.reply('⚠️ টেক্সট লিখুন: `/voice হ্যালো বাংলাদেশ`', { parse_mode: 'Markdown' });

  const cost = Math.ceil(text.length / 100) * 5;
  if ((userCredits[userId] || 0) < cost) return ctx.reply(`❌ ক্রেডিট কম! প্রয়োজন: ${cost}`);

  const wait = await ctx.reply('⏳ ভয়েস তৈরি হচ্ছে...');
  try {
    const voiceId = 'pNInz6obpgDQGcFmaJgB';
    const res = await axios({
      method: 'POST',
      url: `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`,
      headers: { 'xi-api-key': ELEVENLABS_API_KEY, 'Content-Type': 'application/json', 'Accept': 'audio/mpeg' },
      data: { text, model_id: 'eleven_multilingual_v2' },
      responseType: 'arraybuffer'
    });
    userCredits[userId] -= cost;
    await ctx.replyWithAudio({ source: Buffer.from(res.data), filename: 'voice.mp3' }, { caption: `✅ খরচ: ${cost} | ব্যালেন্স: ${userCredits[userId]}` });
    ctx.telegram.deleteMessage(ctx.chat.id, wait.message_id).catch(() => {});
  } catch (e) {
    ctx.reply('❌ ভয়েস তৈরি করতে সমস্যা হয়েছে।');
  }
});

bot.command('image', async (ctx) => {
  const userId = ctx.from.id;
  const prompt = ctx.message.text.replace('/image', '').trim();
  if (!prompt) return ctx.reply('⚠️ ছবির বর্ণনা দিন: `/image A cute cat`', { parse_mode: 'Markdown' });

  if ((userCredits[userId] || 0) < 15) return ctx.reply('❌ ক্রেডিট কম! প্রয়োজন: ১৫ ক্রেডিট');

  const wait = await ctx.reply('🎨 ছবি তৈরি হচ্ছে...');
  try {
    const imageUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1280&height=720&nologo=true`;
    userCredits[userId] -= 15;
    await ctx.replyWithPhoto({ url: imageUrl }, { caption: `✅ খরচ: ১৫ | ব্যালেন্স: ${userCredits[userId]}` });
    ctx.telegram.deleteMessage(ctx.chat.id, wait.message_id).catch(() => {});
  } catch (e) {
    ctx.reply('❌ ছবি তৈরি করতে সমস্যা হয়েছে।');
  }
});

app.get('/', (req, res) => res.send('AI Bot Server is Running!'));

app.post('/api/sms-webhook', (req, res) => {
  if ((req.query.secret || req.headers['x-webhook-secret']) !== WEBHOOK_SECRET) {
    return res.status(401).send('Unauthorized');
  }
  const msg = req.body.message || req.body.text || '';
  const bkashTrx = msg.match(/TrxID\s*([A-Z0-9]+)/i);
  const bkashAmt = msg.match(/received Tk\s*([\d,]+\.?\d*)/i);
  const nagadTrx = msg.match(/TxnID:\s*([A-Z0-9]+)/i);
  const nagadAmt = msg.match(/Amount:\s*Tk\s*([\d,]+\.?\d*)/i);

  if (bkashTrx && bkashAmt) {
    pendingDeposits[bkashTrx[1].toUpperCase()] = { amount: parseFloat(bkashAmt[1].replace(/,/g, '')), method: 'bKash' };
  } else if (nagadTrx && nagadAmt) {
    pendingDeposits[nagadTrx[1].toUpperCase()] = { amount: parseFloat(nagadAmt[1].replace(/,/g, '')), method: 'Nagad' };
  }
  res.json({ success: true });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
bot.launch();
