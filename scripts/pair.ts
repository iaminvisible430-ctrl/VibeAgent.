import qrcodeTerminal from 'qrcode-terminal';
import path from 'node:path';
import fs from 'node:fs';
import dotenv from 'dotenv';

dotenv.config();

async function runPairing() {
  console.log('=====================================================');
  console.log('   WhatsApp AI Persona Agent - Device Pairing CLI    ');
  console.log('=====================================================\n');
  console.log('Initializing Baileys connection to WhatsApp Web...\n');

  const baileys = await import('@whiskeysockets/baileys');
  const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
  } = baileys;

  const sessionDir = path.resolve(process.cwd(), 'auth_info_baileys');
  if (!fs.existsSync(sessionDir)) {
    fs.mkdirSync(sessionDir, { recursive: true, mode: 0o700 });
  }

  const { state, saveCreds } = await useMultiFileAuthState(sessionDir);

  let version: [number, number, number] | undefined;
  try {
    const vResult = await fetchLatestBaileysVersion();
    version = vResult.version;
  } catch {
    // Fallback to internal version
  }

  const pino = (await import('pino')).default;
  const logger = pino({ level: 'silent' });

  const sock = makeWASocket({
    version,
    auth: state,
    logger,
    printQRInTerminal: false,
    defaultQueryTimeoutMs: 60_000,
    syncFullHistory: false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      console.log('\n-----------------------------------------------------');
      console.log(' SCAN THE QR CODE BELOW USING WHATSAPP ON YOUR PHONE ');
      console.log('-----------------------------------------------------');
      console.log('1. Open WhatsApp on your phone');
      console.log('2. Tap Settings (iOS) or Three Dots Menu (Android)');
      console.log('3. Tap "Linked Devices" > "Link a Device"');
      console.log('4. Scan this QR code:');
      console.log('-----------------------------------------------------\n');

      qrcodeTerminal.generate(qr, { small: true });

      console.log('\nWaiting for device scan... (QR refreshes automatically)');
    }

    if (connection === 'open') {
      const user = sock.user;
      console.log('\n=====================================================');
      console.log(' [SUCCESS] LINKED SUCCESSFULLY TO WHATSAPP!          ');
      console.log('=====================================================');
      console.log(`Account Name : ${user?.name || 'WhatsApp Owner'}`);
      console.log(`Account JID  : ${user?.id || 'Connected'}`);
      console.log(`Session Dir  : auth_info_baileys/ (Credentials Saved)`);
      console.log('=====================================================\n');
      console.log('You can now start the agent server:');
      console.log('  npm run dev   (or npm start)\n');
      process.exit(0);
    }

    if (connection === 'close') {
      const statusCode = (lastDisconnect?.error as any)?.output?.statusCode;
      if (statusCode === DisconnectReason.loggedOut) {
        console.log('\nDevice logged out or unlinked. Exiting.');
        process.exit(1);
      } else {
        console.log('\nConnection closed. Re-run `npm run pair` to retry.');
        process.exit(1);
      }
    }
  });
}

runPairing().catch((err) => {
  console.error('\nPairing error:', err.message);
  process.exit(1);
});
